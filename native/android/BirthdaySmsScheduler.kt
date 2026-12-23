package com.torangrayaneh.salonmanager

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import java.util.Calendar

object BirthdaySmsScheduler {
  private const val PREFS = "nobtik_birthday_sms"

  fun schedule(context: Context, id: String, phone: String, message: String, timestamp: Long) {
    context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
      .putString("phone_" + id, phone)
      .putString("message_" + id, message)
      .putLong("time_" + id, timestamp)
      .apply()
    setAlarm(context, id, phone, message, timestamp)
  }

  fun cancel(context: Context, id: String) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    val intent = Intent(context, BirthdaySmsReceiver::class.java).apply {
      data = Uri.parse("nobtik://birthday-sms/" + id)
    }
    val pending = PendingIntent.getBroadcast(context, id.hashCode(), intent,
      PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE)
    if (pending != null) {
      (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pending)
      pending.cancel()
    }
    prefs.edit().remove("phone_" + id).remove("message_" + id).remove("time_" + id).apply()
  }

  fun setAlarm(context: Context, id: String, phone: String, message: String, timestamp: Long) {
    val intent = Intent(context, BirthdaySmsReceiver::class.java).apply {
      data = Uri.parse("nobtik://birthday-sms/" + id)
      putExtra("id", id)
      putExtra("phone", phone)
      putExtra("message", message)
      putExtra("timestamp", timestamp)
    }
    val pending = PendingIntent.getBroadcast(context, id.hashCode(), intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, timestamp, pending)
  }

  fun rescheduleAll(context: Context) {
    val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
    for (key in prefs.all.keys.filter { it.startsWith("phone_") }) {
      val id = key.removePrefix("phone_")
      val phone = prefs.getString("phone_" + id, null) ?: continue
      val message = prefs.getString("message_" + id, null) ?: continue
      var timestamp = prefs.getLong("time_" + id, 0L)
      if (timestamp <= System.currentTimeMillis()) {
        val calendar = Calendar.getInstance().apply { timeInMillis = timestamp }
        while (calendar.timeInMillis <= System.currentTimeMillis()) calendar.add(Calendar.YEAR, 1)
        timestamp = calendar.timeInMillis
        prefs.edit().putLong("time_" + id, timestamp).apply()
      }
      setAlarm(context, id, phone, message, timestamp)
    }
  }

  fun scheduleNextYear(context: Context, id: String, phone: String, message: String, previousTime: Long) {
    val calendar = Calendar.getInstance().apply { timeInMillis = previousTime; add(Calendar.YEAR, 1) }
    while (calendar.timeInMillis <= System.currentTimeMillis()) calendar.add(Calendar.YEAR, 1)
    schedule(context, id, phone, message, calendar.timeInMillis)
  }
}
