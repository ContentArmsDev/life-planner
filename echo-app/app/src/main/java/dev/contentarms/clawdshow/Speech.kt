package dev.contentarms.clawdshow

import java.io.ByteArrayOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/** How loud the room is when nobody speaks. The Echo's microphone is faint, so what counts as speech goes by the room and not by a fixed level. */
class Room {
    var floor = 60f
        private set
    /** Anything louder than this counts as speech. */
    val speech get() = max(floor * 3f, 45f)
    private val busy = BooleanArray(125)
    private var at = 0

    fun add(level: Float) {
        // It follows the quietest moments at once, and louder ones slowly.
        floor = min(floor * 1.01f, max(level, 8f))
        busy[at] = level > speech
        at = (at + 1) % busy.size
    }

    /** Whether the last ten seconds were mostly quiet. The newest two don't count, because "Hey Clawd" itself is in those. */
    val quiet get() = (0 until busy.size - 25).count { busy[(at + it) % busy.size] } < 25
}

/** Collects one spoken message in steps of 80 ms and notices when it is over. */
class Speech(private val skip: Int, private val room: Room) {
    enum class State { GOING, DONE, NOTHING }

    private val sound = ByteArrayOutputStream()
    private var steps = 0
    private var quiet = 0
    private var heard = false
    /** The loudest 80 ms so far. */
    var loudest = 0f
        private set

    fun add(samples: ShortArray): State {
        val bytes = ByteBuffer.allocate(samples.size * 2).order(ByteOrder.LITTLE_ENDIAN)
        samples.forEach { bytes.putShort(it) }
        sound.write(bytes.array())
        steps++
        val level = loudness(samples)
        // The end of the wake words themselves doesn't count.
        if (steps > skip && level > room.speech) {
            loudest = max(loudest, level)
            heard = true
            quiet = 0
        } else quiet++
        return when {
            heard && (quiet > PAUSE || steps > LONGEST) -> State.DONE
            !heard && steps > PATIENCE -> State.NOTHING
            else -> State.GOING
        }
    }

    /** How loud this moment is next to the rest of the message, from 0 to 1. */
    fun share(level: Float) = min(1f, level / max(loudest, room.speech * 3f))

    /** The message as a sound file, turned up so that a quiet voice is as easy to understand as a loud one. */
    fun wav(): ByteArray {
        val data = sound.toByteArray()
        val samples = ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN).asShortBuffer()
        val peak = (0 until samples.limit()).maxOfOrNull { abs(samples[it].toInt()) } ?: 0
        val louder = (LOUD / max(peak, 1)).coerceIn(1f, 20f)
        for (i in 0 until samples.limit()) samples.put(i, (samples[i] * louder).toInt().toShort())
        val head = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
        head.put("RIFF".toByteArray()).putInt(36 + data.size).put("WAVEfmt ".toByteArray()).putInt(16)
        head.putShort(1).putShort(1).putInt(RATE).putInt(RATE * 2).putShort(2).putShort(16)
        head.put("data".toByteArray()).putInt(data.size)
        return head.array() + data
    }

    companion object {
        const val RATE = 16_000
        private const val LOUD = 24_000f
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
