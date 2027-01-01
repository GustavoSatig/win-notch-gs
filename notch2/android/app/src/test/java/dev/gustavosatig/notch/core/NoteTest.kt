package dev.gustavosatig.notch.core

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

private val TOKEN = "t".repeat(43)

private fun note(id: String, host: String = "pc-$id.rede.ts.net", token: String = TOKEN) =
    Note(id, host, "PC $id", token, "0123456789abcdef", "Aparelho", "2027-01-01T12:00:00Z")

class NoteTest {
    private val rules = HostRules()

    @Test
    fun savesAndReadsBack() {
        val list = listOf(note("aaaaaa01"), note("aaaaaa02"))
        assertEquals(list, Notes.parse(Notes.toJson(list), rules))
    }

    @Test
    fun dropsWhatDoesNotMatch() {
        val list = listOf(
            note("aaaaaa01"),
            note("aaaaaa02", host = "exemplo.com"),
            note("aaaaaa03", token = "curto"),
            note("aaaaaa04", host = "pc-aaaaaa01.rede.ts.net"),
            note("XX"),
        )
        assertEquals(listOf("aaaaaa01"), Notes.parse(Notes.toJson(list), rules)!!.map { it.id })
        assertNull(Notes.parse("lixo", rules))
        assertNull(Notes.parse("""{"v":2,"notes":[]}""", rules))
        assertEquals(emptyList<Note>(), Notes.parse("""{"v":1,"notes":["x",null]}""", rules))
    }

    @Test
    fun upToEightAndSameHostReplacesAccess() {
        var list = emptyList<Note>()
        for (i in 1..8) list = Notes.add(list, note("aaaaaa0$i"))!!
        assertNull(Notes.add(list, note("aaaaaa09")))
        assertFalse(Notes.canAdd(list, "outro.rede.ts.net"))
        assertTrue(Notes.canAdd(list, "pc-aaaaaa03.rede.ts.net"))
        val replaced = Notes.add(list, note("bbbbbb01", host = "pc-aaaaaa03.rede.ts.net", token = "n".repeat(43)))!!
        assertEquals(8, replaced.size)
        assertEquals("aaaaaa03", replaced[2].id)
        assertEquals("n".repeat(43), replaced[2].token)
        assertEquals(7, Notes.remove(replaced, "aaaaaa03").size)
    }

    @Test
    fun toStringNeverShowsTokenHostOrName() {
        val text = note("aaaaaa01").toString() + PairReply(TOKEN, "", "PC secreto")
        assertFalse(text.contains(TOKEN))
        assertFalse(text.contains("rede"))
        assertFalse(text.contains("PC "))
    }

    @Test
    fun namesAreCleanedAndIdsDoNotRepeat() {
        assertEquals("a b", Notes.cleanName("  a<>\n b ", "x"))
        assertEquals("x", Notes.cleanName("<>", "x"))
        assertEquals(40, Notes.cleanName("n".repeat(90), "x").length)
        var calls = 0
        val id = newNoteId(listOf(note("01010101"))) { ByteArray(4) { if (calls == 0) 1 else 2 }.also { calls++ } }
        assertEquals("02020202", id)
    }

    @Test
    fun cardSaysWhatIsHappening() {
        fun ok(alive: Boolean, game: Boolean) = Card.of(Outcome.Ok(PcState("PC", alive, game))).status
        assertEquals(CardStatus.CONNECTED, ok(alive = true, game = false))
        assertEquals(CardStatus.GAME_MODE, ok(alive = true, game = true))
        assertEquals(CardStatus.NOTCH_CLOSED, ok(alive = false, game = true))
        assertEquals(CardStatus.UNREACHABLE, Card.of(Outcome.Fail(BridgeError.NETWORK)).status)
        assertEquals(CardStatus.NOTCH_CLOSED, Card.of(Outcome.Fail(BridgeError.STARTING)).status)
        assertEquals(CardStatus.REVOKED, Card.of(Outcome.Fail(BridgeError.REVOKED)).status)
        assertNotNull(Card.of(Outcome.Fail(BridgeError.REVOKED)).detail)
    }
}
