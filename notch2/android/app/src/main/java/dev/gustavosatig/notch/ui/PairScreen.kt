package dev.gustavosatig.notch.ui

import android.content.Context
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.google.mlkit.vision.barcode.common.Barcode
import com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions
import com.google.mlkit.vision.codescanner.GmsBarcodeScanning

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PairScreen(model: AppModel) {
    val context = LocalContext.current
    // remember (não saveable): o link tem o código e não vai para o estado salvo do Android
    var link by remember { mutableStateOf("") }

    BackHandler { model.closePairing() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Parear um PC") },
                navigationIcon = { TextButton(onClick = model::closePairing, enabled = !model.pairingBusy) { Text("Voltar") } },
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier.fillMaxSize().padding(padding).imePadding().verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("No PC, abra Ajustes › Celular no notch para ver o QR.")
            Button(
                onClick = { scanQr(context, model::propose, model::scanFailed) },
                enabled = !model.pairingBusy,
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Ler o QR") }
            OutlinedTextField(
                value = link,
                onValueChange = { link = it },
                label = { Text("Ou cole o link do QR") },
                singleLine = true,
                enabled = !model.pairingBusy,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Uri, imeAction = ImeAction.Done, autoCorrectEnabled = false),
                keyboardActions = KeyboardActions(onDone = { model.propose(link) }),
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedButton(
                onClick = { model.propose(link) },
                enabled = !model.pairingBusy && link.isNotBlank(),
                modifier = Modifier.fillMaxWidth(),
            ) { Text("Continuar") }
            if (model.pairingBusy) {
                CircularProgressIndicator()
                Text("Pareando…")
            }
            model.pairingError?.let { Text(it, color = MaterialTheme.colorScheme.error) }
        }
    }

    model.proposal?.let { proposal ->
        AlertDialog(
            onDismissRequest = model::dismissProposal,
            title = { Text("Parear com este PC?") },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(proposal.host, fontWeight = FontWeight.SemiBold)
                    Text("Confira se é o endereço do seu PC. O app vai guardar o acesso a ele.")
                }
            },
            confirmButton = { TextButton(onClick = model::confirmPairing) { Text("Parear") } },
            dismissButton = { TextButton(onClick = model::dismissProposal) { Text("Cancelar") } },
        )
    }
}

/** Leitor do Google Play Services: a câmera é dele, o app não pede permissão */
private fun scanQr(context: Context, onText: (String) -> Unit, onFail: () -> Unit) {
    val options = GmsBarcodeScannerOptions.Builder()
        .setBarcodeFormats(Barcode.FORMAT_QR_CODE)
        .enableAutoZoom()
        .build()
    GmsBarcodeScanning.getClient(context, options)
        .startScan()
        .addOnSuccessListener { onText(it.rawValue.orEmpty()) }
        .addOnFailureListener { onFail() }
}
