package com.dpelego.bedremote

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import android.webkit.WebViewClient
import java.net.HttpURLConnection
import java.net.URL

object BuildConfigInfo {
    fun version(ctx: Context): String = runCatching { ctx.packageManager.getPackageInfo(ctx.packageName, 0).versionName }.getOrNull() ?: "?"
}

/**
 * The app is the web remote in a WebView, with Bluetooth handled natively (window.NativeBed).
 * Pages load live from GitHub Pages so UI changes show up without a new APK; if the network
 * is down, the copy bundled in the APK is served instead (same address, so settings carry over).
 */
class MainActivity : Activity() {
    companion object {
        const val ORIGIN = "https://dpelego.github.io"
        const val BASE = "$ORIGIN/NectarRemote/"
        private const val PERM_REQ = 1
    }

    private lateinit var web: WebView
    private lateinit var bridge: BedBridge

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        BedManager.init(this)
        web = WebView(this)
        web.setBackgroundColor(Color.parseColor("#111418"))
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.mediaPlaybackRequiresUserGesture = false
        bridge = BedBridge(web) { askPermissions() }
        web.addJavascriptInterface(bridge, "NativeBed")
        web.webViewClient = Client()
        setContentView(web)
        askPermissions()
        web.loadUrl(startUrl(intent))
    }

    private fun startUrl(i: Intent?): String {
        val run = i?.getStringExtra("run")
        return if (run != null) "$BASE?run=$run" else BASE
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        intent.getStringExtra("run")?.let { web.loadUrl(startUrl(intent)) }
    }

    @Deprecated("Activity back handling")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else @Suppress("DEPRECATION") super.onBackPressed()
    }

    override fun onDestroy() {
        bridge.dispose()
        web.destroy()
        super.onDestroy()
    }

    private fun askPermissions() {
        val need = listOf(Manifest.permission.BLUETOOTH_CONNECT, Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.POST_NOTIFICATIONS)
            .filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (need.isNotEmpty()) runOnUiThread { requestPermissions(need.toTypedArray(), PERM_REQ) }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        BedWidget.updateAll(this)   // widgets switch from "open the app" to working buttons
        web.evaluateJavascript("window.__nativeBed && window.__nativeBed.emit({type:'permission', granted:${BedManager.hasPermission()}})", null)
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
            val url = req.url.toString()
            if (url.startsWith(BASE)) return false
            runCatching { startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }   // other links open in the browser
            return true
        }

        override fun shouldInterceptRequest(view: WebView, req: WebResourceRequest): WebResourceResponse? {
            val url = req.url
            if (req.method != "GET" || !url.toString().startsWith(BASE)) return null
            var path = url.path!!.removePrefix("/NectarRemote/")
            if (path.isEmpty() || path.endsWith("/")) path += "index.html"
            return fromNetwork(url.toString()) ?: fromAssets(path)
        }

        private fun fromNetwork(url: String): WebResourceResponse? = runCatching {
            val c = URL(url).openConnection() as HttpURLConnection
            c.connectTimeout = 2500; c.readTimeout = 4000; c.useCaches = false
            c.setRequestProperty("Cache-Control", "no-cache")
            if (c.responseCode != 200) { c.disconnect(); return null }
            val type = (c.contentType ?: "application/octet-stream").substringBefore(";").trim()
            WebResourceResponse(type, "utf-8", c.inputStream)
        }.getOrNull()

        private fun fromAssets(path: String): WebResourceResponse? = runCatching {
            WebResourceResponse(mime(path), "utf-8", assets.open("www/$path"))
        }.getOrNull()

        private fun mime(p: String) = when (p.substringAfterLast('.').lowercase()) {
            "html" -> "text/html"; "js" -> "text/javascript"; "css" -> "text/css"; "json" -> "application/json"
            "svg" -> "image/svg+xml"; "png" -> "image/png"; else -> "application/octet-stream"
        }
    }
}
