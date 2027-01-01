package dev.gustavosatig.notch.link

import dev.gustavosatig.notch.core.BridgeError
import dev.gustavosatig.notch.core.HostRules
import dev.gustavosatig.notch.core.Note
import dev.gustavosatig.notch.core.Notes
import dev.gustavosatig.notch.core.Outcome
import dev.gustavosatig.notch.core.PairReply
import dev.gustavosatig.notch.core.PcState
import org.json.JSONException
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

private const val CONNECT_TIMEOUT_MS = 4_000
private const val READ_TIMEOUT_MS = 6_000
private const val BODY_MAX = 64 * 1024
private const val RETRY_WAIT_MS = 2_000L
private const val RETRIES = 3
/** Resposta maior que o limite: não é um status HTTP, vira erro do servidor */
private const val TOO_BIG = -1

/**
 * Cliente da ponte de um PC (bloqueante: chamar fora da tela). Sem seguir redirecionamento, resposta até 64 KB e o
 * token de um PC só vai ao endereço dele. Não registra nada.
 */
class BridgeClient(
    private val rules: HostRules,
    private val sleep: (Long) -> Unit = { Thread.sleep(it) },
) {
    /** Troca o código do QR pelo token deste aparelho (o código vale uma vez) */
    fun pair(host: String, code: String, name: String): Outcome<PairReply> {
        val body = JSONObject().put("code", code).put("name", name).toString()
        val reply = call(host, "/api/pair", "POST", token = null, body = body)
        if (reply.status != 200) return fail(reply, pairing = true)
        val json = reply.json ?: return Outcome.Fail(BridgeError.SERVER)
        val token = json.optString("token")
        if (!Notes.TOKEN.matches(token)) return Outcome.Fail(BridgeError.SERVER)
        val deviceId = json.optString("deviceId")
        return Outcome.Ok(PairReply(token, if (Notes.DEVICE_ID.matches(deviceId)) deviceId else "", json.optString("pcName")))
    }

    /** Notch aberto, Modo Jogo e nome do PC */
    fun state(note: Note): Outcome<PcState> {
        val reply = call(note.host, "/api/state", "GET", note.token)
        if (reply.status != 200) return fail(reply, pairing = false)
        val pc = reply.json?.optJSONObject("pc")
        val notch = reply.json?.optJSONObject("notch")
        if (pc == null || notch == null) return Outcome.Fail(BridgeError.SERVER)
        return Outcome.Ok(PcState(pc.optString("name"), notch.optBoolean("alive"), reply.json.optBoolean("gameMode")))
    }

    /** Este aparelho se remove do PC (o token deixa de valer) */
    fun removeDevice(note: Note): Outcome<Unit> {
        val reply = call(note.host, "/api/device", "DELETE", note.token)
        return if (reply.status == 204) Outcome.Ok(Unit) else fail(reply, pairing = false)
    }

    private fun fail(reply: Reply, pairing: Boolean) = Outcome.Fail(BridgeError.of(reply.status, reply.error, pairing))

    private class Reply(val status: Int, val json: JSONObject? = null) {
        val error: String? get() = json?.optString("error")?.ifEmpty { null }
    }

    /** A chamada, tentando de novo em 2 s (até 3 vezes) enquanto a ponte está iniciando */
    private fun call(host: String, path: String, method: String, token: String?, body: String? = null): Reply {
        var reply = once(host, path, method, token, body)
        var tries = 0
        while (BridgeError.isStarting(reply.status, reply.error) && tries < RETRIES) {
            tries++
            sleep(RETRY_WAIT_MS)
            reply = once(host, path, method, token, body)
        }
        return reply
    }

    private fun once(host: String, path: String, method: String, token: String?, body: String?): Reply {
        val base = rules.baseUrl(host) ?: return Reply(0)
        var connection: HttpURLConnection? = null
        return try {
            val http = URL(base + path).openConnection() as HttpURLConnection
            connection = http
            http.requestMethod = method
            http.instanceFollowRedirects = false
            http.useCaches = false
            http.connectTimeout = CONNECT_TIMEOUT_MS
            http.readTimeout = READ_TIMEOUT_MS
            rules.extraHeaders(host).forEach { (name, value) -> http.setRequestProperty(name, value) }
            if (token != null) http.setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                val bytes = body.toByteArray(Charsets.UTF_8)
                http.doOutput = true
                http.setRequestProperty("Content-Type", "application/json")
                http.setFixedLengthStreamingMode(bytes.size)
                http.outputStream.use { it.write(bytes) }
            }
            val status = http.responseCode
            val stream = if (status >= 400) http.errorStream else http.inputStream
            val text = stream?.use { readLimited(it) }
            // grande demais: não dá para confiar em nada dela
            if (stream != null && text == null) Reply(TOO_BIG) else Reply(status, parse(text))
        } catch (_: IOException) {
            Reply(0)
        } finally {
            connection?.disconnect()
        }
    }

    /** Lê até 64 KB; passou disso = null */
    private fun readLimited(stream: InputStream): String? {
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(8 * 1024)
        while (true) {
            val read = stream.read(buffer)
            if (read < 0) return out.toString(Charsets.UTF_8.name())
            out.write(buffer, 0, read)
            if (out.size() > BODY_MAX) return null
        }
    }

    private fun parse(text: String?): JSONObject? {
        if (text.isNullOrBlank()) return null
        return try {
            JSONObject(text)
        } catch (_: JSONException) {
            null
        }
    }
}
