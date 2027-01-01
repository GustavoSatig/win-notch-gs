package dev.gustavosatig.notch.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import androidx.core.content.edit
import dev.gustavosatig.notch.core.HostRules
import dev.gustavosatig.notch.core.Note
import dev.gustavosatig.notch.core.Notes
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private const val STORE_TYPE = "AndroidKeyStore"
private const val KEY_ALIAS = "notch.acessos"
private const val PREFS = "acessos"
private const val ENTRY = "notes"
private const val TRANSFORMATION = "AES/GCM/NoPadding"
private const val TAG_BITS = 128

/** AES-256-GCM: `<iv>.<cifrado>` em base64. O IV é sorteado pelo próprio cifrador */
internal fun seal(key: SecretKey, plain: String): String {
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.ENCRYPT_MODE, key)
    val sealed = cipher.doFinal(plain.toByteArray(Charsets.UTF_8))
    val base64 = Base64.getEncoder()
    return base64.encodeToString(cipher.iv) + "." + base64.encodeToString(sealed)
}

/** Abre o bloco de [seal]; chave errada, bloco mexido ou fora do formato = null */
internal fun unseal(key: SecretKey, blob: String): String? = try {
    val parts = blob.split('.')
    require(parts.size == 2)
    val cipher = Cipher.getInstance(TRANSFORMATION)
    cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(TAG_BITS, Base64.getDecoder().decode(parts[0])))
    String(cipher.doFinal(Base64.getDecoder().decode(parts[1])), Charsets.UTF_8)
} catch (_: GeneralSecurityException) {
    null
} catch (_: IllegalArgumentException) {
    null
}

/** O que há guardado: a lista, ou um bloco que não abre mais (a chave do aparelho se perdeu) */
sealed interface Saved {
    data class Ok(val notes: List<Note>) : Saved
    data object Unreadable : Saved
}

/**
 * Os acessos dos PCs, cifrados com uma chave do Android Keystore (sem digital: o aviso precisa ler com a tela bloqueada).
 * Fora do backup (manifesto). Chamar fora da tela.
 */
class SecureStore(context: Context, private val rules: HostRules) {
    private val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    @Synchronized
    fun load(): Saved {
        val blob = prefs.getString(ENTRY, null) ?: return Saved.Ok(emptyList())
        val text = try {
            key()?.let { unseal(it, blob) }
        } catch (_: GeneralSecurityException) {
            null
        }
        val notes = text?.let { Notes.parse(it, rules) } ?: return Saved.Unreadable
        return Saved.Ok(notes)
    }

    /** Garante a chave antes de gastar o código do QR */
    @Synchronized
    fun prepare(): Boolean = try {
        key() ?: createKey()
        true
    } catch (_: GeneralSecurityException) {
        false
    } catch (_: RuntimeException) {
        false
    }

    /** Lista vazia apaga o registro e a chave */
    @Synchronized
    fun save(notes: List<Note>): Boolean = try {
        if (notes.isEmpty()) {
            prefs.edit(commit = true) { remove(ENTRY) }
            keyStore().deleteEntry(KEY_ALIAS)
        } else {
            val blob = seal(key() ?: createKey(), Notes.toJson(notes))
            prefs.edit(commit = true) { putString(ENTRY, blob) }
        }
        true
    } catch (_: GeneralSecurityException) {
        false
    } catch (_: RuntimeException) {
        false
    }

    private fun keyStore() = KeyStore.getInstance(STORE_TYPE).apply { load(null) }

    private fun key(): SecretKey? = keyStore().getKey(KEY_ALIAS, null) as SecretKey?

    private fun createKey(): SecretKey {
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE_TYPE)
        generator.init(
            KeyGenParameterSpec.Builder(KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build(),
        )
        return generator.generateKey()
    }
}
