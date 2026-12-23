package expo.modules.birthdaySms

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.telephony.SmsManager
import android.os.Build
import android.icu.util.PersianCalendar
import java.util.Calendar
import java.util.TimeZone

class BirthdaySmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getStringExtra("customer_id") ?: return
    val prefs = context.getSharedPreferences("nobtik_birthday_sms", Context.MODE_PRIVATE)
    val phone = prefs.getString("phone_$id", null) ?: return
    val message = prefs.getString("message_$id", null) ?: return
    if (Build.VERSION.SDK_INT >= 23 && context.checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) return
    try {
      val manager = smsManager(context)
      val parts = manager.divideMessage(message)
      if (parts.size > 1) manager.sendMultipartTextMessage(phone, null, parts, null, null)
      else manager.sendTextMessage(phone, null, message, null, null)
    } catch (_: Exception) { return }
    val next = nextPersianBirthday(prefs.getInt("month_$id", 1), prefs.getInt("day_$id", 1), System.currentTimeMillis())
    schedule(context, id, next)
    scheduleReminder(context, id, nextReminderAt(month, day, System.currentTimeMillis()))
  }
}

class BirthdayReminderReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    val id = intent.getStringExtra("customer_id") ?: return
    val prefs = context.getSharedPreferences("nobtik_birthday_sms", Context.MODE_PRIVATE)
    val name = prefs.getString("name_$id", null) ?: return
    val month = prefs.getInt("month_$id", 1)
    val day = prefs.getInt("day_$id", 1)
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    val channelId = "birthday-reminders"
    if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(channelId, "یادآور تولد مشتریان", NotificationManager.IMPORTANCE_HIGH))
    if (Build.VERSION.SDK_INT < 33 || context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED) {
      val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
      val contentIntent = launch?.let { PendingIntent.getActivity(context, id.hashCode(), it, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE) }
      val builder = notificationBuilder(context, channelId)
      builder.setSmallIcon(android.R.drawable.ic_dialog_info)
        .setContentTitle("یادآوری تولد مشتری")
        .setContentText("فردا تولد " + name + " است؛ برای تبریک آماده شوید.")
        .setAutoCancel(true)
      if (contentIntent != null) builder.setContentIntent(contentIntent)
      manager.notify(id.hashCode(), builder.build())
    }
    val next = nextPersianBirthday(month, day, System.currentTimeMillis())
    scheduleReminder(context, id, nextReminderAt(prefs.getInt("month_$id", 1), prefs.getInt("day_$id", 1), now))
  }
}

class BirthdaySmsBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
    val prefs = context.getSharedPreferences("nobtik_birthday_sms", Context.MODE_PRIVATE)
    val now = System.currentTimeMillis()
    for (id in prefs.getStringSet("sms_ids", emptySet()) ?: emptySet()) {
      val next = nextPersianBirthday(prefs.getInt("month_$id", 1), prefs.getInt("day_$id", 1), now)
      schedule(context, id, next)
    }
    for (id in prefs.getStringSet("reminder_ids", emptySet()) ?: emptySet()) {
      val next = nextPersianBirthday(prefs.getInt("month_$id", 1), prefs.getInt("day_$id", 1), now)
      scheduleReminder(context, id, next - 86400000L)
    }
  }
}

@Suppress("DEPRECATION")
private fun notificationBuilder(context: Context, channelId: String): Notification.Builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context, channelId) else Notification.Builder(context)

@Suppress("DEPRECATION")
private fun smsManager(context: Context): SmsManager =
  if (Build.VERSION.SDK_INT >= 31) context.getSystemService(SmsManager::class.java) else SmsManager.getDefault()

internal fun nextPersianBirthday(month: Int, day: Int, now: Long): Long {
  val zone = TimeZone.getDefault()
  val current = PersianCalendar(zone).apply { timeInMillis = now }
  var year = current.get(Calendar.YEAR)
  var candidate = persianDate(year, month, day, zone)
  if (candidate <= now) candidate = persianDate(++year, month, day, zone)
  return candidate
}

internal fun nextReminderAt(month: Int, day: Int, now: Long): Long {
  val nextBirthday = nextPersianBirthday(month, day, now)
  val reminder = nextBirthday - 86400000L
  return if (reminder <= now) nextPersianBirthday(month, day, nextBirthday + 1000L) - 86400000L else reminder
}

private fun persianDate(year: Int, month: Int, day: Int, zone: TimeZone): Long {
  val calendar = PersianCalendar(zone)
  calendar.clear()
  calendar.set(Calendar.YEAR, year)
  calendar.set(Calendar.MONTH, month - 1)
  calendar.set(Calendar.DAY_OF_MONTH, 1)
  calendar.set(Calendar.DAY_OF_MONTH, day.coerceAtMost(calendar.getActualMaximum(Calendar.DAY_OF_MONTH)))
  calendar.set(Calendar.HOUR_OF_DAY, 9)
  calendar.set(Calendar.MINUTE, 0)
  calendar.set(Calendar.SECOND, 0)
  calendar.set(Calendar.MILLISECOND, 0)
  return calendar.timeInMillis
}
