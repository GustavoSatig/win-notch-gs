package dev.gustavosatig.notch.link

import dev.gustavosatig.notch.core.BridgeError
import dev.gustavosatig.notch.core.HostRules
import dev.gustavosatig.notch.core.Note
import dev.gustavosatig.notch.core.Outcome
import org.json.JSONObject
import org.junit.AfterClass
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.BeforeClass
import org.junit.Test
import java.io.File
import java.util.concurrent.TimeUnit

/** O cliente do app contra o server.js do repositório (tools/test-bridge.js). Precisa do Node no PATH */
class BridgeRealTest {
    private val client = BridgeClient(HostRules(testIp = "127.0.0.1"), sleep = {})

    private fun ask(command: String): JSONObject {
        process.outputStream.write("$command\n".toByteArray())
        process.outputStream.flush()
        return JSONObject(output.readLine())
    }

    private fun pairedNote(): Note {
        val code = ask("code").getString("code")
        val reply = (client.pair(host, code, "Aparelho de teste (app)") as Outcome.Ok).value
        return Note("aaaaaa01", host, reply.pcName, reply.token, reply.deviceId, "Aparelho de teste (app)", "")
    }

    @Test
    fun pairsReadsStateAndRemovesItself() {
        val note = pairedNote()
        assertEquals(16, note.deviceId.length)
        assertTrue(ask("devices").getJSONArray("names").toString().contains("Aparelho de teste (app)"))

        ask("notch-on")
        val open = (client.state(note) as Outcome.Ok).value
        assertTrue(open.notchAlive)
        assertFalse(open.gameMode)
        assertTrue(open.pcName.isNotEmpty())

        ask("game-on")
        assertTrue((client.state(note) as Outcome.Ok).value.gameMode)
        ask("game-off")
        ask("notch-off")
        assertFalse((client.state(note) as Outcome.Ok).value.notchAlive)
        ask("notch-on")

        assertEquals(Outcome.Ok(Unit), client.removeDevice(note))
        assertEquals(Outcome.Fail(BridgeError.REVOKED), client.state(note))
    }

    @Test
    fun codeWorksOnlyOnce() {
        val code = ask("code").getString("code")
        assertEquals(Outcome.Fail(BridgeError.CODE_REJECTED), client.pair(host, "x".repeat(22), "Aparelho"))
        val first = client.pair(host, code, "Aparelho") as Outcome.Ok
        assertEquals(Outcome.Fail(BridgeError.CODE_REJECTED), client.pair(host, code, "Aparelho"))
        client.removeDevice(Note("aaaaaa02", host, "", first.value.token, "", "", ""))
    }

    companion object {
        private lateinit var process: Process
        private lateinit var output: java.io.BufferedReader
        private lateinit var host: String

        @BeforeClass
        @JvmStatic
        fun start() {
            val android = System.getProperty("notch.android") ?: error("rode pelo Gradle")
            process = ProcessBuilder("node", File(android, "tools/test-bridge.js").path)
                .redirectError(ProcessBuilder.Redirect.INHERIT)
                .start()
            output = process.inputStream.bufferedReader()
            host = "127.0.0.1:${JSONObject(output.readLine()).getInt("port")}"
        }

        @AfterClass
        @JvmStatic
        fun stop() {
            // fechar a entrada encerra a ponte e apaga a pasta temporária
            process.outputStream.close()
            if (!process.waitFor(10, TimeUnit.SECONDS)) process.destroy()
        }
    }
}
