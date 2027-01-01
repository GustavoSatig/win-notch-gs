package dev.gustavosatig.notch.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class BridgeErrorTest {
    @Test
    fun eachStatusBecomesAnError() {
        assertEquals(BridgeError.NETWORK, BridgeError.of(0, null, pairing = false))
        assertEquals(BridgeError.REVOKED, BridgeError.of(401, "token", pairing = false))
        assertEquals(BridgeError.CODE_REJECTED, BridgeError.of(401, "codigo", pairing = true))
        assertEquals(BridgeError.OWNER, BridgeError.of(403, "dono", pairing = false))
        assertEquals(BridgeError.RATE_LIMIT, BridgeError.of(429, "rate", pairing = true))
        assertEquals(BridgeError.DEVICE_LIMIT, BridgeError.of(409, "limite", pairing = true))
        assertEquals(BridgeError.STARTING, BridgeError.of(503, "iniciando", pairing = false))
        assertEquals(BridgeError.STARTING, BridgeError.of(502, null, pairing = false))
        assertEquals(BridgeError.STARTING, BridgeError.of(504, null, pairing = false))
        assertEquals(BridgeError.SERVER, BridgeError.of(502, "envio", pairing = false))
        assertEquals(BridgeError.SERVER, BridgeError.of(302, null, pairing = false))
        assertEquals(BridgeError.SERVER, BridgeError.of(500, null, pairing = false))
        assertEquals(BridgeError.SERVER, BridgeError.of(-1, null, pairing = false))
    }

    @Test
    fun textsFromThePlan() {
        assertTrue(BridgeError.REVOKED.message.startsWith("Conecte de novo pelo QR"))
        assertTrue(BridgeError.OWNER.message.startsWith("Conta do Tailscale diferente"))
        assertEquals("Sem alcance. O Tailscale está ligado?", BridgeError.NETWORK.message)
    }
}
