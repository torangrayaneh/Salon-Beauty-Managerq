const { withAndroidManifest } = require("@expo/config-plugins");

module.exports = function withBirthdaySms(config) {
  return withAndroidManifest(config, config => {
    const manifest = config.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    const permissions = [
      "android.permission.SEND_SMS",
      "android.permission.READ_CONTACTS",
      "android.permission.RECEIVE_BOOT_COMPLETED"
    ];
    for (const name of permissions) {
      if (!manifest["uses-permission"].some(item => item.$["android:name"] === name)) {
        manifest["uses-permission"].push({ $: { "android:name": name } });
      }
    }
    const app = manifest.application[0];
    app.receiver = app.receiver || [];
    const receivers = [
      { name: "expo.modules.birthdaySms.BirthdaySmsReceiver", exported: "false" },
      { name: "expo.modules.birthdaySms.BirthdayReminderReceiver", exported: "false" },
      { name: "expo.modules.birthdaySms.BirthdaySmsBootReceiver", exported: "false", boot: true }
    ];
    for (const receiver of receivers) {
      if (!app.receiver.some(item => item.$["android:name"] === receiver.name)) {
        const item = { $: { "android:name": receiver.name, "android:enabled": "true", "android:exported": receiver.exported } };
        if (receiver.boot) item["intent-filter"] = [{ action: [{ $: { "android:name": "android.intent.action.BOOT_COMPLETED" } }] }];
        app.receiver.push(item);
      }
    }
    return config;
  });
};
