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

    @Test fun `a message ends after a pause`() {
        val speech = Speech(skip = 4)
        val states = (List(6) { 60 } + List(20) { 3000 } + List(40) { 60 }).map { speech.add(tone(it)) }
        assertEquals(6 + 20 + 14, states.indexOf(Speech.State.DONE))
        val wav = speech.wav()
        assertEquals("RIFF", String(wav, 0, 4))
        assertEquals(wav.size - 44, ByteBuffer.wrap(wav, 40, 4).order(ByteOrder.LITTLE_ENDIAN).int)
    }

    @Test fun `silence gives up`() {
        val speech = Speech(skip = 0)
        assertEquals(Speech.State.NOTHING, List(100) { speech.add(tone(60)) }.first { it != Speech.State.GOING })
    }
}
