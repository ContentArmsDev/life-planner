package dev.contentarms.clawdshow

import android.app.AlarmManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.media.ToneGenerator
import android.os.IBinder
import android.util.Log
import org.json.JSONArray

/** Alarms and timers belong to Android, so they ring even if the page or the internet is down. */
object Alarms {
    private const val LIST = "list"
    private const val COUNT = "count"
    private const val LATE = 10 * 60_000L

    private fun saved(context: Context) = context.getSharedPreferences("alarms", Context.MODE_PRIVATE)

    private fun ring(context: Context, number: Int, id: String): PendingIntent = PendingIntent.getBroadcast(
        context, number, Intent(context, AlarmReceiver::class.java).putExtra("id", id),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    /** Replaces every alarm with these. */
    fun set(context: Context, list: JSONArray) {
        val manager = context.getSystemService(AlarmManager::class.java)
        for (i in 0 until saved(context).getInt(COUNT, 0)) manager.cancel(ring(context, i, ""))
        saved(context).edit().putString(LIST, list.toString()).putInt(COUNT, list.length()).apply()
        val show = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        for (i in 0 until list.length()) {
            val item = list.getJSONObject(i)
            // After a power cut, one that was due a moment ago still rings. An older one doesn't.
            if (item.getLong("at") < System.currentTimeMillis() - LATE) continue
            manager.setAlarmClock(AlarmManager.AlarmClockInfo(item.getLong("at"), show), ring(context, i, item.getString("id")))
        }
    }

    fun restore(context: Context) = set(context, JSONArray(saved(context).getString(LIST, "[]")))
}

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        context.startForegroundService(Intent(context, RingService::class.java).putExtra("id", intent.getStringExtra("id")))
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Intent.ACTION_BOOT_COMPLETED) Alarms.restore(context)
    }
}

/** Rings until it is stopped, or for ten minutes. */
class RingService : Service() {
    private var player: MediaPlayer? = null
    private var tone: ToneGenerator? = null
    private val giveUp = Runnable { stopSelf() }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(2, EarService.notice(this, "Ringing"))
        val id = intent?.getStringExtra("id") ?: run { stopSelf(); return START_NOT_STICKY }
        Hub.ringing = id
        Hub.activity?.comeForward() ?: MainActivity.open(this)
        Hub.emit("ring", org.json.JSONObject().put("id", id))
        Hub.main.removeCallbacks(giveUp)
        Hub.main.postDelayed(giveUp, 10 * 60_000L)
        if (player == null && tone == null) sound()
        return START_NOT_STICKY
    }

    private fun sound() {
        // An alarm that can't be heard is no use.
        val audio = getSystemService(AudioManager::class.java)
        val most = audio.getStreamMaxVolume(AudioManager.STREAM_ALARM)
        if (audio.getStreamVolume(AudioManager.STREAM_ALARM) < most / 2) audio.setStreamVolume(AudioManager.STREAM_ALARM, most * 2 / 3, 0)
        try {
            val tune = RingtoneManager.getActualDefaultRingtoneUri(this, RingtoneManager.TYPE_ALARM) ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
            player = MediaPlayer().apply {
                setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
                setDataSource(this@RingService, tune)
                isLooping = true
                prepare()
                start()
            }
        } catch (e: Exception) {
            Log.w(EarService.TAG, "No alarm sound, so using a tone", e)
            player?.release()
            player = null
            tone = ToneGenerator(AudioManager.STREAM_ALARM, ToneGenerator.MAX_VOLUME).apply { startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD) }
        }
    }

    override fun onDestroy() {
        Hub.main.removeCallbacks(giveUp)
        player?.release()
        tone?.release()
        Hub.ringing = null
        super.onDestroy()
    }
}
