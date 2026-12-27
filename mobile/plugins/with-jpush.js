const { withAppBuildGradle } = require("expo/config-plugins");

/**
 * JPush (极光推送) Android wiring.
 *
 * The JPush SDK reads its app key from a Gradle manifest placeholder, which the
 * default Expo prebuild does not create. Without it `JPushInterface.init()` runs
 * with an empty key and `getRegistrationID` never returns an id — the app just
 * silently has no domestic push channel.
 *
 * Provide only your own public app identifier when opting into JPush.
 */

function resolveAppKey(config) {
  const extra = config.extra ?? {};
  const value = extra.jpushAppKey;
  return typeof value === "string" ? value.trim() : "";
}

function ensureJpushPlaceholders(contents, appKey) {
  if (!appKey) return contents;
  if (contents.includes("JPUSH_APPKEY")) return contents;
  const placeholders = `        manifestPlaceholders = [JPUSH_APPKEY: "${appKey}", JPUSH_CHANNEL: "developer-default"]`;
  const anchor = /(defaultConfig\s*\{\r?\n)/;
  if (anchor.test(contents)) {
    return contents.replace(anchor, match => `${match}${placeholders}\n`);
  }
  return contents;
}

module.exports = function withJpush(config) {
  const appKey = resolveAppKey(config);
  if (!appKey) return config;
  return withAppBuildGradle(config, pluginConfig => {
    pluginConfig.modResults.contents = ensureJpushPlaceholders(
      pluginConfig.modResults.contents,
      appKey,
    );
    return pluginConfig;
  });
};

module.exports.ensureJpushPlaceholders = ensureJpushPlaceholders;
module.exports.resolveAppKey = resolveAppKey;
