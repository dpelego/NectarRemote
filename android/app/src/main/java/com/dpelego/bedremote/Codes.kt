package com.dpelego.bedremote

import java.util.UUID

/** Okin CST protocol: 14-byte frames, written with response, repeated every 100 ms while moving. */
object Codes {
    val SERVICE: UUID = UUID.fromString("62741523-52f9-8864-b1ab-3b3a8d65950b")
    val WRITE_CHAR: UUID = UUID.fromString("62741525-52f9-8864-b1ab-3b3a8d65950b")

    const val REPEAT_MS = 100L
    const val PRESET_MS = 500L
    const val STOP = 0

    fun frame(primary: Int, secondary: Int = 0): ByteArray {
        val b = ByteArray(14)
        b[0] = 0x0C; b[1] = 0x02
        for (i in 0 until 4) {
            b[2 + i] = (primary ushr (24 - 8 * i)).toByte()
            b[6 + i] = (secondary ushr (24 - 8 * i)).toByte()
        }
        return b
    }

    fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02X".format(it) }
    fun fromHex(s: String): ByteArray = ByteArray(s.length / 2) { s.substring(it * 2, it * 2 + 2).toInt(16).toByte() }

    /** Things a widget can show. Rockers have an up and a down code; presets have one. */
    data class Item(val id: String, val label: String, val icon: String, val code: Int = 0, val up: Int = 0, val down: Int = 0) {
        val rocker get() = up != 0
    }

    val ITEMS = listOf(
        Item("head", "Head", "", up = 0x01, down = 0x02),
        Item("foot", "Foot", "", up = 0x04, down = 0x08),
        Item("flat", "Flat", "🛏️", 0x08000000),
        Item("zero-g", "Zero-G", "🚀", 0x00001000),
        Item("tv", "TV", "📺", 0x00004000),
        Item("lounge", "Lounge", "🛋️", 0x00002000),
        Item("mem1", "Memory 1", "⭐", 0x00010000),
        Item("mem2", "Memory 2", "🌙", 0x00040000),
        Item("anti-snore", "Anti-snore", "😴", 0x00008000),
    )
    val DEFAULT_ITEMS = listOf("head", "foot", "flat", "zero-g", "tv", "lounge", "mem1", "mem2")
    fun item(id: String) = ITEMS.firstOrNull { it.id == id }
}
