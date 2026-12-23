package expo.modules.birthdaySms

import android.Manifest
import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class BirthdaySmsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("BirthdaySms")

    AsyncFunction("scheduleBirthdayReminder") { id: String, customerName: String, jalaliMonth: Int, jalaliDay: Int, firstTriggerAt: Double ->
      val context = appContext.reactContext ?: throw Exception("Android context unavailable")
      val prefs = context.getSharedPreferences("nobtik_birthday_sms", Context.MODE_PRIVATE)
      val ids = prefs.getStringSet("reminder_ids", emptySet())?.toMutableSet() ?: mutableSetOf()
      ids.add(id)
      prefs.edit().putStringSet("reminder_ids", ids)
        .putString("name_$id", customerName)
        .putInt("month_$id", jalaliMonth)
        .putInt("day_$id", jalaliDay).apply()
      scheduleReminder(context, id, nextReminderAt(jalaliMonth, jalaliDay, System.currentTimeMillis()))
    }

    AsyncFunction("scheduleBirthday") { id: String, customerName: String, phone: String, message: String, jalaliMonth: Int, jalaliDay: Int, firstTriggerAt: Double ->
      val context = appContext.reactContext ?: throw Exception("Android context unavailable")
      val prefs = context.getSharedPreferences("nobtik_birthday_sms", Context.MODE_PRIVATE)
      val ids = prefs.getStringSet("sms_ids", emptySet())?.toMutableSet() ?: mutableSetOf()
      ids.add(id)
      prefs.edit().putStringSet("sms_ids", ids)
        .putString("name_$id", customerName)
        .putString("phone_$id", phone)
        .putString("message_$id", message)
        .putInt("month_$id", jalaliMonth)
        .putInt("day_$id", jalaliDay).apply()
      schedule(context, id, firstTriggerAt.toLong())
    }

    AsyncFunction("cancelBirthday") { id: String ->
      val context = appContext.reactContext ?: return@AsyncFunction
      cancel(context, id)
      cancelReminder(context, id)
      val prefs = context.getSharedPreferences("nobtik_birthday_sms", Context.MODE_PRIVATE)
      val smsIds = prefs.getStringSet("sms_ids", emptySet())?.toMutableSet() ?: mutableSetOf()
      val reminderIds = prefs.getStringSet("reminder_ids", emptySet())?.toMutableSet() ?: mutableSetOf()
      smsIds.remove(id); reminderIds.remove(id)
      prefs.edit().putStringSet("sms_ids", smsIds).putStringSet("reminder_ids", reminderIds)
        .remove("phone_$id").remove("message_$id").remove("name_$id")
        .remove("month_$id").remove("day_$id").apply()
    }

    Function("hasSmsPermission") {
      val context = appContext.reactContext ?: return@Function false
      Build.VERSION.SDK_INT < 23 || context.checkSelfPermission(Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED
    }
  }
}

internal fun schedule(context: Context, id: String, at: Long) {
  val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
  val intent = Intent(context, BirthdaySmsReceiver::class.java).putExtra("customer_id", id)
  val pending = PendingIntent.getBroadcast(context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
  else alarm.set(AlarmManager.RTC_WAKEUP, at, pending)
}

internal fun cancel(context: Context, id: String) {
  val intent = Intent(context, BirthdaySmsReceiver::class.java).putExtra("customer_id", id)
  val pending = PendingIntent.getBroadcast(context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pending)
}

internal fun scheduleReminder(context: Context, id: String, at: Long) {
  val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
  val intent = Intent(context, BirthdayReminderReceiver::class.java).putExtra("customer_id", id)
  val pending = PendingIntent.getBroadcast(context, id.hashCode() xor 0x4B17, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
  else alarm.set(AlarmManager.RTC_WAKEUP, at, pending)
}

internal fun cancelReminder(context: Context, id: String) {
  val intent = Intent(context, BirthdayReminderReceiver::class.java).putExtra("customer_id", id)
  val pending = PendingIntent.getBroadcast(context, id.hashCode() xor 0x4B17, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  (context.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(pending)
}
