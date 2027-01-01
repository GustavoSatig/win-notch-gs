package dev.gustavosatig.notch.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Test
import javax.crypto.KeyGenerator

/** A parte de cifra do SecureStore, com uma chave da JVM no lugar da do Keystore */
class SealTest {
    private fun newKey() = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()

    @Test
    fun sealsAndOpens() {
        val key = newKey()
        val blob = seal(key, "segredo de exemplo")
        assertFalse(blob.contains("segredo"))
        assertEquals("segredo de exemplo", unseal(key, blob))
        assertNotEquals(blob, seal(key, "segredo de exemplo"))
    }

    @Test
    fun wrongKeyOrTamperedBlockDoesNotOpen() {
        val key = newKey()
        val blob = seal(key, "segredo de exemplo")
        assertNull(unseal(newKey(), blob))
        val last = blob.length - 5
        assertNull(unseal(key, blob.substring(0, last) + (if (blob[last] == 'A') 'B' else 'A') + blob.substring(last + 1)))
        assertNull(unseal(key, "lixo"))
        assertNull(unseal(key, "!!.??"))
    }
}
