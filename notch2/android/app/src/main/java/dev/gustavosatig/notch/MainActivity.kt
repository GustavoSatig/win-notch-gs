package dev.gustavosatig.notch

import android.content.ActivityNotFoundException
import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.core.net.toUri
import dev.gustavosatig.notch.app.appHosts
import dev.gustavosatig.notch.core.Note
import dev.gustavosatig.notch.ui.AppModel
import dev.gustavosatig.notch.ui.HomeScreen
import dev.gustavosatig.notch.ui.NotchTheme
import dev.gustavosatig.notch.ui.PairScreen

class MainActivity : ComponentActivity() {
    private val model: AppModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            NotchTheme {
                if (model.pairingOpen) PairScreen(model) else HomeScreen(model, ::openPanel)
            }
        }
    }

    override fun onStart() {
        super.onStart()
        model.refresh()
    }

    /** O painel de hoje, no navegador (ou no app instalado dele) */
    private fun openPanel(note: Note) {
        val base = appHosts.baseUrl(note.host) ?: return
        try {
            startActivity(Intent(Intent.ACTION_VIEW, "$base/".toUri()))
        } catch (_: ActivityNotFoundException) {
            model.showMessage("Nenhum navegador encontrado.")
        }
    }
}
