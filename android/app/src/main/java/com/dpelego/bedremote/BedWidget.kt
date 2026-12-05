package com.dpelego.bedremote

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.widget.RemoteViews
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

/** The five entries in the launcher's widget list. Same widget underneath, different starting size and buttons. */
class BarWidget : BedWidget()      // B. preset bar, 4×1
class SquareWidget : BedWidget()   // C. favorites, 2×2
class PadWidget : BedWidget()      // D. head & foot rockers, 2×2
class SingleWidget : BedWidget()   // E. one button, 1×1

/**
 * One widget that adapts to its size: 1×1 shows your first button, a 4×1 row shows four,
 * 4×2 and up shows the bed name, Head/Foot rockers and presets. Taps go to BedService.
 */
open class BedWidget : AppWidgetProvider() {

    override fun onUpdate(ctx: Context, mgr: AppWidgetManager, ids: IntArray) { ids.forEach { render(ctx, mgr, it) } }
    override fun onAppWidgetOptionsChanged(ctx: Context, mgr: AppWidgetManager, id: Int, options: Bundle) { render(ctx, mgr, id) }
    override fun onDeleted(ctx: Context, ids: IntArray) { val p = Prefs(ctx); ids.forEach { p.deleteWidget(it) } }

    companion object {
        private val KINDS = listOf(BedWidget::class.java, BarWidget::class.java, SquareWidget::class.java, PadWidget::class.java, SingleWidget::class.java)

        fun ids(ctx: Context): IntArray {
            val m = AppWidgetManager.getInstance(ctx)
            return KINDS.flatMap { m.getAppWidgetIds(ComponentName(ctx, it)).toList() }.toIntArray()
        }

        /** Starting buttons for a new widget, by which entry it was added from. */
        fun defaultsFor(ctx: Context, id: Int): List<String> =
            when (AppWidgetManager.getInstance(ctx).getAppWidgetInfo(id)?.provider?.className?.substringAfterLast('.')) {
                "BarWidget" -> listOf("flat", "zero-g", "tv", "mem1")
                "SquareWidget" -> listOf("flat", "zero-g", "mem1", "mem2")
                "PadWidget" -> listOf("head", "foot")
                "SingleWidget" -> listOf("zero-g")
                else -> Codes.DEFAULT_ITEMS
            }
        fun updateAll(ctx: Context) { val m = AppWidgetManager.getInstance(ctx); ids(ctx).forEach { render(ctx, m, it) } }
        fun updateFor(ctx: Context, address: String) {
            val m = AppWidgetManager.getInstance(ctx); val p = Prefs(ctx)
            ids(ctx).filter { p.widget(it).bed == address }.forEach { render(ctx, m, it) }
        }

        private class Look(val bg: Int, val key: Int, val keyOn: Int, val text: Int, val textOn: Int, val head: Int)
        private val YOU = Look(R.drawable.w_bg_you, R.drawable.key_you, R.drawable.key_you_on, R.color.you_text, R.color.you_on_text, R.color.you_head)
        private val DARK = Look(R.drawable.w_bg_dark, R.drawable.key_dark, R.drawable.key_dark_on, R.color.dark_text, R.color.dark_on_text, R.color.dark_head)

        fun render(ctx: Context, mgr: AppWidgetManager, id: Int) {
            BedManager.init(ctx)
            val prefs = Prefs(ctx)
            val cfg = prefs.widget(id)
            val look = if (cfg.look == "dark") DARK else YOU
            val opts = mgr.getAppWidgetOptions(id)
            val wDp = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250).takeIf { it > 0 } ?: 250
            val hDp = opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 110).takeIf { it > 0 } ?: 110

            val root = RemoteViews(ctx.packageName, R.layout.widget_root)
            root.setInt(R.id.root, "setBackgroundResource", look.bg)
            root.removeAllViews(R.id.grid)
            root.setColorStateList(R.id.header, "setTextColor", look.head)

            val address = cfg.bed
            val ready = address != null && BedManager.hasPermission()
            val openApp = PendingIntent.getActivity(ctx, id, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)

