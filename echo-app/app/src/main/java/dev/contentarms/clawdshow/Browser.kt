package dev.contentarms.clawdshow

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Color
import android.os.SystemClock
import android.text.InputType
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup.LayoutParams.MATCH_PARENT
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import java.net.URLEncoder
import org.json.JSONObject
import org.json.JSONTokener

/**
 * The web browser that Clawd can drive. It has nothing to do with the assistant's own page: sites opened here can't reach
 * the microphone, the camera or anything else the app offers.
 */
@SuppressLint("SetJavaScriptEnabled", "ViewConstructor", "ClickableViewAccessibility")
class Browser(context: Context) : FrameLayout(context) {
    private var web: WebView? = null
    private var video: View? = null
    private var videoDone: WebChromeClient.CustomViewCallback? = null
    private var loaded: Runnable? = null
    val isOpen get() = visibility == VISIBLE

    private val script by lazy { context.assets.open("page.js").use { it.readBytes().decodeToString() } }

    init {
        setBackgroundColor(Color.BLACK)
        visibility = GONE
    }

    private val bar = LinearLayout(context).apply {
        setBackgroundColor(0xFF1F2125.toInt())
        // Takes the focus when the browser opens, so that the keyboard waits until you touch the address.
        isFocusableInTouchMode = true
        gravity = Gravity.CENTER_VERTICAL
    }
    private val address = EditText(context).apply {
        inputType = InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_URI
        imeOptions = EditorInfo.IME_ACTION_GO or EditorInfo.IME_FLAG_NO_EXTRACT_UI or EditorInfo.IME_FLAG_NO_FULLSCREEN
        hint = "Search or type a web address"
        textSize = 18f
        setSingleLine()
        setSelectAllOnFocus(true)
        setTextColor(Color.WHITE)
        setHintTextColor(0xFF9298A3.toInt())
        background = null
        setOnFocusChangeListener { _, has -> if (!has) showAddress() }
        setOnEditorActionListener { _, _, event ->
            // A real keyboard reports the key going down and coming up.
            if (event == null || event.action == KeyEvent.ACTION_DOWN) go(text.toString())
            true
        }
    }

    init {
        val size = (BAR * resources.displayMetrics.density).toInt()
        bar.addView(button("‹", "Back") { back() }, LinearLayout.LayoutParams(size, size))
        bar.addView(address, LinearLayout.LayoutParams(0, size, 1f))
        bar.addView(button("✕", "Close the browser") { close() }, LinearLayout.LayoutParams(size, size))
        addView(bar, LayoutParams(MATCH_PARENT, size, Gravity.TOP))
    }

    private fun button(sign: String, says: String, act: () -> Unit) = TextView(context).apply {
        text = sign
        textSize = 28f
        gravity = Gravity.CENTER
        contentDescription = says
        setTextColor(Color.WHITE)
        setOnClickListener { act() }
    }

    private fun showAddress() { if (!address.hasFocus()) address.setText(web?.url.orEmpty().removePrefix("https://").removePrefix("www.")) }

    private fun putKeyboardAway() {
        context.getSystemService(InputMethodManager::class.java).hideSoftInputFromWindow(windowToken, 0)
        bar.requestFocus()
    }

    private fun go(typed: String) {
        val url = toUrl(typed) ?: return
        putKeyboardAway()
        web?.requestFocus()
        web?.loadUrl(url)
    }

