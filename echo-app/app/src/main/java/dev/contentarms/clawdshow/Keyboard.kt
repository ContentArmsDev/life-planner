package dev.contentarms.clawdshow

import android.annotation.SuppressLint
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.inputmethodservice.InputMethodService
import android.os.Build
import android.text.InputType
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.View
import android.view.inputmethod.EditorInfo

/** The on-screen keyboard, for every app on the Echo Show. Nothing typed on it is kept. */
class Keyboard : InputMethodService() {
    private var view: KeysView? = null

    /** Android would otherwise cover the whole screen with a text box, because the screen is short. */
    override fun onEvaluateFullscreenMode() = false

    /** Android keeps room below for its navigation bar even while that is hidden. The page needs the room more. */
    override fun onCreate() {
        super.onCreate()
        if (Build.VERSION.SDK_INT >= 30) window.window?.run { attributes = attributes.apply { isFitInsetsIgnoringVisibility = false } }
    }

    override fun onCreateInputView(): View = KeysView(this, ::press).also { view = it }

    override fun onStartInputView(info: EditorInfo, restarting: Boolean) {
        super.onStartInputView(info, restarting)
        val kind = info.inputType and InputType.TYPE_MASK_CLASS
        val variation = info.inputType and InputType.TYPE_MASK_VARIATION
        val isText = kind == InputType.TYPE_CLASS_TEXT
        val extra = when {
            isText && variation == InputType.TYPE_TEXT_VARIATION_URI -> "/"
            isText && (variation == InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS || variation == InputType.TYPE_TEXT_VARIATION_WEB_EMAIL_ADDRESS) -> "@"
            else -> ","
        }
        val action = if (info.imeOptions and EditorInfo.IME_FLAG_NO_ENTER_ACTION != 0) 0 else info.imeOptions and EditorInfo.IME_MASK_ACTION
        val enter = when (action) {
            EditorInfo.IME_ACTION_GO -> "Go"
            EditorInfo.IME_ACTION_SEARCH -> "Search"
            EditorInfo.IME_ACTION_SEND -> "Send"
            EditorInfo.IME_ACTION_NEXT -> "Next"
            EditorInfo.IME_ACTION_DONE -> "Done"
            else -> "Enter"
        }
        view?.start(if (isText || kind == 0) KeyLayout.Page.LETTERS else KeyLayout.Page.SYMBOLS, extra, enter)
        capitals()
    }

    override fun onUpdateSelection(oldStart: Int, oldEnd: Int, start: Int, end: Int, from: Int, to: Int) {
        super.onUpdateSelection(oldStart, oldEnd, start, end, from, to)
        capitals()
    }

    /** A capital at the start of a sentence, where the box being typed in wants one. */
    private fun capitals() {
        val info = currentInputEditorInfo ?: return
        view?.suggestShift(info.inputType != 0 && (currentInputConnection?.getCursorCapsMode(info.inputType) ?: 0) != 0)
    }

    private fun press(gives: String) {
        when (gives) {
            KeyLayout.DELETE -> sendDownUpKeyEvents(KeyEvent.KEYCODE_DEL)
            KeyLayout.ENTER -> if (!sendDefaultEditorAction(true)) sendKeyChar('\n')
            KeyLayout.HIDE -> requestHideSelf(0)
            else -> currentInputConnection?.commitText(gives, 1)
        }
    }
}

@SuppressLint("ViewConstructor", "ClickableViewAccessibility")
class KeysView(context: Context, private val press: (String) -> Unit) : View(context) {
    private enum class Shift { OFF, ONCE, LOCKED }

    private var page = KeyLayout.Page.LETTERS
    private var extra = ","
    private var enter = "Enter"
    private var shift = Shift.OFF
    private var shiftedAt = 0L
    private var keys = emptyList<KeyLayout.Key>()
    /** The key under each finger. */
    private val held = HashMap<Int, KeyLayout.Key>()
    private val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { textAlign = Paint.Align.CENTER }
    private val repeat = object : Runnable {
        override fun run() {
            press(KeyLayout.DELETE)
            postDelayed(this, 60)
        }
    }

    init { setBackgroundColor(BACK) }

    fun start(page: KeyLayout.Page, extra: String, enter: String) {
        this.extra = extra
        this.enter = enter
        shift = Shift.OFF
        turnTo(page)
    }

    fun suggestShift(on: Boolean) {
        if (shift == Shift.LOCKED) return
        shift = if (on) Shift.ONCE else Shift.OFF
        invalidate()
    }

    private fun turnTo(next: KeyLayout.Page) {
        page = next
        lay()
    }

    private fun lay() {
        keys = KeyLayout.keys(page, extra, width.toFloat(), height.toFloat(), 3 * resources.displayMetrics.density)
        invalidate()
    }

    /** A little under half the screen, so what you are typing into stays in sight. */
    override fun onMeasure(width: Int, height: Int) =
        setMeasuredDimension(MeasureSpec.getSize(width), (resources.displayMetrics.heightPixels * 0.46f).toInt())

