package dev.gustavosatig.notch.core

/** Erros da ponte em palavras (a pessoa lê só estes textos) */
enum class BridgeError(val message: String) {
    CODE_REJECTED("Código vencido ou já usado. Conecte de novo pelo QR do notch (Ajustes › Celular)."),
    REVOKED("Conecte de novo pelo QR do notch (Ajustes › Celular)."),
    OWNER("Conta do Tailscale diferente."),
    RATE_LIMIT("Muitas tentativas. Espere um minuto e tente de novo."),
    DEVICE_LIMIT("O notch já tem 5 aparelhos. Desconecte um em Ajustes › Celular."),
    STARTING("O PC está ligado, mas o notch está fechado ou reiniciando."),
    NETWORK("Sem alcance. O Tailscale está ligado?"),
    SERVER("O notch respondeu com erro. Tente de novo.");

    companion object {
        /**
         * Status HTTP (0 = nem chegou) e o campo `error` da ponte. `pairing` muda o sentido do 401.
         * 502/504 sem JSON = o `tailscale serve` não achou a ponte, como o painel já trata.
         */
        fun of(status: Int, bridgeError: String?, pairing: Boolean): BridgeError = when {
            status == 0 -> NETWORK
            isStarting(status, bridgeError) -> STARTING
            status == 401 -> if (pairing) CODE_REJECTED else REVOKED
            status == 403 -> OWNER
            status == 429 -> RATE_LIMIT
            status == 409 && pairing -> DEVICE_LIMIT
            else -> SERVER
        }

        /** 503 da ponte ("iniciando") ou porta de entrada sem a ponte: vale tentar de novo */
        fun isStarting(status: Int, bridgeError: String?): Boolean =
            status == 503 || ((status == 502 || status == 504) && bridgeError == null)
    }
}

/** Resultado de uma chamada à ponte */
sealed interface Outcome<out T> {
    data class Ok<T>(val value: T) : Outcome<T>
    data class Fail(val error: BridgeError) : Outcome<Nothing>
}
