package dev.contentarms.clawdshow

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.os.IBinder
import android.os.Process
import android.util.Base64
import android.util.Log
import kotlin.concurrent.thread

/**
 * Holds the microphone all the time and listens for "Hey Clawd". Nothing it hears leaves the device or is kept, except
 * the message that follows those words, which goes to the page.
 */
class EarService : Service() {
    @Volatile private var running = true

    // The rest is shared between the listening thread and the page's calls, under this lock.
    private val lock = Any()
    private val room = Room()
    private val audio by lazy { getSystemService(AudioManager::class.java) }
    private var speech: Speech? = null
    private var waiting: ((String?) -> Unit)? = null
    private var finished: String? = null
    private var isFinished = false
    var muted = false
        private set

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        startForeground(1, notice(this, "Listening for “Hey Clawd”"), ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE)
        Hub.ear = this
        thread(name = "ear") { listen() }
    }

    override fun onDestroy() {
        running = false
        Hub.ear = null
        super.onDestroy()
    }

    /** `straightAway` takes what has been said since the wake words. Otherwise it starts from now. */
    fun hear(straightAway: Boolean, done: (String?) -> Unit) = synchronized(lock) {
        waiting?.invoke(null)
        waiting = null
        if (straightAway && isFinished) {
            isFinished = false
            done(finished)
        } else {
            if (!straightAway || speech == null) speech = Speech(skip = 0, room)
            waiting = done
        }
    }

    fun stopHearing() = synchronized(lock) { finish(null) }

    private fun finish(wav: String?) {
        speech = null
        val done = waiting
        waiting = null
        // The page may not have asked yet, because it was still waking up.
        finished = wav
        isFinished = done == null && wav != null
        done?.invoke(wav)
    }

    @SuppressLint("MissingPermission")
    private fun listen() {
        Process.setThreadPriority(Process.THREAD_PRIORITY_URGENT_AUDIO)
        val asset = { name: String -> assets.open(name).use { it.readBytes() } }
        WakeWord(asset("melspectrogram.onnx"), asset("embedding_model.onnx"), Head(asset("hey_clawd.bin"))).use { wake ->
            while (running) {
                try {
                    record(wake)
                } catch (e: Exception) {
                    Log.e(TAG, "The microphone stopped", e)
                }
                // Something else may have it for a moment.
                if (running) Thread.sleep(2000)
            }
        }
    }

    @SuppressLint("MissingPermission")
    private fun record(wake: WakeWord) {
        val smallest = AudioRecord.getMinBufferSize(Speech.RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val mic = AudioRecord(
            MediaRecorder.AudioSource.VOICE_RECOGNITION, Speech.RATE, AudioFormat.CHANNEL_IN_MONO,
            AudioFormat.ENCODING_PCM_16BIT, maxOf(smallest, WakeWord.STEP * 2 * 12),
        )
        val echo = if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(mic.audioSessionId)?.apply { enabled = true } else null
        try {
            check(mic.state == AudioRecord.STATE_INITIALIZED) { "no microphone" }
            mic.startRecording()
            val step = ShortArray(WakeWord.STEP)
            var silent = 0
            var rest = 0
            var nearly = 0f
            // How loud you were, for the log.
            var loud = 0f
            while (running) {
                var got = 0
                while (got < step.size) {
                    val n = mic.read(step, got, step.size - got)
                    check(n > 0) { "reading failed: $n" }
                    got += n
                }
                // A room is never perfectly silent, so nothing but zeros means the button on top has cut the microphones off.
                silent = if (step.all { it.toInt() == 0 }) silent + 1 else 0
                val off = silent > 12
                if (off != muted) {
                    muted = off
                    if (off) stopHearing()
                    Hub.emit("muted", off)
                }
                if (off) continue

                val level = Speech.loudness(step)
                if (silent == 0) synchronized(lock) { room.add(level) }
                loud = maxOf(level, loud * 0.95f)
                val score = wake.score(step)
                if (rest > 0) rest--
                // Mistakes come from long talk, such as the television. In a quiet room it can listen out for fainter voices.
                // Songs played here come close by themselves, so then it has to be surer.
                val enough = if (audio.isMusicActive) maxOf(Hub.threshold, 0.7f) else Hub.threshold - if (room.quiet) 0.15f else 0f
                val woke = rest == 0 && score > enough
                if (woke) {
                    Log.i(TAG, "Hey Clawd, $score, voice $loud, room ${room.floor}")
                    rest = 25
                    nearly = 0f
                    synchronized(lock) {
                        finish(null)
                        isFinished = false
                        speech = Speech(skip = 4, room)
                    }
                    Hub.main.post { Hub.activity?.comeForward() ?: MainActivity.open(this) }
                    Hub.emit("wake", null)
                    continue
                }
                // Shows how close it came when it misses you. Only the numbers are written down.
                if (rest == 0 && score > 0.15f) nearly = maxOf(nearly, score)
                else if (nearly > 0f) {
                    Log.i(TAG, "Nearly woke, $nearly, voice $loud, room ${room.floor}, quiet ${room.quiet}")
                    nearly = 0f
                }
                hearMore(step, level)
            }
        } finally {
            echo?.release()
            mic.release()
        }
    }

    private fun hearMore(step: ShortArray, level: Float) = synchronized(lock) {
        val now = speech ?: return
        val state = now.add(step)
        Hub.emit("level", now.share(level).toDouble())
        if (state != Speech.State.GOING) Log.i(TAG, "Message $state, loudest ${now.loudest}, room ${room.floor}")
        when (state) {
            Speech.State.GOING -> Unit
            Speech.State.NOTHING -> finish(null)
            Speech.State.DONE -> finish(Base64.encodeToString(now.wav(), Base64.NO_WRAP))
        }
    }

    companion object {
        const val TAG = "Clawd"

        fun notice(service: Service, text: String): Notification {
            service.getSystemService(NotificationManager::class.java)
                .createNotificationChannel(NotificationChannel("clawd", "Clawd", NotificationManager.IMPORTANCE_LOW))
            return Notification.Builder(service, "clawd").setSmallIcon(R.drawable.icon).setContentTitle(text).build()
        }
    }
}
