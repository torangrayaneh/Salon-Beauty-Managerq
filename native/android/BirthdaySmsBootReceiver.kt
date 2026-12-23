package com.torangrayaneh.salonmanager

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BirthdaySmsBootReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action == Intent.ACTION_BOOT_COMPLETED) BirthdaySmsScheduler.rescheduleAll(context)
  }
}
