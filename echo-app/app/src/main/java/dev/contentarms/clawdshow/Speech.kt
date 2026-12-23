package dev.contentarms.clawdshow

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** Collects one spoken message in steps of 80 ms and notices when it is over. */
class Speech(private val skip: Int) {
    enum class State { GOING, DONE, NOTHING }

    private val sound = ByteArrayOutputStream()
    private var steps = 0
    private var quiet = 0
    private var heard = false
    private var floor = 300f

    fun add(samples: ShortArray): State {
        val bytes = ByteBuffer.allocate(samples.size * 2).order(ByteOrder.LITTLE_ENDIAN)
        samples.forEach { bytes.putShort(it) }
        sound.write(bytes.array())
        steps++
        val level = loudness(samples)
        // The quietest moments show how loud the room is.
        floor = min(floor * 1.01f, max(level, 40f))
        // The end of the wake words themselves doesn't count.
        if (steps > skip && level > max(floor * 3f, 250f)) {
            heard = true
            quiet = 0
        } else quiet++
        return when {
            heard && (quiet > PAUSE || steps > LONGEST) -> State.DONE
            !heard && steps > PATIENCE -> State.NOTHING
            else -> State.GOING
        }
    }

    fun wav(): ByteArray {
        val data = sound.toByteArray()
        val head = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        head.put("RIFF".toByteArray()).putInt(36 + data.size).put("WAVEfmt ".toByteArray()).putInt(16)
        head.putShort(1).putShort(1).putInt(RATE).putInt(RATE * 2).putShort(2).putShort(16)
        head.put("data".toByteArray()).putInt(data.size)
        return head.array() + data
    }

    companion object {
        const val RATE = 16_000
        private const val PAUSE = 14
        private const val PATIENCE = 75
        private const val LONGEST = 375

        fun loudness(samples: ShortArray): Float {
            var sum = 0.0
            for (s in samples) sum += s.toDouble() * s
            return sqrt(sum / samples.size).toFloat()
        }
    }
}
