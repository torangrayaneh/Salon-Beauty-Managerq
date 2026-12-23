package com.torangrayaneh.salonmanager

import android.Manifest
import android.content.pm.PackageManager
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod

class BirthdaySmsModule(context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
  override fun getName() = "BirthdaySms"

  @ReactMethod
  fun schedule(id: String, phone: String, message: String, timestamp: Double, promise: Promise) {
    if (reactApplicationContext.checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) {
      promise.reject("SEND_SMS_PERMISSION", "اجازه ارسال پیامک صادر نشده است.")
      return
    }
    try {
      BirthdaySmsScheduler.schedule(reactApplicationContext, id, phone, message, timestamp.toLong())
      promise.resolve(true)
    } catch (e: Exception) { promise.reject("BIRTHDAY_SMS_SCHEDULE", e) }
  }

  @ReactMethod
  fun cancel(id: String, promise: Promise) {
    try {
      BirthdaySmsScheduler.cancel(reactApplicationContext, id)
      promise.resolve(true)
    } catch (e: Exception) { promise.reject("BIRTHDAY_SMS_CANCEL", e) }
  }
}
