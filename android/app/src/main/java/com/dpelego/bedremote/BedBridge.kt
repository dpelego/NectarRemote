package com.dpelego.bedremote

import android.view.HapticFeedbackConstants
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONArray
import org.json.JSONObject

/**
 * window.NativeBed in the web app. Calls with a request id answer later through
 * window.__nativeBed.emit({ type: 'result', id, ok, value | error }).
 */
class BedBridge(private val web: WebView, private val onNeedPermission: () -> Unit) {
    private val prefs = Prefs(web.context)
    private val listener: (String, String) -> Unit = { event, address -> emit(JSONObject().put("type", event).put("address", address)) }

    init { BedManager.addListener(listener) }
    fun dispose() { BedManager.removeListener(listener) }

    private fun emit(o: JSONObject) {
        val js = "window.__nativeBed && window.__nativeBed.emit(${o})"
        web.post { web.evaluateJavascript(js, null) }
    }
    private fun result(id: String, err: String?, value: Any? = null) {
        val o = JSONObject().put("type", "result").put("id", id).put("ok", err == null)
        if (err != null) o.put("error", err) else if (value != null) o.put("value", value)
        emit(o)
    }

    @JavascriptInterface fun version(): String = BuildConfigInfo.version(web.context)

    @JavascriptInterface fun hasPermission(): Boolean = BedManager.hasPermission()
    @JavascriptInterface fun requestPermission() = onNeedPermission()

    @JavascriptInterface fun bonded(): String {
        val arr = JSONArray()
        BedManager.bondedBeds().forEach { arr.put(JSONObject().put("address", it.address).put("name", it.name ?: it.address)) }
        return arr.toString()
    }

    @JavascriptInterface fun isConnected(address: String): Boolean = BedManager.isReady(address)

    @JavascriptInterface fun connect(id: String, address: String) {
        if (!BedManager.hasPermission()) { onNeedPermission(); return result(id, "Allow Bluetooth for Bed Remote, then try again.") }
        prefs.lastBed = address
        BedManager.conn(address).connect("app") { err -> result(id, err) }
    }

    @JavascriptInterface fun write(id: String, address: String, hex: String) {
        BedManager.conn(address).write(Codes.fromHex(hex)) { err -> result(id, if (err == "dropped") null else err) }
    }

    @JavascriptInterface fun disconnect(address: String) { BedManager.conn(address).release("app") }

    @JavascriptInterface fun scan(id: String, seconds: Int) {
        if (!BedManager.hasPermission()) { onNeedPermission(); return result(id, "Allow Bluetooth for Bed Remote, then try again.") }
        BedManager.scan(seconds,
            onFound = { address, name, bonded -> emit(JSONObject().put("type", "found").put("address", address).put("name", name).put("bonded", bonded)) },
            onDone = { err -> result(id, err) })
    }
    @JavascriptInterface fun stopScan() = BedManager.stopScan()

    @JavascriptInterface fun bond(id: String, address: String) { BedManager.bond(address) { err -> result(id, err) } }

    /** Touch feedback that works in silent mode, unlike navigator.vibrate. */
    @JavascriptInterface fun haptic(ms: Int) {
        web.post {
            web.performHapticFeedback(if (ms >= 30) HapticFeedbackConstants.LONG_PRESS else HapticFeedbackConstants.VIRTUAL_KEY)
        }
    }

    /** Labels, icons, bed nicknames and timings, so the widget matches the app. */
    @JavascriptInterface fun syncConfig(json: String) {
        prefs.saveAppConfig(json)
        BedWidget.updateAll(web.context)
    }
}
