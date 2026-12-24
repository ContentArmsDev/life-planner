package dev.contentarms.clawdshow

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import android.provider.Settings
import android.util.Log
import android.view.Gravity
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.ViewGroup.LayoutParams.WRAP_CONTENT
import android.view.WindowInsets
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import org.json.JSONArray
import org.json.JSONObject
import kotlin.math.roundToInt

/** The only screen: the assistant's page, with the web browser above it when that is open. */
@SuppressLint("SetJavaScriptEnabled")
class MainActivity : Activity() {
    private lateinit var root: FrameLayout
    private lateinit var page: WebView
    private lateinit var browser: Browser
    private lateinit var offline: View
    private lateinit var speakers: Speakers
    private lateinit var audio: AudioManager
    private var port: JavaScriptReplyProxy? = null
    private var failed = false

    private val home = Uri.parse(BuildConfig.PAGE)
    private val focus = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
        .setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT).build()).build()

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        Hub.activity = this
        audio = getSystemService(AudioManager::class.java)
        volumeControlStream = AudioManager.STREAM_MUSIC
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        speakers = Speakers(this)
        browser = Browser(this)
        page = makePage()
        offline = makeOffline()
        root = FrameLayout(this).apply {
            setBackgroundColor(Color.BLACK)
            for (v in listOf(page, browser, offline)) addView(v, FrameLayout.LayoutParams(MATCH_PARENT, MATCH_PARENT))
        }
        setContentView(root)
        // The keyboard pushes everything up instead of covering what you type into. Android doesn't do that by itself for full-screen apps.
        if (Build.VERSION.SDK_INT >= 30) {
            window.setDecorFitsSystemWindows(false)
            root.setOnApplyWindowInsetsListener { v, insets ->
                v.setPadding(0, 0, 0, insets.getInsets(WindowInsets.Type.ime()).bottom)
                WindowInsets.CONSUMED
            }
        }
        page.loadUrl(BuildConfig.PAGE)

        val wanted = arrayOf(Manifest.permission.RECORD_AUDIO, Manifest.permission.CAMERA, Manifest.permission.ACCESS_FINE_LOCATION)
            .filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (wanted.isNotEmpty()) requestPermissions(wanted.toTypedArray(), 1)
        startEar()
    }

    override fun onRequestPermissionsResult(code: Int, permissions: Array<out String>, results: IntArray) = startEar()

    private fun startEar() {
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) startForegroundService(Intent(this, EarService::class.java))
    }

    override fun onWindowFocusChanged(has: Boolean) {
        super.onWindowFocusChanged(has)
        @Suppress("DEPRECATION")
        if (has) window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or View.SYSTEM_UI_FLAG_FULLSCREEN or
            View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
    }

    override fun onDestroy() {
        if (Hub.activity === this) Hub.activity = null
        Hub.main.removeCallbacks(again)
        letGoOfSpotify()
        speakers.close()
        browser.close()
        page.destroy()
        super.onDestroy()
    }

    /** This is the home screen, so there is nothing to go back to. */
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() { if (browser.isOpen) browser.back() }

    override fun onKeyDown(code: Int, event: KeyEvent): Boolean {
        val volume = code == KeyEvent.KEYCODE_VOLUME_UP || code == KeyEvent.KEYCODE_VOLUME_DOWN
        // Any button on top quietens an alarm, even if the page can't.
        if (Hub.ringing != null && (volume || code == KeyEvent.KEYCODE_VOLUME_MUTE)) {
            stopRinging()
            Hub.emit("quiet", null)
            return true
        }
        if (!volume) return super.onKeyDown(code, event)
        setVolume((volumeNow() + if (code == KeyEvent.KEYCODE_VOLUME_UP) 7 else -7).coerceIn(0, 100))
        return true
    }

    fun comeForward() = open(this)

    // The page

    private fun makePage() = WebView(this).apply {
        setBackgroundColor(Color.BLACK)
        settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            textZoom = 100
        }
        webViewClient = object : WebViewClient() {
            // Only its own pages, and Spotify's while you link it.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val host = request.url.host ?: return true
                return request.url.scheme != "https" || !(host == home.host || host == "spotify.com" || host.endsWith(".spotify.com"))
            }
            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (!request.isForMainFrame) return
                failed = true
                offline.visibility = View.VISIBLE
                Hub.main.postDelayed(again, 10_000)
            }
            override fun onPageStarted(view: WebView, url: String, icon: android.graphics.Bitmap?) { failed = false; port = null }
            override fun onPageFinished(view: WebView, url: String) { if (!failed) offline.visibility = View.GONE }
            override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { recreate(); return true }
        }
        webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                val ours = request.origin.host == home.host && request.origin.scheme == "https"
                val camera = arrayOf(PermissionRequest.RESOURCE_VIDEO_CAPTURE)
                if (ours && request.resources.contentEquals(camera) && checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) request.grant(camera)
                else request.deny()
            }
        }
        // Only the assistant's own site can use what the app offers.
        WebViewCompat.addWebMessageListener(this, "EchoShow", setOf("https://${home.host}")) { _, message, _, mainFrame, reply ->
            if (mainFrame) {
                port = reply
                message.data?.let { onCall(JSONObject(it), reply) }
            }
        }
    }

    private val again = Runnable { page.loadUrl(BuildConfig.PAGE) }

    private fun makeOffline() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        gravity = Gravity.CENTER
        visibility = View.GONE
        setBackgroundColor(0xFF14235C.toInt())
        addView(TextView(context).apply { text = "Clawd can’t reach the internet. It keeps trying."; textSize = 22f; gravity = Gravity.CENTER; setTextColor(Color.WHITE) })
        addView(Button(context).apply { text = "Wi-Fi settings"; setOnClickListener { startActivity(Intent(Settings.ACTION_WIFI_SETTINGS)) } }, LinearLayout.LayoutParams(WRAP_CONTENT, WRAP_CONTENT).apply { topMargin = 40 })
    }

    fun toPage(message: JSONObject) { port?.postMessage(message.toString()) }

    // What the page can ask for

    private fun onCall(call: JSONObject, reply: JavaScriptReplyProxy) {
        val id = call.getInt("id")
        val args = call.optJSONObject("args") ?: JSONObject()
        val ok = { value: Any? -> reply.postMessage(JSONObject().put("id", id).put("ok", value ?: JSONObject.NULL).toString()) }
        val no = { problem: String -> reply.postMessage(JSONObject().put("id", id).put("error", problem).toString()) }
        val either = { value: Any?, problem: String? -> if (problem == null) ok(value) else no(problem) }
        try {
            when (val does = call.getString("does")) {
                "hello" -> ok(JSONObject().put("volume", volumeNow()).put("muted", Hub.ear?.muted == true).put("ringing", Hub.ringing ?: JSONObject.NULL).put("model", Build.MODEL).put("names", names()))
                "hear" -> Hub.ear?.hear(args.optBoolean("now")) { wav -> Hub.main.post { ok(wav) } } ?: no("The microphone isn’t allowed yet.")
                "stopHearing" -> { Hub.ear?.stopHearing(); ok(null) }
                "attention" -> { attention(args.getBoolean("on")); ok(null) }
                "sensitivity" -> { Hub.threshold = THRESHOLDS[(args.getInt("value") - 1).coerceIn(THRESHOLDS.indices)]; ok(null) }
                "volume" -> { setVolume(args.getInt("level").coerceIn(0, 100)); ok(null) }
                "brightness" -> { window.attributes = window.attributes.apply { screenBrightness = args.getInt("level").coerceIn(1, 100) / 100f }; ok(null) }
                "alarms" -> { Alarms.set(this, args.getJSONArray("list")); ok(null) }
                "stopRinging" -> { stopRinging(); ok(null) }
                "bluetoothList" -> { speakers.tell(); ok(null) }
                "bluetoothScan" -> { speakers.scan(); ok(null) }
                "bluetoothConnect" -> speakers.connect(args.getString("address")) { either(null, it) }
                "bluetoothReceive" -> speakers.receive { either(null, it) }
                "bluetoothForget" -> { speakers.forget(args.getString("address")); ok(null) }
                "bluetoothSettings" -> { startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS)); ok(null) }
                "wifiSettings" -> { startActivity(Intent(Settings.ACTION_WIFI_SETTINGS)); ok(null) }
                "apps" -> ok(otherApps())
                "launch" -> {
                    val start = packageManager.getLaunchIntentForPackage(args.getString("app"))
                    if (start != null) { startActivity(start); ok(null) } else no("That app isn’t here any more.")
                }
                "wakeSpotify" -> ok(JSONObject().put("installed", wakeSpotify(args.optString("how"))))
                "browse" -> {
                    val url = args.getString("url")
                    if (Uri.parse(url).scheme in listOf("https", "http")) browser.browse(url) { ok(it) } else no("That isn’t a web address.")
                }
                "page" -> if (browser.isOpen) browser.read { ok(it) } else no("The browser isn’t open.")
                "browser" -> browser.act(args.getString("action")) { either(null, it) }
                "click" -> browser.click(args.getInt("number")) { value, problem -> either(value, problem) }
                "type" -> browser.type(args.getInt("number"), args.getString("text")) { value, problem -> either(value, problem) }
                else -> no("The app needs updating before it can do that ($does).")
            }
        } catch (e: Exception) {
            Log.e(EarService.TAG, "Couldn't do ${call.optString("does")}", e)
            no(e.message ?: "That didn’t work.")
        }
    }

    /** This is the home screen, so there is no other way to open an app that was added later. */
    private fun otherApps(): JSONArray {
        val icons = packageManager.queryIntentActivities(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER), 0)
        val added = icons.filter { it.activityInfo.packageName != packageName && it.activityInfo.applicationInfo.flags and ApplicationInfo.FLAG_SYSTEM == 0 }
        return JSONArray(added.map { JSONObject().put("app", it.activityInfo.packageName).put("name", it.loadLabel(packageManager).toString()) })
    }

    /** While Clawd listens or talks, music gets quieter and the browser makes room for the words below it. */
    private fun attention(on: Boolean) {
        if (on) audio.requestAudioFocus(focus) else audio.abandonAudioFocusRequest(focus)
        browser.layoutParams = (browser.layoutParams as FrameLayout.LayoutParams).apply { bottomMargin = if (on) root.height / 6 else 0 }
    }

    private fun stopRinging() {
        Hub.ringing = null
        stopService(Intent(this, RingService::class.java))
    }

    private val mostVolume get() = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
    /** The page's own number is kept, because Android has far fewer steps than 100. */
    private var volume = -1
    private fun volumeNow(): Int {
        val steps = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
        if (volume < 0 || (volume * mostVolume / 100f).roundToInt() != steps) volume = steps * 100 / mostVolume
        return volume
    }
    private fun setVolume(level: Int) {
        volume = level
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, (level * mostVolume / 100f).roundToInt(), 0)
        Hub.emit("volume", JSONObject().put("level", level).put("shown", true))
    }

    /** Holding on to one of Spotify's services starts its app out of sight, and stops Android from closing it again to save memory. */
    private val hold = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName, service: IBinder) = Unit
        override fun onServiceDisconnected(name: ComponentName) = Unit
    }
    private var held = false

    /**
     * Spotify can only be played on once its app has started. The page asks for the next way when one hasn't worked:
     * hold on to it, press play on it, and only then open it for a moment.
     */
    private fun wakeSpotify(how: String): Boolean {
        val opened = packageManager.getLaunchIntentForPackage(SPOTIFY) ?: return false
        Log.i(EarService.TAG, "Starting Spotify: $how")
        when (how) {
            "hold" -> {
                letGoOfSpotify()
                val service = packageManager.queryIntentServices(Intent("android.media.browse.MediaBrowserService").setPackage(SPOTIFY), 0).firstOrNull()?.serviceInfo ?: return true
                held = true
                val found = bindService(Intent("android.media.browse.MediaBrowserService").setClassName(SPOTIFY, service.name), hold, BIND_AUTO_CREATE or BIND_IMPORTANT)
                Log.i(EarService.TAG, "Holding ${service.name}: $found")
            }
            "press" -> {
                val receiver = packageManager.queryBroadcastReceivers(Intent(Intent.ACTION_MEDIA_BUTTON).setPackage(SPOTIFY), 0).firstOrNull()?.activityInfo ?: return true
                for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) {
                    sendOrderedBroadcast(Intent(Intent.ACTION_MEDIA_BUTTON).setClassName(SPOTIFY, receiver.name).addFlags(Intent.FLAG_RECEIVER_FOREGROUND)
                        .putExtra(Intent.EXTRA_KEY_EVENT, KeyEvent(action, KeyEvent.KEYCODE_MEDIA_PLAY)), null)
                }
            }
            else -> {
                startActivity(opened.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                Hub.main.postDelayed({ open(applicationContext) }, 6000)
            }
        }
        return true
    }

    private fun letGoOfSpotify() {
        if (held) unbindService(hold)
        held = false
    }

    /** What Spotify may call this device. */
    private fun names() = JSONArray(listOfNotNull(Build.MODEL, Settings.Global.getString(contentResolver, "device_name"),
        try { Settings.Secure.getString(contentResolver, "bluetooth_name") } catch (e: SecurityException) { null }))

    companion object {
        private const val SPOTIFY = "com.spotify.music"
        /** From "hardly ever wakes by mistake" to "hears you from furthest away". */
        const val USUAL = 0.66f
        private val THRESHOLDS = floatArrayOf(0.82f, 0.75f, USUAL, 0.59f, 0.5f)

        fun open(context: Context) = context.startActivity(Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT))
    }
}
