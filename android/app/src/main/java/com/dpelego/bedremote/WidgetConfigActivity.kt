package com.dpelego.bedremote

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Intent
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.CheckBox
import android.widget.LinearLayout
import android.widget.RadioButton
import android.widget.RadioGroup
import android.widget.ScrollView
import android.widget.TextView

/** Shown when a widget is added (and from the widget's "reconfigure" option): pick the bed, look and buttons. */
class WidgetConfigActivity : Activity() {
    private var widgetId = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        BedManager.init(this)
        widgetId = intent?.extras?.getInt(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID) ?: AppWidgetManager.INVALID_APPWIDGET_ID
        setResult(RESULT_CANCELED, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) { finish(); return }
        build()
    }

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()
    private fun heading(text: String) = TextView(this).apply {
        this.text = text; textSize = 15f; setTypeface(typeface, Typeface.BOLD); setPadding(0, dp(18), 0, dp(6))
    }
    private fun hint(text: String) = TextView(this).apply { this.text = text; textSize = 13f; alpha = .75f; setPadding(0, 0, 0, dp(6)) }

    private fun build() {
        val prefs = Prefs(this)
        val cfg = prefs.widget(widgetId)
        val col = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(dp(20), dp(20), dp(20), dp(28)) }
        col.addView(TextView(this).apply { text = "Bed widget"; textSize = 22f; setTypeface(typeface, Typeface.BOLD) })
        col.addView(hint("Resize the widget on your home screen: small sizes show your first buttons, bigger sizes show more."))

        // ---- bed ----
        col.addView(heading("Bed"))
        val beds = BedManager.bondedBeds()
        val bedGroup = RadioGroup(this)
        if (!BedManager.hasPermission() || beds.isEmpty()) {
            col.addView(hint(if (!BedManager.hasPermission()) "Open Bed Remote first and allow Bluetooth." else "No paired beds yet. Open Bed Remote → Settings → Beds & connection → Add a bed."))
            col.addView(Button(this).apply { text = "Open Bed Remote"; setOnClickListener { startActivity(Intent(this@WidgetConfigActivity, MainActivity::class.java)) } })
        }
        beds.forEachIndexed { i, d ->
            bedGroup.addView(RadioButton(this).apply {
                id = View.generateViewId(); tag = d.address
                text = prefs.nickname(d.address, d.name ?: d.address).let { n -> if (n == d.name) n else "$n  (${d.name})" }
                isChecked = d.address == cfg.bed || (cfg.bed == null && i == 0)
            })
        }
        col.addView(bedGroup)

        // ---- look ----
        col.addView(heading("Look"))
        val lookGroup = RadioGroup(this)
        listOf("you" to "Material You (colors from your wallpaper)", "dark" to "Dark glass").forEach { (k, label) ->
            lookGroup.addView(RadioButton(this).apply { id = View.generateViewId(); tag = k; text = label; isChecked = cfg.look == k })
        }
        col.addView(lookGroup)

        // ---- buttons: tick and order ----
        col.addView(heading("Buttons"))
        col.addView(hint("Tick the ones to show. Arrows set the order; the first ones are kept when the widget is small."))
        val order = (cfg.items + Codes.ITEMS.map { it.id }.filter { it !in cfg.items }).toMutableList()
        val checked = cfg.items.toMutableSet()
        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        fun renderList() {
            list.removeAllViews()
            order.forEachIndexed { i, id ->
                val item = Codes.item(id) ?: return@forEachIndexed
                val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER_VERTICAL }
                row.addView(CheckBox(this).apply {
                    text = listOf(prefs.icon(item), prefs.label(item) + if (item.rocker) " (up / down)" else "").filter { it.isNotBlank() }.joinToString("  ")
                    isChecked = id in checked
                    setOnCheckedChangeListener { _, on -> if (on) checked += id else checked -= id }
                }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
                for ((sym, delta) in listOf("▲" to -1, "▼" to 1)) {
                    row.addView(Button(this, null, android.R.attr.borderlessButtonStyle).apply {
                        text = sym; minWidth = dp(44); minimumWidth = dp(44)
                        isEnabled = (i + delta) in order.indices
                        setOnClickListener { val j = i + delta; order[i] = order[j].also { order[j] = order[i] }; renderList() }
                    })
                }
                list.addView(row)
            }
        }
        renderList()
        col.addView(list)

        col.addView(Button(this).apply {
            text = "Add widget"
            setOnClickListener {
                val bed = bedGroup.findViewById<RadioButton>(bedGroup.checkedRadioButtonId)?.tag as String?
                val look = lookGroup.findViewById<RadioButton>(lookGroup.checkedRadioButtonId)?.tag as String? ?: "you"
                val items = order.filter { it in checked }.ifEmpty { listOf("flat") }
                prefs.saveWidget(widgetId, Prefs.WidgetCfg(bed, look, items))
                BedWidget.render(this@WidgetConfigActivity, AppWidgetManager.getInstance(this@WidgetConfigActivity), widgetId)
                setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId))
                finish()
            }
        })
        setContentView(ScrollView(this).apply { addView(col) })
    }
}
