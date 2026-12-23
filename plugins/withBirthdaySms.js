const { withAndroidManifest, withSettingsGradle } = require("@expo/config-plugins");

module.exports = function withBirthdaySms(config) {
  config = withSettingsGradle(config, config => {
    config.modResults.contents = `pluginManagement {
  def reactNativeGradlePlugin = new File(
    providers.exec {
      workingDir(rootDir)
      commandLine("node", "--print", "require.resolve('@react-native/gradle-plugin/package.json', { paths: [require.resolve('react-native/package.json')] })")
    }.standardOutput.asText.get().trim()
  ).getParentFile().absolutePath
  includeBuild(reactNativeGradlePlugin)

  def expoPluginsPath = new File(
    providers.exec {
      workingDir(rootDir)
      commandLine("node", "--print", "require.resolve('expo-modules-autolinking/package.json', { paths: [require.resolve('expo/package.json')] })")
    }.standardOutput.asText.get().trim(),
    "../android/expo-gradle-plugin"
  ).absolutePath
  includeBuild(expoPluginsPath)
}
plugins {
  id("com.facebook.react.settings")
  id("expo-autolinking-settings")
}
extensions.configure(com.facebook.react.ReactSettingsExtension) { ex ->
  if (System.getenv('EXPO_USE_COMMUNITY_AUTOLINKING') == '1') {
    ex.autolinkLibrariesFromCommand()
  } else {
    ex.autolinkLibrariesFromCommand(expoAutolinking.rnConfigCommand)
  }
}
expoAutolinking.useExpoModules()
rootProject.name = 'Nobtik'
expoAutolinking.useExpoVersionCatalog()
include ':app'
includeBuild(expoAutolinking.reactNativeGradlePlugin)
`;
    return config;
  });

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
