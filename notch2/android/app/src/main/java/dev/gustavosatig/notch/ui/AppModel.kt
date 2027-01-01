package dev.gustavosatig.notch.ui

import android.app.Application
import android.os.Build
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import dev.gustavosatig.notch.app.Saved
import dev.gustavosatig.notch.app.SecureStore
import dev.gustavosatig.notch.app.appHosts
import dev.gustavosatig.notch.core.BridgeError
import dev.gustavosatig.notch.core.Card
import dev.gustavosatig.notch.core.Note
import dev.gustavosatig.notch.core.Notes
import dev.gustavosatig.notch.core.Outcome
import dev.gustavosatig.notch.core.PairLink
import dev.gustavosatig.notch.core.newNoteId
import dev.gustavosatig.notch.link.BridgeClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.joinAll
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.time.Instant

private const val LINK_ERROR = "Esse link não é de um QR do notch. Ele termina com #parear= e um código (Ajustes › Celular no PC)."
private const val FULL_ERROR = "O app já tem ${Notes.MAX} PCs. Remova um para adicionar outro."

/** Estado das telas; sobrevive à rotação. Keystore e rede sempre fora da tela */
class AppModel(application: Application) : AndroidViewModel(application) {
    private val store = SecureStore(application, appHosts)
    private val client = BridgeClient(appHosts)
    private val storeLock = Mutex()

    var notes by mutableStateOf<List<Note>>(emptyList())
        private set
    var loaded by mutableStateOf(false)
        private set
    var cards by mutableStateOf<Map<String, Card>>(emptyMap())
        private set
    var refreshing by mutableStateOf(false)
        private set
    var message by mutableStateOf<String?>(null)
        private set

    var pairingOpen by mutableStateOf(false)
        private set
    var pairingBusy by mutableStateOf(false)
        private set
    var pairingError by mutableStateOf<String?>(null)
        private set
    /** Link lido, esperando a pessoa confirmar o endereço */
    var proposal by mutableStateOf<PairLink?>(null)
        private set

    fun showMessage(text: String?) {
        message = text
    }

    /** Ao abrir e ao puxar para atualizar (sem consulta em laço) */
    fun refresh() {
        if (refreshing) return
        refreshing = true
        viewModelScope.launch {
            try {
                ensureLoaded()
                notes.map { note -> launch { check(note) } }.joinAll()
            } finally {
                refreshing = false
            }
        }
    }

    fun openPairing() {
        pairingError = null
        proposal = null
        pairingOpen = true
    }

    fun closePairing() {
        if (pairingBusy) return
        proposal = null
        pairingOpen = false
    }

    fun scanFailed() {
        pairingError = "Não consegui abrir o leitor de QR agora. Cole o link."
    }

    /** Link lido ou colado: confere antes de gastar o código */
    fun propose(text: String) {
        val link = appHosts.parsePairLink(text)
        pairingError = when {
            link == null -> LINK_ERROR
            !Notes.canAdd(notes, link.host) -> FULL_ERROR
            else -> null
        }
        proposal = if (pairingError == null) link else null
    }

    fun dismissProposal() {
        proposal = null
    }

    fun confirmPairing() {
        val link = proposal ?: return
        proposal = null
        pairingError = null
        pairingBusy = true
        viewModelScope.launch {
            try {
                pair(link)
            } finally {
                pairingBusy = false
            }
        }
    }

    private suspend fun pair(link: PairLink) {
        ensureLoaded()
        if (!Notes.canAdd(notes, link.host)) {
            pairingError = FULL_ERROR
            return
        }
        if (!withContext(Dispatchers.IO) { store.prepare() }) {
            pairingError = "Não consegui criar a chave neste aparelho."
            return
        }
        val name = Notes.cleanName("${Build.MODEL} (app)", "Celular (app)")
        val outcome = withContext(Dispatchers.IO) { client.pair(link.host, link.code, name) }
        if (outcome !is Outcome.Ok) {
            pairingError = (outcome as Outcome.Fail).error.message
            return
        }
        val reply = outcome.value
        val note = Note(newNoteId(notes), link.host, reply.pcName, reply.token, reply.deviceId, name, Instant.now().toString())
        if (!update { Notes.add(it, note) }) {
            // o token só existe aqui: sem guardar, tira o aparelho do PC
            withContext(Dispatchers.IO) { client.removeDevice(note) }
            pairingError = "Pareou, mas não consegui guardar o acesso. Tente de novo."
            return
        }
        pairingOpen = false
        val saved = notes.first { it.host == note.host }
        message = "Pareado com ${saved.label}."
        cards = cards + (saved.id to Card.checking)
        viewModelScope.launch { check(saved) }
    }

    /** Apaga o registro local primeiro (mesmo sem alcance) e depois avisa o PC */
    fun remove(note: Note) {
        viewModelScope.launch {
            if (!update { Notes.remove(it, note.id) }) {
                message = "Não consegui remover. Tente de novo."
                return@launch
            }
            cards = cards - note.id
            message = "${note.label} removido."
            val outcome = withContext(Dispatchers.IO) { client.removeDevice(note) }
            if (outcome is Outcome.Fail && outcome.error != BridgeError.REVOKED) {
                message = "${note.label} removido deste celular. No PC, desconecte este aparelho em Ajustes › Celular."
            }
        }
    }

    private suspend fun check(note: Note) {
        if (note.id !in cards) cards = cards + (note.id to Card.checking)
        val outcome = withContext(Dispatchers.IO) { client.state(note) }
        // removido ou pareado de novo enquanto esperava: a resposta é do acesso antigo
        if (note in notes) cards = cards + (note.id to Card.of(outcome))
    }

    private suspend fun ensureLoaded() = storeLock.withLock {
        if (loaded) return@withLock
        when (val saved = withContext(Dispatchers.IO) { store.load() }) {
            is Saved.Ok -> notes = saved.notes
            Saved.Unreadable -> message = "Não consegui abrir os acessos guardados. Pareie de novo."
        }
        loaded = true
    }

    /** Muda a lista e grava, uma mudança por vez; false = não coube ou não gravou */
    private suspend fun update(change: (List<Note>) -> List<Note>?): Boolean = storeLock.withLock {
        val next = change(notes) ?: return@withLock false
        if (!withContext(Dispatchers.IO) { store.save(next) }) return@withLock false
        notes = next
        true
    }
}
