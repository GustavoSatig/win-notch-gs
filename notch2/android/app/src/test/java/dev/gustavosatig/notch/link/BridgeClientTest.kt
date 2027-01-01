package dev.gustavosatig.notch.link

import dev.gustavosatig.notch.core.BridgeError
import dev.gustavosatig.notch.core.HostRules
import dev.gustavosatig.notch.core.Note
import dev.gustavosatig.notch.core.Outcome
import dev.gustavosatig.notch.core.PcState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

private val STATE_BODY = """{"pc":{"name":"PC-EXEMPLO"},"notch":{"alive":true},"gameMode":false,"claude":{}}"""

class BridgeClientTest {
    private val waits = mutableListOf<Long>()
    private val client = BridgeClient(HostRules(testIp = "127.0.0.1"), sleep = { waits.add(it) })

    private fun note(host: String, token: String) = Note("aaaaaa01", host, "PC", token, "", "Aparelho", "")

    private fun errorOf(outcome: Outcome<*>) = (outcome as Outcome.Fail).error

    @Test
    fun eachTokenOnlyGoesToItsOwnHost() {
        FakeServer { FakeReply(200, STATE_BODY) }.use { first ->
            FakeServer { FakeReply(200, STATE_BODY) }.use { second ->
                val one = "1".repeat(43)
                val two = "2".repeat(43)
                assertEquals(Outcome.Ok(PcState("PC-EXEMPLO", true, false)), client.state(note(first.host, one)))
                assertTrue(second.seen.isEmpty())
                client.state(note(second.host, two))
                assertEquals(listOf("Bearer $one"), first.seen.map { it.headers["authorization"] })
                assertEquals(listOf("Bearer $two"), second.seen.map { it.headers["authorization"] })
            }
        }
    }

    @Test
    fun hostOutsideTheRulesGetsNothing() {
        FakeServer { FakeReply(200, STATE_BODY) }.use { server ->
            val strict = BridgeClient(HostRules(), sleep = {})
            assertEquals(BridgeError.NETWORK, errorOf(strict.state(note(server.host, "1".repeat(43)))))
            assertTrue(server.seen.isEmpty())
        }
    }

    @Test
    fun redirectIsNotFollowed() {
        FakeServer { FakeReply(200, STATE_BODY) }.use { other ->
            for (status in listOf(301, 302, 307)) {
                FakeServer { FakeReply(status, headers = mapOf("Location" to "http://${other.host}/api/state")) }.use { server ->
                    assertEquals(BridgeError.SERVER, errorOf(client.state(note(server.host, "1".repeat(43)))))
                    assertEquals(BridgeError.SERVER, errorOf(client.pair(server.host, "c".repeat(22), "Aparelho")))
                }
            }
            assertTrue(other.seen.isEmpty())
        }
    }

    @Test
    fun hugeAnswerIsCut() {
        val huge = """{"pc":{"name":"${"a".repeat(70_000)}"},"notch":{"alive":true}}"""
        FakeServer { FakeReply(200, huge) }.use { server ->
            assertEquals(BridgeError.SERVER, errorOf(client.state(note(server.host, "1".repeat(43)))))
        }
    }

    @Test
    fun retriesWhileTheBridgeIsStarting() {
        FakeServer { FakeReply(503, """{"error":"iniciando"}""") }.use { server ->
            assertEquals(BridgeError.STARTING, errorOf(client.state(note(server.host, "1".repeat(43)))))
            assertEquals(4, server.seen.size)
            assertEquals(listOf(2000L, 2000L, 2000L), waits)
        }
        waits.clear()
        var calls = 0
        FakeServer { if (++calls == 1) FakeReply(502, "bad gateway") else FakeReply(200, STATE_BODY) }.use { server ->
            assertTrue(client.state(note(server.host, "1".repeat(43))) is Outcome.Ok)
            assertEquals(listOf(2000L), waits)
        }
    }

    @Test
    fun otherErrorsDoNotRetry() {
        val cases = mapOf(
            FakeReply(401, """{"error":"token"}""") to BridgeError.REVOKED,
            FakeReply(403, """{"error":"dono"}""") to BridgeError.OWNER,
            FakeReply(500, "x") to BridgeError.SERVER,
            FakeReply(200, "nao é json") to BridgeError.SERVER,
        )
        for ((reply, error) in cases) {
            FakeServer { reply }.use { server ->
                assertEquals(error, errorOf(client.state(note(server.host, "1".repeat(43)))))
                assertEquals(1, server.seen.size)
            }
        }
        assertTrue(waits.isEmpty())
    }

    @Test
    fun closedPortIsNoReach() {
        val server = FakeServer { FakeReply(200) }
        server.close()
        assertEquals(BridgeError.NETWORK, errorOf(client.state(note(server.host, "1".repeat(43)))))
    }

    @Test
    fun pairSendsCodeAndNameWithoutToken() {
        FakeServer { FakeReply(200, """{"token":"curto","deviceId":"x","pcName":"PC"}""") }.use { server ->
            assertEquals(BridgeError.SERVER, errorOf(client.pair(server.host, "c".repeat(22), "Aparelho (app)")))
            val sent = server.seen.single()
            assertEquals("POST", sent.method)
            assertEquals("/api/pair", sent.path)
            assertEquals(null, sent.headers["authorization"])
            assertEquals(null, sent.headers["origin"])
            assertTrue(sent.body.contains("Aparelho (app)"))
        }
    }
}
