package dev.gustavosatig.notch.core

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.security.SecureRandom

/** Um PC pareado. O token só vai ao [host] dele; toString não mostra nada que não possa ir a log */
data class Note(
    val id: String,
    val host: String,
    val pcName: String,
    val token: String,
    val deviceId: String,
    val deviceName: String,
    val addedAt: String,
) {
    val label: String get() = pcName.ifBlank { HostRules.label(host) }
    override fun toString() = "Note($id)"
}

/** Lista de PCs guardada no aparelho (mesmas regras do painel: até 8, sem repetir endereço) */
object Notes {
    const val MAX = 8
    private const val NAME_MAX = 40
    private const val PC_NAME_MAX = 60
    private val ID = Regex("[a-z0-9]{6,16}")
    val TOKEN = Regex("[A-Za-z0-9_-]{20,100}")
    val DEVICE_ID = Regex("[a-f0-9]{16}")

    /** Nome sem controle nem <>, espaços juntos, até 40 caracteres */
    fun cleanName(raw: String, fallback: String): String =
        raw.map { if (it < ' ' || it == '\u007f' || it == '<' || it == '>') ' ' else it }
            .joinToString("")
            .replace(Regex("\\s+"), " ")
            .trim()
            .take(NAME_MAX)
            .ifEmpty { fallback }

    /** Cabe este endereço? Parear de novo um PC que já está na lista sempre cabe */
    fun canAdd(notes: List<Note>, host: String): Boolean = notes.size < MAX || notes.any { it.host == host }

    /** Entra um PC. O mesmo endereço troca o acesso do que já existe, no mesmo lugar; lista cheia = null */
    fun add(notes: List<Note>, incoming: Note): List<Note>? {
        val clean = incoming.copy(pcName = incoming.pcName.take(PC_NAME_MAX))
        val existing = notes.find { it.host == clean.host }
        if (existing != null) return notes.map { if (it.id == existing.id) clean.copy(id = existing.id) else it }
        return if (notes.size >= MAX) null else notes + clean
    }

    fun remove(notes: List<Note>, id: String): List<Note> = notes.filter { it.id != id }

    fun toJson(notes: List<Note>): String {
        val items = JSONArray()
        for (n in notes) {
            items.put(
                JSONObject()
                    .put("id", n.id)
                    .put("host", n.host)
                    .put("pcName", n.pcName)
                    .put("token", n.token)
                    .put("deviceId", n.deviceId)
                    .put("deviceName", n.deviceName)
                    .put("addedAt", n.addedAt),
            )
        }
        return JSONObject().put("v", 1).put("notes", items).toString()
    }

    /** O que não bate com o formato é descartado; texto que nem é a lista = null (ilegível) */
    fun parse(raw: String, rules: HostRules): List<Note>? {
        val items = try {
            val json = JSONObject(raw)
            if (json.optInt("v") != 1) return null
            json.getJSONArray("notes")
        } catch (_: JSONException) {
            return null
        }
        val out = mutableListOf<Note>()
        for (i in 0 until items.length()) {
            val n = items.optJSONObject(i) ?: continue
            val id = n.optString("id")
            val host = n.optString("host")
            val token = n.optString("token")
            if (!ID.matches(id) || !rules.isHost(host) || !TOKEN.matches(token)) continue
            if (out.any { it.id == id || it.host == host }) continue
            val deviceId = n.optString("deviceId")
            out.add(
                Note(
                    id = id,
                    host = host,
                    pcName = n.optString("pcName").take(PC_NAME_MAX),
                    token = token,
                    deviceId = if (DEVICE_ID.matches(deviceId)) deviceId else "",
                    deviceName = n.optString("deviceName").take(NAME_MAX),
                    addedAt = n.optString("addedAt").take(NAME_MAX),
                ),
            )
            if (out.size >= MAX) break
        }
        return out
    }
}

/** O que a ponte responde em GET /api/state (só o que o cartão do PC usa) */
data class PcState(val pcName: String, val notchAlive: Boolean, val gameMode: Boolean)

/** Resposta do pareamento */
class PairReply(val token: String, val deviceId: String, val pcName: String) {
    override fun toString() = "PairReply"
}

/** Situação do cartão de um PC na tela inicial */
enum class CardStatus(val text: String) {
    CHECKING("verificando…"),
    CONNECTED("conectado"),
    NOTCH_CLOSED("notch fechado"),
    GAME_MODE("em Modo Jogo"),
    UNREACHABLE("sem alcance"),
    REVOKED("desconectado"),
    OTHER_ACCOUNT("outra conta"),
    FAILED("com erro"),
}

/** Cartão: a situação e, quando há problema, a explicação */
data class Card(val status: CardStatus, val detail: String? = null) {
    companion object {
        val checking = Card(CardStatus.CHECKING)

        fun of(outcome: Outcome<PcState>): Card = when (outcome) {
            is Outcome.Ok -> Card(
                when {
                    !outcome.value.notchAlive -> CardStatus.NOTCH_CLOSED
                    outcome.value.gameMode -> CardStatus.GAME_MODE
                    else -> CardStatus.CONNECTED
                },
            )
            is Outcome.Fail -> Card(
                when (outcome.error) {
                    BridgeError.NETWORK -> CardStatus.UNREACHABLE
                    BridgeError.STARTING -> CardStatus.NOTCH_CLOSED
                    BridgeError.REVOKED -> CardStatus.REVOKED
                    BridgeError.OWNER -> CardStatus.OTHER_ACCOUNT
                    else -> CardStatus.FAILED
                },
                outcome.error.message,
            )
        }
    }
}

/** Id novo de PC na lista (8 caracteres hexadecimais) que não repete os existentes */
fun newNoteId(existing: List<Note>, random: () -> ByteArray = { ByteArray(4).also { SecureRandom().nextBytes(it) } }): String {
    repeat(20) {
        val id = random().joinToString("") { "%02x".format(it.toInt() and 0xff) }
        if (existing.none { it.id == id }) return id
    }
    error("sem id livre")
}
