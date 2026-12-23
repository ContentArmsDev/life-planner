package dev.contentarms.clawdshow

/** Which keys there are and where. Kept apart from the drawing so that it can be tested on any computer. */
object KeyLayout {
    enum class Page { LETTERS, SYMBOLS, MORE }

    const val SHIFT = "shift"
    const val DELETE = "delete"
    const val ENTER = "enter"
    const val HIDE = "hide"
    const val SPACE = " "

    /** `gives` is what gets typed, or the name of one of the keys above, or of a page. */
    class Key(val gives: String, val left: Float, val top: Float, val right: Float, val bottom: Float) {
        val isSpecial get() = gives.length > 1
        /** How far away a touch is. A touch in the gap between keys belongs to the nearest one. */
        fun distance(x: Float, y: Float): Float {
            val dx = maxOf(left - x, 0f, x - right)
            val dy = maxOf(top - y, 0f, y - bottom)
            return dx * dx + dy * dy
        }
    }

    private fun rows(page: Page, extra: String): List<List<Pair<String, Float>>> {
        fun plain(s: String) = s.map { it.toString() to 1f }
        val other = if (page == Page.LETTERS) Page.SYMBOLS else Page.LETTERS
        val last = listOf(HIDE to 1f, other.name to 1.5f, extra to 1f, SPACE to 4f, "." to 1f, ENTER to 1.5f)
        return when (page) {
            Page.LETTERS -> listOf(plain("qwertyuiop"), plain("asdfghjkl"), listOf(SHIFT to 1.5f) + plain("zxcvbnm") + (DELETE to 1.5f), last)
            Page.SYMBOLS -> listOf(plain("1234567890"), plain("@#£&_-()=%"), listOf(Page.MORE.name to 1.5f) + plain("\"':;!?+") + (DELETE to 1.5f), last)
            Page.MORE -> listOf(plain("~`|\\^{}[]*"), plain("<>€\$©°•…–"), listOf(Page.SYMBOLS.name to 1.5f) + plain("/,½×÷“”") + (DELETE to 1.5f), last)
        }
    }

    /** `extra` is the key beside the space bar: a comma, or what an address needs most. */
    fun keys(page: Page, extra: String, width: Float, height: Float, gap: Float): List<Key> {
        val rows = rows(page, extra)
        val tall = height / rows.size
        val unit = width / 10
        return rows.flatMapIndexed { n, row ->
            var x = (width - unit * row.sumOf { it.second.toDouble() }.toFloat()) / 2
            row.map { (gives, wide) ->
                Key(gives, x + gap, n * tall + gap, x + wide * unit - gap, (n + 1) * tall - gap).also { x += wide * unit }
            }
        }
    }
}
