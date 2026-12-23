package expo.modules.birthdaySms

import android.Manifest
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
    try { val manager=smsManager(context); val parts=manager.divideMessage(message); if(parts.size>1) manager.sendMultipartTextMessage(phone,null,parts,null,null) else manager.sendTextMessage(phone,null,message,null,null) } catch (_: Exception) { return }
    schedule(context, id, nextPersianBirthday(prefs.getInt("month_$id", 1), prefs.getInt("day_$id", 1), System.currentTimeMillis()))
  }
}

class BirthdaySmsBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Intent.ACTION_BOOT_COMPLETED) return
    val prefs = context.getSharedPreferences("nobtik_birthday_sms", Context.MODE_PRIVATE)
    for (id in prefs.getStringSet("ids", emptySet()) ?: emptySet()) {
      schedule(context, id, nextPersianBirthday(prefs.getInt("month_$id", 1), prefs.getInt("day_$id", 1), System.currentTimeMillis()))
    }
  }
}

@Suppress("DEPRECATION")
private fun smsManager(context: Context): SmsManager =
  if (Build.VERSION.SDK_INT >= 31) context.getSystemService(SmsManager::class.java) else SmsManager.getDefault()

private fun nextPersianBirthday(month: Int, day: Int, now: Long): Long {
  val zone = TimeZone.getDefault()
  val current = PersianCalendar(zone).apply { timeInMillis = now }
  var year = current.get(Calendar.YEAR)
  var candidate = persianDate(year, month, day, zone)
  if (candidate <= now) candidate = persianDate(++year, month, day, zone)
  return candidate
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
