package dev.gustavosatig.notch.link

import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.InetAddress
import java.net.ServerSocket
import java.util.Collections
import kotlin.concurrent.thread

/** Um pedido que chegou: linha inicial e cabeçalhos (nomes em minúsculas) */
class Seen(val method: String, val path: String, val headers: Map<String, String>, val body: String)

class FakeReply(val status: Int, val body: String = "", val headers: Map<String, String> = emptyMap())

/** Servidor HTTP mínimo em 127.0.0.1, porta aleatória: uma conexão por pedido */
class FakeServer(private val answer: (Seen) -> FakeReply) : AutoCloseable {
    private val socket = ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"))
    val host = "127.0.0.1:${socket.localPort}"
    val seen: MutableList<Seen> = Collections.synchronizedList(mutableListOf())

    init {
        thread(isDaemon = true) {
            while (!socket.isClosed) {
                try {
                    socket.accept().use { client ->
                        client.soTimeout = 5000
                        val input = BufferedReader(InputStreamReader(client.getInputStream(), Charsets.ISO_8859_1))
                        val first = input.readLine()?.split(' ') ?: return@use
                        val headers = mutableMapOf<String, String>()
                        while (true) {
                            val line = input.readLine()
                            if (line.isNullOrEmpty()) break
                            headers[line.substringBefore(':').lowercase()] = line.substringAfter(':').trim()
                        }
                        val length = headers["content-length"]?.toInt() ?: 0
                        val body = CharArray(length)
                        var read = 0
                        while (read < length) read += input.read(body, read, length - read).also { check(it >= 0) }
                        val request = Seen(first[0], first[1], headers, String(body))
                        seen.add(request)
                        val reply = answer(request)
                        val bytes = reply.body.toByteArray()
                        val head = StringBuilder("HTTP/1.1 ${reply.status} X\r\nConnection: close\r\nContent-Length: ${bytes.size}\r\n")
                        reply.headers.forEach { (name, value) -> head.append("$name: $value\r\n") }
                        head.append("\r\n")
                        client.getOutputStream().apply {
                            write(head.toString().toByteArray())
                            write(bytes)
                            flush()
                        }
                    }
                } catch (_: Exception) {
                    // cliente desistiu (resposta grande demais) ou o servidor fechou
                }
            }
        }
    }

    override fun close() = socket.close()
}
