const fs = require("fs");
const path = require("path");
const { withAndroidManifest, withDangerousMod, withMainApplication } = require("@expo/config-plugins");

module.exports = function withBirthdaySms(config) {
  config = withAndroidManifest(config, config => {
    const manifest = config.modResults.manifest;
    manifest["uses-permission"] = manifest["uses-permission"] || [];
    for (const name of ["android.permission.SEND_SMS", "android.permission.RECEIVE_BOOT_COMPLETED"]) {
      if (!manifest["uses-permission"].some(item => item.$["android:name"] === name)) {
        manifest["uses-permission"].push({ $: { "android:name": name } });
      }
    }
    const app = manifest.application[0];
    app.receiver = app.receiver || [];
    const receivers = [
      { $: { "android:name": ".BirthdaySmsReceiver", "android:enabled": "true", "android:exported": "false" } },
      { $: { "android:name": ".BirthdaySmsBootReceiver", "android:enabled": "true", "android:exported": "true" },
        "intent-filter": [{ action: [{ $: { "android:name": "android.intent.action.BOOT_COMPLETED" } }] }] }
    ];
    for (const receiver of receivers) {
      if (!app.receiver.some(item => item.$["android:name"] === receiver.$["android:name"])) app.receiver.push(receiver);
    }
    return config;
  });

  config = withMainApplication(config, config => {
    const marker = "PackageList(this).packages.apply {";
    const contents = config.modResults.contents;
    if (contents.includes(marker) && !contents.includes("BirthdaySmsPackage()")) {
      config.modResults.contents = contents.replace(marker,
        marker + "\n        add(com.torangrayaneh.salonmanager.BirthdaySmsPackage())");
    } else if (!contents.includes("BirthdaySmsPackage()")) {
      throw new Error("BirthdaySms: MainApplication package registration pattern not found");
    }
    return config;
  });

  config = withDangerousMod(config, ["android", async config => {
    const source = path.join(config.modRequest.projectRoot, "native", "android");
    const destination = path.join(config.modRequest.platformProjectRoot,
      "app", "src", "main", "java", "com", "torangrayaneh", "salonmanager");
    fs.mkdirSync(destination, { recursive: true });
    for (const file of [
      "BirthdaySmsScheduler.kt",
      "BirthdaySmsReceiver.kt",
      "BirthdaySmsBootReceiver.kt",
      "BirthdaySmsModule.kt",
      "BirthdaySmsPackage.kt"
    ]) {
      fs.copyFileSync(path.join(source, file), path.join(destination, file));
    }
    return config;
  }]);
  return config;
};
