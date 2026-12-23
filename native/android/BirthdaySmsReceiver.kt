package com.torangrayaneh.salonmanager

import android.Manifest
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.telephony.SmsManager

class BirthdaySmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getStringExtra("id") ?: return
    val phone = intent.getStringExtra("phone") ?: return
    val message = intent.getStringExtra("message") ?: return
    val timestamp = intent.getLongExtra("timestamp", System.currentTimeMillis())
    if (context.checkSelfPermission(Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED) {
      try {
        val manager = context.getSystemService(SmsManager::class.java) ?: SmsManager.getDefault()
        val parts = manager.divideMessage(message)
        if (parts.size > 1) manager.sendMultipartTextMessage(phone, null, parts, null, null)
        else manager.sendTextMessage(phone, null, message, null, null)
      } catch (_: Exception) { }
    }
    BirthdaySmsScheduler.cancelOne(context, context.getSharedPreferences("nobtik_birthday_sms", Context.MODE_PRIVATE), id)
  }
}
