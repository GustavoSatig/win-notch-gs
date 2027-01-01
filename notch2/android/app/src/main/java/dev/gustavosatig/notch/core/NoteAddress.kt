package dev.gustavosatig.notch.core

/** Link do QR lido: endereço do PC e código de pareamento (o código nunca aparece em toString) */
class PairLink(val host: String, val code: String) {
    override fun toString() = "PairLink"
}

/**
 * Quais endereços valem e o que cada um recebe. Produção: só `<máquina>.<tailnet>.ts.net` (443 ou 8443) em HTTPS,
 * o mesmo formato do painel (ui/src/phone/phone-logic.ts).
 * [testIp] só existe nos builds de teste: aceita `<testIp>:<porta>` em HTTP (ponte de teste) e manda o que o `tailscale serve` mandaria.
 */
class HostRules(private val testIp: String? = null) {

    /** [host] já normalizado (minúsculas, porta 443 omitida) */
    fun isHost(host: String): Boolean = TAILNET_HOST.matches(host) || testPort(host) != null

    /** Endereço base das chamadas; host fora do formato = null (o token nunca vai a ele) */
    fun baseUrl(host: String): String? = when {
        TAILNET_HOST.matches(host) -> "https://$host"
        testPort(host) != null -> "http://$host"
        else -> null
    }

    /** Cabeçalhos a mais: só a ponte de teste recebe */
    fun extraHeaders(host: String): Map<String, String> {
        val port = testPort(host) ?: return emptyMap()
        val headers = mutableMapOf("Tailscale-User-Login" to TEST_LOGIN)
        // a ponte só aceita Host 127.0.0.1:<porta> ou *.ts.net
        if (testIp != LOOPBACK) headers["Host"] = "$LOOPBACK:$port"
        return headers
    }

    /** `https://<máquina>.<tailnet>.ts.net[:8443]/#parear=<código>`; outra coisa = null */
    fun parsePairLink(text: String): PairLink? {
        val raw = text.trim()
        if (raw.isEmpty() || raw.length > LINK_MAX) return null
        val match = LINK.matchEntire(raw) ?: return null
        val (scheme, name, port, hash) = match.destructured
        val code = PAIR_HASH.matchEntire(hash)?.groupValues?.get(1) ?: return null
        val secure = scheme.equals("https", ignoreCase = true)
        val portNumber = if (port.isEmpty()) null else port.toInt()
        val defaultPort = if (secure) 443 else 80
        val host = name.lowercase() + if (portNumber == null || portNumber == defaultPort) "" else ":$portNumber"
        val valid = if (secure) TAILNET_HOST.matches(host) else testPort(host) != null
        return if (valid) PairLink(host, code) else null
    }

    private fun testPort(host: String): Int? {
        val ip = testIp ?: return null
        if (!host.startsWith("$ip:")) return null
        val port = host.substring(ip.length + 1).toIntOrNull() ?: return null
        return if (port in 1..65535 && host == "$ip:$port") port else null
    }

    companion object {
        /** Conta falsa que a ponte de teste reconhece como dona */
        const val TEST_LOGIN = "dono@example.com"
        private const val LOOPBACK = "127.0.0.1"
        private const val LINK_MAX = 300
        private val TAILNET_HOST = Regex("[a-z0-9]([a-z0-9-]*[a-z0-9])?\\.[a-z0-9]([a-z0-9-]*[a-z0-9])?\\.ts\\.net(:8443)?")
        private val LINK = Regex("([Hh][Tt][Tt][Pp][Ss]?)://([A-Za-z0-9.-]+)(?::(\\d{1,5}))?/?(#.*)")
        private val PAIR_HASH = Regex("#parear=([A-Za-z0-9_-]{16,100})")

        /** Primeiro rótulo do endereço, nome padrão do PC */
        fun label(host: String): String = host.substringBefore('.').substringBefore(':')
    }
}
