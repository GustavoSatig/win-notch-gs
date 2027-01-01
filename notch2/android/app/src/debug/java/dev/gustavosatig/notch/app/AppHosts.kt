package dev.gustavosatig.notch.app

import dev.gustavosatig.notch.core.HostRules

/** Debug: além da tailnet, a ponte de teste do PC vista pelo emulador (10.0.2.2, em HTTP) */
val appHosts = HostRules(testIp = "10.0.2.2")
