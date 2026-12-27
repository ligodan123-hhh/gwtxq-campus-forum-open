const { AndroidConfig, withAndroidManifest } = require("expo/config-plugins");

module.exports = function withFontScaleConfig(config) {
  return withAndroidManifest(config, modConfig => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(modConfig.modResults);
    const existing = (activity.$["android:configChanges"] || "").split("|").filter(Boolean);
    activity.$["android:configChanges"] = [...new Set([...existing, "fontScale"])].join("|");
    return modConfig;
  });
};