            // ---- size → grid ----
            val showHeader = hDp >= 100
            val cols = (((wDp - 12) / 66).coerceIn(1, 4))
            val rowsFit = (((hDp - 12 - (if (showHeader) 20 else 0)) / 46).coerceIn(1, 6))
            val items = cfg.items.mapNotNull { Codes.item(it) }.ifEmpty { listOf(Codes.item("flat")!!) }
            val rows = min(rowsFit, max(1, ceil(items.size / cols.toDouble()).toInt()))
            val shown = items.take(rows * cols)
            val m = address?.let { BedService.motion[it] }
            val stopRow = m != null && rowsFit > rows
            val rowH = (hDp - 12 - (if (showHeader) 20 else 0)) / (rows + if (stopRow) 1 else 0)
            val tallRocker = rowH >= 72

            // ---- header ----
            root.setViewVisibility(R.id.header, if (showHeader) android.view.View.VISIBLE else android.view.View.GONE)
            if (showHeader) {
                val name = if (address == null) "Bed Remote" else prefs.nickname(address, BedManager.nameOf(address))
                val st = address?.let { BedService.status[it] }
                val line = when {
                    address == null -> "Bed Remote · open the app to pair a bed"
                    !BedManager.hasPermission() -> "$name · open the app to allow Bluetooth"
                    m != null -> "$name · moving"
                    st == "connecting" -> "$name · connecting…"
                    st == "ready" -> "$name · connected"
                    st != null -> "$name · couldn't connect"
                    else -> name
                }
                root.setTextViewText(R.id.header, line)
                root.setOnClickPendingIntent(R.id.header, openApp)
            }

            fun press(item: String, dir: String): PendingIntent {
                if (!ready) return openApp
                val i = Intent(ctx, BedService::class.java).setAction(BedService.ACTION_PRESS)
                    .putExtra("address", address).putExtra("item", item).putExtra("dir", dir)
                return PendingIntent.getForegroundService(ctx, "$id|$item|$dir".hashCode(), i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            }

            // ---- keys ----
            for (r in 0 until rows) {
                val row = RemoteViews(ctx.packageName, R.layout.row)
                for (c in 0 until cols) {
                    val item = shown.getOrNull(r * cols + c)
                    if (item == null) { row.addView(R.id.row, RemoteViews(ctx.packageName, R.layout.spacer)); continue }
                    if (item.rocker) {
                        val v = RemoteViews(ctx.packageName, if (tallRocker) R.layout.rocker_v else R.layout.rocker_h)
                        v.setInt(R.id.rocker, "setBackgroundResource", look.key)
                        v.setTextViewText(R.id.lbl, prefs.label(item))
                        v.setColorStateList(R.id.lbl, "setTextColor", look.head)
                        for ((viewId, dir) in listOf(R.id.up to "up", R.id.down to "down")) {
                            val on = m != null && m.item == item.id && m.dir == dir
                            v.setInt(viewId, "setBackgroundResource", if (on) look.keyOn else 0)
                            v.setColorStateList(viewId, "setTextColor", if (on) look.textOn else look.text)
                            v.setOnClickPendingIntent(viewId, press(item.id, dir))
                        }
                        row.addView(R.id.row, v)
                    } else {
                        val v = RemoteViews(ctx.packageName, R.layout.key)
                        val on = m != null && m.item == item.id
                        val label = prefs.label(item)
                        val icon = prefs.icon(item)
                        val text = when {
                            on && !stopRow -> "■\nStop"                       // no room for STOP: the lit key stops it
                            icon.isNotBlank() && rowH >= 56 -> "$icon\n$label"
                            icon.isNotBlank() && wDp / cols >= 90 -> "$icon $label"
                            else -> label
                        }
                        v.setTextViewText(R.id.key, text)
                        v.setInt(R.id.key, "setBackgroundResource", if (on) look.keyOn else look.key)
                        v.setColorStateList(R.id.key, "setTextColor", if (on) look.textOn else look.text)
                        v.setOnClickPendingIntent(R.id.key, press(item.id, ""))
                        row.addView(R.id.row, v)
                    }
                }
                root.addView(R.id.grid, row)
            }
            if (stopRow && address != null) {
                val s = RemoteViews(ctx.packageName, R.layout.stop)
                val i = Intent(ctx, BedService::class.java).setAction(BedService.ACTION_STOP).putExtra("address", address)
                s.setOnClickPendingIntent(R.id.stop, PendingIntent.getForegroundService(ctx, "$id|stop".hashCode(), i, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT))
                root.addView(R.id.grid, s)
            }
            mgr.updateAppWidget(id, root)
        }
    }
}
