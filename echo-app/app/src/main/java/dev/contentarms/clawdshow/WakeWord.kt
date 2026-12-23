package dev.contentarms.clawdshow

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.nio.FloatBuffer
import kotlin.math.exp

/**
 * Scores how much the last two seconds sound like "Hey Clawd". The two sound models are openWakeWord's (Apache 2.0).
 * The small network on top was trained for this app, on made-up voices saying the words.
 */
class WakeWord(mel: ByteArray, embedding: ByteArray, private val head: Head) : AutoCloseable {
    private val env = OrtEnvironment.getEnvironment()
    private val options = OrtSession.SessionOptions().apply { setIntraOpNumThreads(1) }
    private val mel = env.createSession(mel, options)
    private val embedding = env.createSession(embedding, options)

    private val sound = FloatArray(STEP + BEFORE)
    private val bands = FloatArray(FRAMES * BANDS)
    private val marks = FloatArray(Head.STEPS * Head.WIDTH)
    /** Counts up to the point where the buffers hold real sound. */
    private var fed = 0

    /** Takes the next 80 ms. Returns 0 to 1. */
    fun score(samples: ShortArray): Float {
        System.arraycopy(sound, STEP, sound, 0, BEFORE)
        for (i in 0 until STEP) sound[BEFORE + i] = samples[i].toFloat()

        val fresh = run(mel, sound, longArrayOf(1, sound.size.toLong()))
        val count = minOf(bands.size, fresh.size)
        System.arraycopy(bands, count, bands, 0, bands.size - count)
        for (i in 0 until count) bands[bands.size - count + i] = fresh[fresh.size - count + i] / 10f + 2f

        val mark = run(embedding, bands, longArrayOf(1, FRAMES.toLong(), BANDS.toLong(), 1))
        System.arraycopy(marks, Head.WIDTH, marks, 0, marks.size - Head.WIDTH)
        System.arraycopy(mark, 0, marks, marks.size - Head.WIDTH, Head.WIDTH)

        return if (++fed < WARM_UP) 0f else head.score(marks)
    }

    private fun run(model: OrtSession, input: FloatArray, shape: LongArray): FloatArray =
        OnnxTensor.createTensor(env, FloatBuffer.wrap(input), shape).use { tensor ->
            model.run(mapOf(model.inputNames.first() to tensor)).use { out ->
                val buffer = (out[0] as OnnxTensor).floatBuffer
                FloatArray(buffer.remaining()).also { buffer.get(it) }
            }
        }

    override fun close() {
        mel.close()
        embedding.close()
        options.close()
    }

    companion object {
        const val STEP = 1280
        private const val BEFORE = 480
        private const val FRAMES = 76
        private const val BANDS = 32
        private const val WARM_UP = 26
    }
}

/** A few plain networks that vote. Each is layers of weights with everything below zero cut off, ending in a chance from 0 to 1. */
class Head(file: ByteArray) {
    private class Layer(val weights: FloatArray, val bias: FloatArray)

    private val numbers = ByteBuffer.wrap(file).order(ByteOrder.LITTLE_ENDIAN)
    private val mean = floats(STEPS * WIDTH)
    private val scale = floats(STEPS * WIDTH)
    private val networks = List(numbers.int) {
        val sizes = List(numbers.int) { numbers.int }
        sizes.zipWithNext { from, to -> Layer(floats(from * to), floats(to)) }
    }
    /** The last few answers. One loud moment isn't enough: it has to hold for a quarter of a second. */
    private val recent = FloatArray(3)

    private fun floats(n: Int) = FloatArray(n) { numbers.float }

    fun score(input: FloatArray): Float {
        val x = FloatArray(input.size) { (input[it] - mean[it]) * scale[it] }
        System.arraycopy(recent, 1, recent, 0, recent.size - 1)
        recent[recent.size - 1] = networks.sumOf { vote(it, x).toDouble() }.toFloat() / networks.size
        return recent.average().toFloat()
    }

    private fun vote(layers: List<Layer>, input: FloatArray): Float {
        var x = input
        layers.forEachIndexed { n, layer ->
            val next = layer.bias.copyOf()
            for (i in x.indices) {
                val v = x[i]
                if (v == 0f) continue
                val row = i * next.size
                for (j in next.indices) next[j] += v * layer.weights[row + j]
            }
            if (n < layers.size - 1) for (j in next.indices) if (next[j] < 0f) next[j] = 0f
            x = next
        }
        return 1f / (1f + exp(-x[0]))
    }

    companion object {
        const val STEPS = 16
        const val WIDTH = 96
    }
}
