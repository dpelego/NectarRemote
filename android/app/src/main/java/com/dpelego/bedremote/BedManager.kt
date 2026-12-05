package com.dpelego.bedremote

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothGatt
import android.bluetooth.BluetoothGattCallback
import android.bluetooth.BluetoothGattCharacteristic
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothProfile
import android.bluetooth.le.ScanCallback
import android.bluetooth.le.ScanResult
import android.bluetooth.le.ScanSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.util.Log

/**
 * One Bluetooth connection per bed, shared by the app (WebView bridge) and the widget service.
 * All GATT work happens on one background thread; callbacks are delivered on that thread too.
 */
@SuppressLint("MissingPermission")   // every entry point checks hasPermission() first
object BedManager {
    private const val TAG = "BedManager"
    lateinit var ctx: Context
        private set
    private val thread = HandlerThread("ble").apply { start() }
    val handler = Handler(thread.looper)
    private val conns = mutableMapOf<String, Conn>()
    private val listeners = mutableSetOf<(String, String) -> Unit>()   // (event, address)

    fun init(context: Context) { if (!::ctx.isInitialized) ctx = context.applicationContext }

    private val adapter: BluetoothAdapter? get() = (ctx.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager).adapter

    fun hasPermission(): Boolean =
        ctx.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) == PackageManager.PERMISSION_GRANTED &&
            ctx.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN) == PackageManager.PERMISSION_GRANTED

    fun addListener(l: (String, String) -> Unit) { synchronized(listeners) { listeners += l } }
    fun removeListener(l: (String, String) -> Unit) { synchronized(listeners) { listeners -= l } }
    private fun emit(event: String, address: String) { synchronized(listeners) { listeners.toList() }.forEach { it(event, address) } }

    /** Beds this phone is paired (bonded) with. */
    fun bondedBeds(): List<BluetoothDevice> {
        if (!hasPermission()) return emptyList()
        return adapter?.bondedDevices.orEmpty().filter { (it.name ?: "").startsWith("OKIN", ignoreCase = true) }.sortedBy { it.name }
    }
    fun nameOf(address: String): String =
        if (!hasPermission()) address else runCatching { adapter?.getRemoteDevice(address)?.name }.getOrNull() ?: address

    fun conn(address: String): Conn = synchronized(conns) { conns.getOrPut(address) { Conn(address) } }
    fun isReady(address: String) = synchronized(conns) { conns[address]?.ready == true }

    // ---------- scanning + pairing (replaces nRF Connect) ----------
    private var scanCb: ScanCallback? = null

    fun scan(seconds: Int, onFound: (address: String, name: String, bonded: Boolean) -> Unit, onDone: (String?) -> Unit) {
        val scanner = adapter?.bluetoothLeScanner ?: return onDone("Bluetooth is off")
        if (!hasPermission()) return onDone("permission")
        stopScan()
        val seen = mutableSetOf<String>()
        val cb = object : ScanCallback() {
            override fun onScanResult(callbackType: Int, result: ScanResult) {
                val name = result.scanRecord?.deviceName ?: result.device.name ?: return
                if (!name.startsWith("OKIN", ignoreCase = true) || !seen.add(result.device.address)) return
                onFound(result.device.address, name, result.device.bondState == BluetoothDevice.BOND_BONDED)
            }
            override fun onScanFailed(errorCode: Int) { onDone("Scan failed ($errorCode)") }
        }
        scanCb = cb
        scanner.startScan(null, ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(), cb)
        handler.postDelayed({ if (scanCb === cb) { stopScan(); onDone(null) } }, seconds * 1000L)
    }

    fun stopScan() {
        val cb = scanCb ?: return
        scanCb = null
        runCatching { adapter?.bluetoothLeScanner?.stopScan(cb) }
    }

    fun bond(address: String, done: (String?) -> Unit) {
        if (!hasPermission()) return done("permission")
        val dev = adapter?.getRemoteDevice(address) ?: return done("Bluetooth is off")
        if (dev.bondState == BluetoothDevice.BOND_BONDED) return done(null)
        stopScan()
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(c: Context, i: Intent) {
                @Suppress("DEPRECATION") val d = i.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE) ?: return
                if (d.address != address) return
                when (i.getIntExtra(BluetoothDevice.EXTRA_BOND_STATE, -1)) {
                    BluetoothDevice.BOND_BONDED -> { ctx.unregisterReceiver(this); done(null) }
                    BluetoothDevice.BOND_NONE -> { ctx.unregisterReceiver(this); done("The bed refused to pair. Power-cycle it and try again within a minute.") }
                }
            }
        }
        ctx.registerReceiver(receiver, IntentFilter(BluetoothDevice.ACTION_BOND_STATE_CHANGED), Context.RECEIVER_EXPORTED)
        if (!dev.createBond()) { runCatching { ctx.unregisterReceiver(receiver) }; done("Couldn't start pairing") }
    }

    // ---------- one connection ----------
    class Conn(val address: String) {
        private var gatt: BluetoothGatt? = null
        private var char: BluetoothGattCharacteristic? = null
        @Volatile var ready = false
            private set
        private var connecting = false
        private val waiters = mutableListOf<(String?) -> Unit>()
        private val queue = ArrayDeque<Pair<ByteArray, (String?) -> Unit>>()
        private var writing = false
        val users = mutableSetOf<String>()      // "app", "service": disconnect only when nobody needs it

        fun connect(user: String, done: (String?) -> Unit) = handler.post {
            users += user
            if (ready) return@post done(null)
            waiters += done
            if (connecting) return@post
            if (!hasPermission()) return@post finishConnect("permission")
            val dev = adapter?.getRemoteDevice(address) ?: return@post finishConnect("Bluetooth is off")
            connecting = true
            Log.i(TAG, "connecting $address")
            gatt = dev.connectGatt(ctx, false, callback, BluetoothDevice.TRANSPORT_LE)
            handler.postDelayed(timeout, 12_000)
        }

        private val timeout = Runnable { if (connecting) { closeGatt(); finishConnect("Timed out. Is the bed powered and in range?") } }

        private fun finishConnect(err: String?) {
            connecting = false
            handler.removeCallbacks(timeout)
            val ws = waiters.toList(); waiters.clear()
            ws.forEach { it(err) }
        }

        fun write(bytes: ByteArray, done: (String?) -> Unit) = handler.post {
            if (!ready) return@post done("Not connected")
            if (queue.size > 4) queue.removeFirst().second("dropped")   // don't let a slow link build a backlog
            queue.addLast(bytes to done)
            pump()
        }

        private fun pump() {
            if (writing || queue.isEmpty()) return
            val g = gatt; val c = char
            if (g == null || c == null) { while (queue.isNotEmpty()) queue.removeFirst().second("Not connected"); return }
            writing = true
            val (bytes, _) = queue.first()
            val ok = if (Build.VERSION.SDK_INT >= 33) {
                g.writeCharacteristic(c, bytes, BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT) == BluetoothGatt.GATT_SUCCESS
            } else {
                @Suppress("DEPRECATION")
                run { c.writeType = BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT; c.value = bytes; g.writeCharacteristic(c) }
            }
            if (!ok) { writing = false; queue.removeFirst().second("Write failed"); handler.postDelayed({ pump() }, 30) }
        }

        fun release(user: String) = handler.post {
            users -= user
            if (users.isEmpty()) disconnectNow()
        }

        fun disconnectNow() {
            if (gatt == null) return
            runCatching { gatt?.disconnect() }
            handler.postDelayed({ closeGatt(); markDown() }, 300)
        }

        private fun closeGatt() { runCatching { gatt?.close() }; gatt = null; char = null }
        private fun markDown() {
            val was = ready
            ready = false; writing = false
            while (queue.isNotEmpty()) queue.removeFirst().second("Disconnected")
            if (was) emit("disconnected", address)
        }

        private val callback = object : BluetoothGattCallback() {
            override fun onConnectionStateChange(g: BluetoothGatt, status: Int, newState: Int) { handler.post {
                Log.i(TAG, "state $address status=$status new=$newState")
                if (newState == BluetoothProfile.STATE_CONNECTED && status == BluetoothGatt.GATT_SUCCESS) {
                    g.discoverServices()
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    closeGatt()
                    if (connecting) finishConnect(if (status == 0) "Disconnected" else "Connection failed (status $status). Is this phone paired with the bed?")
                    markDown()
                }
            } }

            override fun onServicesDiscovered(g: BluetoothGatt, status: Int) { handler.post {
                val c = g.getService(Codes.SERVICE)?.getCharacteristic(Codes.WRITE_CHAR)
                if (c == null) { g.disconnect(); closeGatt(); finishConnect("This doesn't look like an Okin bed"); return@post }
                char = c; ready = true
                finishConnect(null)
                emit("connected", address)
            } }

            override fun onCharacteristicWrite(g: BluetoothGatt, c: BluetoothGattCharacteristic, status: Int) { handler.post {
                writing = false
                queue.removeFirstOrNull()?.second?.invoke(if (status == BluetoothGatt.GATT_SUCCESS) null else "Write failed ($status)")
                pump()
            } }
        }
    }
}
