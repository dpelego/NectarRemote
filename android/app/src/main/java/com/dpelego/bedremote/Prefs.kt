package com.dpelego.bedremote

import android.content.Context
import org.json.JSONObject

/** Small key-value store shared by the app bridge, the widget and its service. */
class Prefs(private val ctx: Context) {
    private val sp = ctx.applicationContext.getSharedPreferences("bed", Context.MODE_PRIVATE)

    // ---- settings pushed from the web app (labels, icons, bed nicknames, timings) ----
    fun saveAppConfig(json: String) = sp.edit().putString("appConfig", json).apply()
    private val app: JSONObject get() = runCatching { JSONObject(sp.getString("appConfig", "{}")!!) }.getOrDefault(JSONObject())

    fun label(item: Codes.Item): String {
        val labels = app.optJSONObject("labels")
        val key = when (item.id) { "head" -> "head-up"; "foot" -> "foot-up"; else -> item.id }
        if (item.rocker) return item.label
        return labels?.optString(key)?.takeIf { it.isNotBlank() } ?: item.label
    }
    fun icon(item: Codes.Item): String {
        if (item.rocker) return ""
        val icons = app.optJSONObject("icons")
        return if (icons != null && icons.has(item.id)) icons.optString(item.id) else item.icon
    }
    fun nickname(address: String, fallback: String): String {
        val beds = app.optJSONArray("beds") ?: return fallback
        for (i in 0 until beds.length()) {
            val b = beds.optJSONObject(i) ?: continue
            if (b.optString("id") == address) return b.optString("nick").ifBlank { b.optString("name").ifBlank { fallback } }
        }
        return fallback
    }
    val presetMs: Long get() = app.optLong("presetSec", 30) * 1000
    val maxMoveMs: Long get() = app.optLong("maxHoldSec", 20) * 1000
    val vibrate: Boolean get() = app.optBoolean("vibrate", true)
    var lastBed: String?
        get() = sp.getString("lastBed", null)
        set(v) = sp.edit().putString("lastBed", v).apply()

    // ---- per-widget setup ----
    data class WidgetCfg(val bed: String?, val look: String, val items: List<String>)

    fun widget(id: Int) = WidgetCfg(
        sp.getString("w$id.bed", null) ?: lastBed,
        sp.getString("w$id.look", "you")!!,
        sp.getString("w$id.items", null)?.split(",")?.filter { Codes.item(it) != null } ?: BedWidget.defaultsFor(ctx, id),
    )
    fun saveWidget(id: Int, cfg: WidgetCfg) = sp.edit()
        .putString("w$id.bed", cfg.bed).putString("w$id.look", cfg.look).putString("w$id.items", cfg.items.joinToString(",")).apply()
    fun deleteWidget(id: Int) = sp.edit().remove("w$id.bed").remove("w$id.look").remove("w$id.items").apply()
}