    /** Made when first needed and thrown away when closed, because the Echo Show has little memory. */
    private fun open(): WebView = web ?: WebView(context).also { w ->
        web = w
        w.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            useWideViewPort = true
            loadWithOverviewMode = true
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            allowFileAccess = false
            allowContentAccess = false
            setGeolocationEnabled(false)
            setSupportMultipleWindows(false)
        }
        w.webViewClient = object : WebViewClient() {
            // Links that would open other apps go nowhere.
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = request.url.scheme !in listOf("https", "http")
            override fun onPageStarted(view: WebView, url: String, icon: Bitmap?) { tell() }
            // Pages opened by touch get their numbers too, so that you can go on by voice.
            override fun doUpdateVisitedHistory(view: WebView, url: String, isReload: Boolean) {
                showAddress()
                Hub.main.removeCallbacks(number)
                Hub.main.postDelayed(number, 2500)
            }
            override fun onPageFinished(view: WebView, url: String) {
                tell()
                loaded?.let { Hub.main.removeCallbacks(it); Hub.main.postDelayed(it, 900) }
            }
            override fun onRenderProcessGone(view: WebView, detail: android.webkit.RenderProcessGoneDetail): Boolean { close(); return true }
        }
        w.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) = request.deny()
            override fun onShowCustomView(view: View, callback: CustomViewCallback) {
                video = view
                videoDone = callback
                addView(view, LayoutParams(MATCH_PARENT, MATCH_PARENT))
            }
            override fun onHideCustomView() { video?.let { removeView(it) }; video = null; videoDone = null }
        }
        addView(w, 0, LayoutParams(MATCH_PARENT, MATCH_PARENT).apply { topMargin = (BAR * resources.displayMetrics.density).toInt() })
        visibility = VISIBLE
        bar.requestFocus()
    }

    private val number = Runnable { if (web != null && loaded == null) js("$script;clawd.read()") {} }

    private fun tell() = Hub.emit("browser", JSONObject().put("open", isOpen).put("url", web?.url ?: "").put("title", web?.title ?: ""))

    fun browse(url: String, done: (JSONObject) -> Unit) {
        leaveVideo()
        val w = open()
        // It may still be up from typing on the page underneath.
        putKeyboardAway()
        tell()
        w.loadUrl(url)
        whenLoaded(10_000, done)
    }

    /** Reads the page once it has loaded, or once the time is up. */
    private fun whenLoaded(longest: Long, done: (JSONObject) -> Unit) {
        loaded?.let { Hub.main.removeCallbacks(it) }
        val read = object : Runnable {
            override fun run() {
                if (loaded === this) loaded = null
                read(done)
            }
        }
        loaded = read
        Hub.main.postDelayed(read, longest)
    }

    private fun js(code: String, done: (Any?) -> Unit) {
        val w = web ?: return done(null)
        w.evaluateJavascript(code) { done(JSONTokener(it ?: "null").nextValue().takeIf { v -> v != JSONObject.NULL }) }
    }

    fun read(done: (JSONObject) -> Unit) = js("$script;clawd.read()") { text ->
        done(JSONObject().put("url", web?.url ?: "").put("title", web?.title ?: "").put("text", text as? String ?: "The page couldn't be read."))
    }

    /** A real touch, so that pages treat it as yours. Played videos and full screen need that. */
    private fun tap(x: Float, y: Float) {
        val w = web ?: return
        val at = SystemClock.uptimeMillis()
        for ((action, time) in listOf(MotionEvent.ACTION_DOWN to at, MotionEvent.ACTION_UP to at + 60)) {
            val event = MotionEvent.obtain(at, time, action, x, y, 0)
            w.dispatchTouchEvent(event)
            event.recycle()
        }
    }

    /** Asks the page where something is, as a share of the screen, and touches it there. */
    private fun tapOn(code: String, missing: String, then: (String?) -> Unit) = js("$script;$code") { answer ->
        val w = web
        val at = (answer as? String)?.split(' ')?.mapNotNull { it.toFloatOrNull() }
        if (w == null || at?.size != 2) return@js then(missing)
        tap(at[0] * w.width, at[1] * w.height)
        then(null)
    }

    fun click(number: Int, done: (JSONObject?, String?) -> Unit) = tapOn("clawd.find($number)", "Nothing on the page has the number $number.") { problem ->
        if (problem != null) done(null, problem) else whenLoaded(3500) { done(it, null) }
    }

    fun type(number: Int, text: String, done: (JSONObject?, String?) -> Unit) = tapOn("clawd.find($number)", "Nothing on the page has the number $number.") { problem ->
        if (problem != null) return@tapOn done(null, problem)
        Hub.main.postDelayed({
            js("$script;clawd.fill($number, ${JSONObject.quote(text)})") { ok ->
                if (ok != true) return@js done(null, "Number $number isn't somewhere to type.")
                for (action in listOf(KeyEvent.ACTION_DOWN, KeyEvent.ACTION_UP)) web?.dispatchKeyEvent(KeyEvent(action, KeyEvent.KEYCODE_ENTER))
                whenLoaded(5000) { done(it, null) }
            }
        }, 300)
    }

    fun act(action: String, done: (String?) -> Unit) {
        if (!isOpen) return done("The browser isn’t open.")
        when (action) {
            "back" -> { back(); done(null) }
            "close" -> { close(); done(null) }
            "up", "down" -> js("scrollBy({top: innerHeight * ${if (action == "up") "-.8" else ".8"}, behavior: 'smooth'})") { done(null) }
            "pause" -> js("document.querySelectorAll('video, audio').forEach((m) => m.pause())") { done(null) }
            "play" -> js("$script;clawd.play()") { ok -> done(if (ok == true) null else "There’s nothing to play on this page.") }
            "fullscreen" -> if (video != null) done(null) else tapOn("clawd.fullscreen()", "There’s no video on this page.", done)
            else -> done("Unknown action.")
        }
    }

    private fun leaveVideo(): Boolean {
        val done = videoDone ?: return false
        done.onCustomViewHidden()
        video?.let { removeView(it) }
        video = null
        videoDone = null
        return true
    }

    fun back() {
        if (leaveVideo()) return
        val w = web ?: return
        if (w.canGoBack()) w.goBack() else close()
    }

    fun close() {
        leaveVideo()
        val old = web
        web = null
        // Whoever was waiting for a page gets an answer, not silence.
        loaded?.let { Hub.main.removeCallbacks(it); it.run() }
        Hub.main.removeCallbacks(number)
        putKeyboardAway()
        visibility = GONE
        old?.let { removeView(it); it.destroy() }
        tell()
    }

    companion object {
        /** How tall the address bar is. */
        private const val BAR = 46

        /** The same rule as `toUrl` in the page: an address, or something to search for. */
        fun toUrl(typed: String): String? {
            val t = typed.trim()
            return when {
                t.isEmpty() -> null
                Regex("https?://\\S+", RegexOption.IGNORE_CASE).matches(t) -> t
                Regex("[\\w-]+(\\.[\\w-]+)*\\.[a-z]{2,}(:\\d+)?([/?#]\\S*)?", RegexOption.IGNORE_CASE).matches(t) -> "https://$t"
                else -> "https://duckduckgo.com/?q=" + URLEncoder.encode(t, "UTF-8")
            }
        }
    }
}
