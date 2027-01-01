package dev.gustavosatig.notch.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HostRulesTest {
    private val rules = HostRules()
    private val code = "abcDEF123_-xyz0123456789"

    private fun link(url: String) = rules.parsePairLink(url)

    @Test
    fun rightLinkGivesHostAndCode() {
        val parsed = link("https://pc-exemplo.rede-exemplo.ts.net/#parear=$code")!!
        assertEquals("pc-exemplo.rede-exemplo.ts.net", parsed.host)
        assertEquals(code, parsed.code)
        assertEquals("pc-exemplo.rede-exemplo.ts.net:8443", link("https://pc-exemplo.rede-exemplo.ts.net:8443/#parear=$code")!!.host)
    }

    @Test
    fun normalizesLikeTheBrowser() {
        assertEquals("pc.rede.ts.net", link("  HTTPS://PC.Rede.TS.NET:443/#parear=$code\n")!!.host)
        assertEquals("pc.rede.ts.net", link("https://pc.rede.ts.net#parear=$code")!!.host)
    }

    @Test
    fun rejectsEverythingElse() {
        val bad = listOf(
            "http://pc.rede.ts.net/#parear=$code",
            "https://pc.rede.exemplo.com/#parear=$code",
            "https://pc.rede.ts.net:444/#parear=$code",
            "https://pc.rede.ts.net:80/#parear=$code",
            "https://pc.rede.ts.net.exemplo.com/#parear=$code",
            "https://pc.rede-ts.net/#parear=$code",
            "https://pc.rede.ts.net./#parear=$code",
            "https://rede.ts.net/#parear=$code",
            "https://ts.net/#parear=$code",
            "https://alguem@pc.rede.ts.net/#parear=$code",
            "https://pc.rede.ts.net\\@exemplo.com/#parear=$code",
            "https://pc.rede.ts.net/painel#parear=$code",
            "https://pc.rede.ts.net/?x=1#parear=$code",
            "https://pc.rede.ts.net/#parear=curto",
            "https://pc.rede.ts.net/#parear=$code&x=1",
            "https://pc.rede.ts.net/#parear=" + "a".repeat(200),
            "https://pc.rede.ts.net/#outro=$code",
            "https://pc.rede.ts.net/",
            "https://10.0.2.2:47000/#parear=$code",
            "http://127.0.0.1:47000/#parear=$code",
            "pc.rede.ts.net/#parear=$code",
            "",
        )
        for (url in bad) assertNull(url, link(url))
        assertNull(link("https://" + "a".repeat(300) + ".rede.ts.net/#parear=$code"))
    }

    @Test
    fun productionOnlyTalksToTheTailnetOverHttps() {
        assertEquals("https://pc.rede.ts.net", rules.baseUrl("pc.rede.ts.net"))
        for (host in listOf("exemplo.com", "10.0.2.2:47000", "127.0.0.1:47000", "pc.rede.ts.net:80", "pc.rede.ts.net/x", "PC.rede.ts.net")) {
            assertNull(host, rules.baseUrl(host))
            assertFalse(host, rules.isHost(host))
        }
        assertTrue(rules.extraHeaders("pc.rede.ts.net").isEmpty())
    }

    @Test
    fun testBridgeOnlyExistsInTestRules() {
        val test = HostRules(testIp = "10.0.2.2")
        assertEquals("http://10.0.2.2:47000", test.baseUrl("10.0.2.2:47000"))
        assertEquals("127.0.0.1:47000", test.extraHeaders("10.0.2.2:47000")["Host"])
        assertEquals("10.0.2.2:47000", test.parsePairLink("http://10.0.2.2:47000/#parear=$code")!!.host)
        for (host in listOf("10.0.2.2", "10.0.2.2:0", "10.0.2.2:70000", "10.0.2.2:047", "10.0.2.3:47000")) assertNull(host, test.baseUrl(host))
        // a tailnet continua sem cabeçalho nenhum a mais
        assertTrue(test.extraHeaders("pc.rede.ts.net").isEmpty())
    }

    @Test
    fun labelAndSecretsStayOutOfToString() {
        assertEquals("pc-exemplo", HostRules.label("pc-exemplo.rede.ts.net:8443"))
        val parsed = link("https://pc.rede.ts.net/#parear=$code")!!
        assertFalse(parsed.toString().contains(code))
        assertFalse(parsed.toString().contains("rede"))
    }
}
