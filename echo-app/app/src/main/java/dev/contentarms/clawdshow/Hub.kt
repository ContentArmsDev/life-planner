package dev.contentarms.clawdshow

import android.os.Handler
import android.os.Looper
import org.json.JSONObject

/** Where the services and the screen meet. Everything here is used on the main thread. */
object Hub {
    val main = Handler(Looper.getMainLooper())
    var activity: MainActivity? = null
    var ear: EarService? = null

    /** How sure it has to be that it heard "Hey Clawd". Kept here because the page can set it before the microphone is ready. */
    @Volatile var threshold = MainActivity.USUAL

    /** The alarm or timer that is ringing now. */
    var ringing: String? = null

    /** Tells the page that something happened. */
    fun emit(event: String, value: Any?) = main.post {
        activity?.toPage(JSONObject().put("event", event).put("value", value ?: JSONObject.NULL))
    }
}
