package dev.contentarms.clawdshow

import android.annotation.SuppressLint
import android.bluetooth.BluetoothA2dp
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothClass
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothProfile
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject

/** Finds, pairs and connects Bluetooth speakers and headphones. */
@SuppressLint("MissingPermission")
class Speakers(private val context: Context) {
    private val adapter: BluetoothAdapter? = BluetoothAdapter.getDefaultAdapter()
    private val nearby = LinkedHashMap<String, BluetoothDevice>()
    private var a2dp: BluetoothA2dp? = null
    private var wanted: Wanted? = null

    private class Wanted(val address: String, val done: (String?) -> Unit)

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val device = intent.getParcelableExtra<BluetoothDevice>(BluetoothDevice.EXTRA_DEVICE)
            when (intent.action) {
                BluetoothAdapter.ACTION_STATE_CHANGED -> if (adapter?.state == BluetoothAdapter.STATE_ON) scan()
                BluetoothDevice.ACTION_FOUND, BluetoothDevice.ACTION_NAME_CHANGED -> if (device != null) nearby[device.address] = device
                BluetoothDevice.ACTION_BOND_STATE_CHANGED -> if (device?.address == wanted?.address && device != null) when (device.bondState) {
                    BluetoothDevice.BOND_BONDED -> connectNow(device)
                    BluetoothDevice.BOND_NONE -> finish("It didn’t pair. Check it’s in pairing mode, then try again.")
                }
                BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED ->
                    if (device?.address == wanted?.address && intent.getIntExtra(BluetoothProfile.EXTRA_STATE, 0) == BluetoothProfile.STATE_CONNECTED) finish(null)
            }
            tell()
        }
    }
    private val tooLong = Runnable { finish("It’s paired but didn’t connect. Check it’s switched on, or use Android’s Bluetooth settings.") }

    init {
        context.registerReceiver(receiver, IntentFilter().apply {
            addAction(BluetoothAdapter.ACTION_STATE_CHANGED)
            addAction(BluetoothDevice.ACTION_FOUND)
            addAction(BluetoothDevice.ACTION_NAME_CHANGED)
            addAction(BluetoothDevice.ACTION_BOND_STATE_CHANGED)
            addAction(BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED)
        })
        adapter?.getProfileProxy(context, object : BluetoothProfile.ServiceListener {
            override fun onServiceConnected(profile: Int, proxy: BluetoothProfile) { a2dp = proxy as BluetoothA2dp; tell() }
            override fun onServiceDisconnected(profile: Int) { a2dp = null }
        }, BluetoothProfile.A2DP)
    }

    fun close() {
        context.unregisterReceiver(receiver)
        adapter?.cancelDiscovery()
        a2dp?.let { adapter?.closeProfileProxy(BluetoothProfile.A2DP, it) }
    }

    fun scan() {
        val bluetooth = adapter ?: error("This device has no Bluetooth.")
        // Scanning starts by itself once it is on.
        if (!bluetooth.isEnabled) { bluetooth.enable(); return }
        nearby.clear()
        if (bluetooth.isDiscovering) bluetooth.cancelDiscovery()
        bluetooth.startDiscovery()
        tell()
    }

    /** `done` gets a problem to show, or null if it worked. */
    fun connect(address: String, done: (String?) -> Unit) {
        val bluetooth = adapter ?: return done("This device has no Bluetooth.")
        finish("Another device was chosen.")
        // Looking for devices gets in the way of connecting to one.
        bluetooth.cancelDiscovery()
        wanted = Wanted(address, done)
        Hub.main.postDelayed(tooLong, 25_000)
        val device = bluetooth.getRemoteDevice(address)
        if (device.bondState == BluetoothDevice.BOND_BONDED) connectNow(device)
        else if (!device.createBond()) finish("It didn’t pair. Check it’s in pairing mode, then try again.")
    }

    fun forget(address: String) {
        val device = adapter?.getRemoteDevice(address) ?: return
        try {
            BluetoothDevice::class.java.getMethod("removeBond").invoke(device)
        } catch (e: ReflectiveOperationException) {
            error("That has to be done in Android’s Bluetooth settings.")
        }
    }

    private fun connectNow(device: BluetoothDevice) {
        // Android connects a speaker by itself after pairing. This hurries it along, and brings back one that was paired before.
        try {
            BluetoothA2dp::class.java.getMethod("connect", BluetoothDevice::class.java).invoke(a2dp, device)
        } catch (e: Exception) {
            Log.w(EarService.TAG, "Android wouldn't let the app connect it directly", e)
        }
    }

    private fun finish(problem: String?) {
        Hub.main.removeCallbacks(tooLong)
        val done = wanted?.done
        wanted = null
        done?.invoke(problem)
    }

    private fun makesSound(d: BluetoothDevice) = d.bluetoothClass?.let {
        it.majorDeviceClass == BluetoothClass.Device.Major.AUDIO_VIDEO || it.hasService(BluetoothClass.Service.RENDER)
    } ?: false

    private fun tell() {
        val connected = try { a2dp?.connectedDevices.orEmpty().map { it.address }.toSet() } catch (e: SecurityException) { emptySet() }
        val paired = adapter?.bondedDevices.orEmpty()
        val all = (paired + nearby.values).distinctBy { it.address }.filter { it.name != null && (it.address in connected || makesSound(it)) }
        val list = JSONArray()
        all.sortedBy { if (it.address in connected) 0 else if (it in paired) 1 else 2 }.forEach {
            list.put(JSONObject().put("address", it.address).put("name", it.name).put("paired", it in paired).put("connected", it.address in connected))
        }
        Hub.emit("bluetooth", list)
    }
}