    override fun onSizeChanged(w: Int, h: Int, oldW: Int, oldH: Int) = lay()

    override fun onDetachedFromWindow() {
        letGo()
        super.onDetachedFromWindow()
    }

    private fun letGo() {
        removeCallbacks(repeat)
        held.clear()
        invalidate()
    }

    override fun onTouchEvent(event: MotionEvent): Boolean {
        val finger = event.getPointerId(event.actionIndex)
        when (event.actionMasked) {
            MotionEvent.ACTION_DOWN, MotionEvent.ACTION_POINTER_DOWN -> {
                // When you type fast the next finger lands before the last one lifts. The first letter still comes first.
                held.keys.toList().forEach(::lift)
                val key = at(event, event.actionIndex) ?: return true
                held[finger] = key
                if (key.gives == KeyLayout.DELETE) {
                    press(KeyLayout.DELETE)
                    postDelayed(repeat, 400)
                }
                invalidate()
            }
            MotionEvent.ACTION_MOVE -> for (i in 0 until event.pointerCount) {
                val id = event.getPointerId(i)
                val before = held[id] ?: continue
                val now = at(event, i) ?: continue
                if (now === before || before.gives == KeyLayout.DELETE || now.gives == KeyLayout.DELETE) continue
                held[id] = now
                invalidate()
            }
            MotionEvent.ACTION_UP, MotionEvent.ACTION_POINTER_UP -> lift(finger)
            MotionEvent.ACTION_CANCEL -> letGo()
        }
        return true
    }

    private fun at(event: MotionEvent, i: Int) = keys.minByOrNull { it.distance(event.getX(i), event.getY(i)) }

    private fun lift(finger: Int) {
        val key = held.remove(finger) ?: return
        invalidate()
        when (key.gives) {
            // It has already been typed, when the finger landed.
            KeyLayout.DELETE -> removeCallbacks(repeat)
            KeyLayout.SHIFT -> {
                val now = System.currentTimeMillis()
                shift = when {
                    shift == Shift.LOCKED -> Shift.OFF
                    now - shiftedAt < 350 -> Shift.LOCKED
                    shift == Shift.ONCE -> Shift.OFF
                    else -> Shift.ONCE
                }
                shiftedAt = now
            }
            KeyLayout.ENTER, KeyLayout.HIDE -> press(key.gives)
            KeyLayout.Page.LETTERS.name, KeyLayout.Page.SYMBOLS.name, KeyLayout.Page.MORE.name -> turnTo(KeyLayout.Page.valueOf(key.gives))
            else -> {
                press(shown(key.gives))
                if (shift == Shift.ONCE) shift = Shift.OFF
            }
        }
    }

    private fun shown(letter: String) = if (shift == Shift.OFF || page != KeyLayout.Page.LETTERS) letter else letter.uppercase()

    override fun onDraw(canvas: Canvas) {
        val round = 7 * resources.displayMetrics.density
        for (key in keys) {
            val isMain = key.gives == KeyLayout.ENTER
            val isLit = key.gives == KeyLayout.SHIFT && shift != Shift.OFF
            paint.color = when {
                held.containsValue(key) -> PRESSED
                isMain -> MAIN
                isLit -> INK
                key.isSpecial -> SPECIAL
                else -> KEY
            }
            canvas.drawRoundRect(key.left, key.top, key.right, key.bottom, round, round, paint)
            paint.color = if (isMain || isLit) BACK else INK
            val label = when (key.gives) {
                KeyLayout.SPACE -> continue
                KeyLayout.SHIFT -> if (shift == Shift.LOCKED) "CAPS" else "Shift"
                KeyLayout.DELETE -> "Delete"
                KeyLayout.HIDE -> "Hide"
                KeyLayout.ENTER -> enter
                KeyLayout.Page.LETTERS.name -> "abc"
                KeyLayout.Page.SYMBOLS.name -> "123"
                KeyLayout.Page.MORE.name -> "More"
                else -> shown(key.gives)
            }
            val words = label.length > 1
            paint.typeface = if (words) Typeface.DEFAULT_BOLD else Typeface.DEFAULT
            paint.textSize = (key.bottom - key.top) * if (words) 0.32f else 0.52f
            canvas.drawText(label, (key.left + key.right) / 2, (key.top + key.bottom) / 2 - (paint.ascent() + paint.descent()) / 2, paint)
        }
    }

    private companion object {
        val BACK = Color.rgb(0x12, 0x14, 0x18)
        val KEY = Color.rgb(0x3A, 0x3E, 0x47)
        val SPECIAL = Color.rgb(0x24, 0x27, 0x2E)
        val PRESSED = Color.rgb(0x70, 0x78, 0x88)
        val MAIN = Color.rgb(0xFF, 0x7D, 0x5C)
        val INK = Color.rgb(0xF2, 0xF4, 0xF8)
    }
}
