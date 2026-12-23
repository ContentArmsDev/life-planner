package dev.contentarms.clawdshow

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class KeyLayoutTest {
    private fun keys(page: KeyLayout.Page) = KeyLayout.keys(page, ",", 960f, 220f, 3f)

    @Test fun `anything in a password can be typed`() {
        val all = KeyLayout.Page.values().flatMap { keys(it) }.map { it.gives }.toSet()
        val missing = (' '..'~').map { it.lowercase() }.filter { it !in all }
        assertEquals(emptyList<String>(), missing)
    }

    @Test fun `keys fit on the screen and don't overlap`() {
        for (page in KeyLayout.Page.values()) {
            val keys = keys(page)
            assertTrue(keys.all { it.left >= 0 && it.right <= 960 && it.top >= 0 && it.bottom <= 220 && it.right - it.left > 60 })
            for (a in keys) for (b in keys) if (a !== b) assertTrue("${a.gives} ${b.gives}", a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top)
        }
    }
}
