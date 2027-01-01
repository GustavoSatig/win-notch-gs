package dev.gustavosatig.notch.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import dev.gustavosatig.notch.core.CardStatus
import dev.gustavosatig.notch.core.Note
import dev.gustavosatig.notch.core.Card as PcCard

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(model: AppModel, onOpenPanel: (Note) -> Unit) {
    var removing by remember { mutableStateOf<Note?>(null) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Notch") },
                actions = { TextButton(onClick = model::openPairing) { Text("Adicionar PC") } },
            )
        },
    ) { padding ->
        PullToRefreshBox(
            isRefreshing = model.refreshing,
            onRefresh = model::refresh,
            modifier = Modifier.fillMaxSize().padding(padding),
        ) {
            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                model.message?.let { text -> item(key = "message") { MessageRow(text) { model.showMessage(null) } } }
                if (model.loaded && model.notes.isEmpty()) {
                    item(key = "empty") { EmptyState(model::openPairing) }
                }
                items(model.notes, key = { it.id }) { note ->
                    NoteCard(
                        note = note,
                        card = model.cards[note.id] ?: PcCard.checking,
                        onOpen = { onOpenPanel(note) },
                        onRemove = { removing = note },
                    )
                }
            }
        }
    }

    removing?.let { note ->
        AlertDialog(
            onDismissRequest = { removing = null },
            title = { Text("Remover ${note.label}?") },
            text = { Text("O acesso a este PC é apagado do celular.") },
            confirmButton = {
                TextButton(onClick = {
                    removing = null
                    model.remove(note)
                }) { Text("Remover") }
            },
            dismissButton = { TextButton(onClick = { removing = null }) { Text("Cancelar") } },
        )
    }
}

@Composable
private fun NoteCard(note: Note, card: PcCard, onOpen: () -> Unit, onRemove: () -> Unit) {
    // o cartão inteiro abre o painel
    Card(
        onClick = onOpen,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(note.label, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold)
            Text(note.host, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(
                card.status.text,
                style = MaterialTheme.typography.labelLarge,
                color = when (card.status) {
                    CardStatus.CONNECTED -> MaterialTheme.colorScheme.primary
                    CardStatus.REVOKED, CardStatus.OTHER_ACCOUNT, CardStatus.FAILED -> MaterialTheme.colorScheme.error
                    else -> MaterialTheme.colorScheme.onSurfaceVariant
                },
            )
            card.detail?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = onOpen) { Text("Abrir o painel") }
                TextButton(onClick = onRemove) { Text("Remover") }
            }
        }
    }
}

@Composable
private fun EmptyState(onPair: () -> Unit) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Nenhum PC pareado.", style = MaterialTheme.typography.titleMedium)
        Text("No PC, abra Ajustes › Celular no notch e leia o QR aqui.")
        Button(onClick = onPair) { Text("Parear um PC") }
    }
}

@Composable
private fun MessageRow(text: String, onDismiss: () -> Unit) {
    Card(
        onClick = onDismiss,
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Row(Modifier.padding(start = 16.dp, end = 4.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(text, Modifier.weight(1f).padding(vertical = 12.dp))
            TextButton(onClick = onDismiss) { Text("OK") }
        }
    }
}
