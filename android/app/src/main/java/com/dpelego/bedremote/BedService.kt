package com.dpelego.bedremote

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.IBinder
import android.os.VibrationEffect
import android.os.VibratorManager
import android.util.Log

/**
 * Runs widget taps: connects to the bed, streams the command, and keeps the link up for a
 * minute so the next tap is instant. Android requires a notification while it runs.
 */
class BedService : Service() {
    companion object {
        const val ACTION_PRESS = "press"     // extras: address, item, dir ("up" | "down" | "")
        const val ACTION_STOP = "stop"       // extras: address
        private const val CHANNEL = "bed"
        private const val NOTE_ID = 7
        private const val IDLE_MS = 60_000L

        /** Motion per bed, read by the widget to light the running button. */
        val motion = java.util.concurrent.ConcurrentHashMap<String, Motion>()
        val status = java.util.concurrent.ConcurrentHashMap<String, String>()     // address → "connecting" | "ready" | error text
    }

    data class Motion(val item: String, val dir: String, val preset: Boolean, val code: Int)

    private val h get() = BedManager.handler
    private lateinit var prefs: Prefs
    private val tokens = mutableMapOf<String, Int>()   // cancels a running stream per bed
    private val users = mutableSetOf<String>()          // beds this service holds open

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        BedManager.init(this)
        prefs = Prefs(this)
        BedManager.addListener(listener)
    }

    private val listener: (String, String) -> Unit = { event, address ->
        if (event == "disconnected") h.post {
            tokens[address] = (tokens[address] ?: 0) + 1
            motion.remove(address); status.remove(address); users.remove(address)
            BedWidget.updateFor(this, address)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(NOTE_ID, note("Bed Remote is connected"), ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE)
        val i = intent
        val address = i?.getStringExtra("address")
        if (i == null || address == null) { scheduleIdle(); return START_NOT_STICKY }
        when (i.action) {
            ACTION_PRESS -> press(address, i.getStringExtra("item") ?: return START_NOT_STICKY, i.getStringExtra("dir") ?: "")
            ACTION_STOP -> h.post { stop(address) }
        }
        return START_NOT_STICKY
    }

    override fun onDestroy() {
        BedManager.removeListener(listener)
        h.removeCallbacks(idle)
        users.toList().forEach { BedManager.conn(it).release("service") }
        users.clear()
        super.onDestroy()
    }

    // ---------- commands ----------
    private fun press(address: String, itemId: String, dir: String) {
        val item = Codes.item(itemId) ?: return
        buzz()
        h.post {
            val running = motion[address]
            if (running != null && running.item == itemId && running.dir == dir) { stop(address); return@post }   // tap again = stop
            withConnection(address) {
                if (item.rocker) move(address, item, dir) else preset(address, item)
            }
        }
    }

    private fun withConnection(address: String, then: () -> Unit) {
        if (BedManager.isReady(address)) { users += address; status[address] = "ready"; then(); return }
        status[address] = "connecting"; BedWidget.updateFor(this, address)
        BedManager.conn(address).connect("service") { err ->
            if (err != null) {
                status[address] = err
                Log.w("BedService", "connect failed: $err")
                BedWidget.updateFor(this, address)
                scheduleIdle()
            } else {
                users += address; status[address] = "ready"
                h.post(then)
            }
        }
    }

    private fun nextToken(address: String): Int { val t = (tokens[address] ?: 0) + 1; tokens[address] = t; return t }

    /** Stream a frame every 100 ms until the token changes or `ms` runs out, then call `after`. */
    private fun stream(address: String, code: Int, ms: Long, token: Int, after: () -> Unit) {
        val conn = BedManager.conn(address)
        val frame = Codes.frame(code)
        val end = System.currentTimeMillis() + ms
        val tick = object : Runnable {
            override fun run() {
                if (tokens[address] != token) return
                if (System.currentTimeMillis() >= end) { after(); return }
                conn.write(frame) {}
                h.postDelayed(this, Codes.REPEAT_MS)
            }
        }
        tick.run()
    }

    private fun sendStop(address: String) {
        val conn = BedManager.conn(address)
        val stop = Codes.frame(Codes.STOP)
        h.postDelayed({ conn.write(stop) {} }, Codes.REPEAT_MS)
        h.postDelayed({ conn.write(stop) {} }, Codes.REPEAT_MS * 2)
    }

    private fun move(address: String, item: Codes.Item, dir: String) {
        val code = if (dir == "down") item.down else item.up
        val t = nextToken(address)
        motion[address] = Motion(item.id, dir, false, code)
        BedWidget.updateFor(this, address)
        h.removeCallbacks(idle)
        // runs until tapped again / STOP, or the safety cut-off from the app's settings
        stream(address, code, prefs.maxMoveMs, t) { finish(address, t) }
    }

    private fun preset(address: String, item: Codes.Item) {
        val t = nextToken(address)
        motion[address] = Motion(item.id, "", true, item.code)
        BedWidget.updateFor(this, address)
        h.removeCallbacks(idle)
        stream(address, item.code, Codes.PRESET_MS, t) {
            sendStop(address)
            // the base drives there on its own; keep the button lit for the preset run time
            h.postDelayed({ if (tokens[address] == t) finish(address, t, sendStop = false) }, prefs.presetMs)
            scheduleIdle(prefs.presetMs + IDLE_MS)
        }
    }

    private fun finish(address: String, token: Int, sendStop: Boolean = true) {
        if (tokens[address] != token) return
        nextToken(address)
        if (sendStop) sendStop(address)
        motion.remove(address)
        BedWidget.updateFor(this, address)
        scheduleIdle()
    }

    private fun stop(address: String) {
        val m = motion[address] ?: return
        val t = nextToken(address)
        motion.remove(address)
        BedWidget.updateFor(this, address)
        if (m.preset) {
            // the base ignores plain stop frames during a preset; sending the preset again stops it
            stream(address, m.code, Codes.PRESET_MS, t) { sendStop(address) }
        } else sendStop(address)
        scheduleIdle()
    }

    // ---------- lifetime ----------
    private val idle = Runnable {
        if (motion.isNotEmpty()) return@Runnable
        users.toList().forEach { BedManager.conn(it).release("service"); status.remove(it); BedWidget.updateFor(this, it) }
        users.clear()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }
    private fun scheduleIdle(ms: Long = IDLE_MS) { h.removeCallbacks(idle); h.postDelayed(idle, ms) }

    private fun buzz() {
        if (!prefs.vibrate) return
        runCatching {
            (getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager).defaultVibrator
                .vibrate(VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK))
        }
    }

    private fun note(text: String): Notification {
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null)
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "Bed connection", NotificationManager.IMPORTANCE_LOW).apply {
                description = "Shown while a widget is controlling the bed"
            })
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat)
            .setContentTitle("Bed Remote")
            .setContentText(text)
            .setContentIntent(open)
            .setOngoing(true)
            .build()
    }
}
