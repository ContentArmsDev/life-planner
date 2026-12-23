package dev.contentarms.clawdshow

import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Runs the real models on made-up voices, in the same 80 ms steps as the Echo Show. */
class HearingTest {
    private fun model(name: String) = File("src/main/assets/$name").readBytes()

    private fun samples(file: File): ShortArray {
        val b = ByteBuffer.wrap(file.readBytes()).order(ByteOrder.LITTLE_ENDIAN)
        return ShortArray(b.remaining() / 2) { b.short }
    }

    private fun best(sound: ShortArray): Float = WakeWord(model("melspectrogram.onnx"), model("embedding_model.onnx"), Head(model("hey_clawd.bin"))).use { wake ->
        (0..sound.size - WakeWord.STEP step WakeWord.STEP).maxOf { wake.score(sound.copyOfRange(it, it + WakeWord.STEP)) }
    }

    private fun clips(kind: String) = File("src/test/resources").listFiles()!!.filter { it.name.startsWith(kind) && it.name.endsWith(".pcm") }.sortedBy { it.name }

    @Test fun `wakes to Hey Clawd and not to other things`() {
        val yes = clips("yes").associate { it.name to best(samples(it)) }
        val no = clips("no").associate { it.name to best(samples(it)) }
        println("$yes\n$no")
        assertTrue(yes.isNotEmpty() && no.isNotEmpty())
        assertTrue("$yes", yes.values.all { it > MainActivity.USUAL })
        assertTrue("$no", no.values.all { it < MainActivity.USUAL })
    }

    private fun tone(level: Int) = ShortArray(WakeWord.STEP) { (if (it % 40 < 20) level else -level).toShort() }

    private fun hear(speech: Speech, room: Room, level: Int): Speech.State {
        room.add(level.toFloat())
        return speech.add(tone(level))
    }

    /** The levels are the Echo Show's own: its room measured 23 to 58, and a voice across the room is a little over 100. */
    @Test fun `a quiet voice counts, and is turned up`() {
        val room = Room()
        repeat(200) { room.add(if (it % 3 == 0) 26f else 45f) }
        assertTrue(room.quiet)
        val speech = Speech(skip = 0, room)
        val states = (List(6) { 45 } + List(20) { 120 } + List(40) { 45 }).map { hear(speech, room, it) }
        assertEquals(6 + 20 + 14, states.indexOf(Speech.State.DONE))
        val sound = ByteBuffer.wrap(speech.wav()).order(ByteOrder.LITTLE_ENDIAN)
        assertEquals(120 * 20, sound.getShort(44 + 10 * WakeWord.STEP * 2).toInt())
    }

    @Test fun `talk in the background is not a quiet room`() {
        val room = Room()
        repeat(200) { room.add(if (it % 4 == 0) 40f else 900f) }
        assertTrue(!room.quiet)
    }

    @Test fun `a message ends after a pause`() {
        val room = Room()
        val speech = Speech(skip = 4, room)
        val states = (List(6) { 60 } + List(20) { 3000 } + List(40) { 60 }).map { hear(speech, room, it) }
        assertEquals(6 + 20 + 14, states.indexOf(Speech.State.DONE))
        val wav = speech.wav()
        assertEquals("RIFF", String(wav, 0, 4))
        assertEquals(wav.size - 44, ByteBuffer.wrap(wav, 40, 4).order(ByteOrder.LITTLE_ENDIAN).int)
    }

    @Test fun `silence gives up`() {
        val room = Room()
        val speech = Speech(skip = 0, room)
        assertEquals(Speech.State.NOTHING, List(100) { hear(speech, room, 60) }.first { it != Speech.State.GOING })
    }
}
