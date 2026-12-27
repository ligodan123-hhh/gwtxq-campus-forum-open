const fs = require("node:fs");
const path = require("node:path");
const {
  withAppBuildGradle,
  withDangerousMod,
  withProjectBuildGradle,
} = require("expo/config-plugins");

/**
 * Firebase Cloud Messaging wiring for Expo push notifications (C3).
 *
 * Android push needs two things that are NOT part of the default prebuild:
 *   1. `android/app/google-services.json` — the Firebase project credentials.
 *   2. The `com.google.gms.google-services` Gradle plugin, which reads that file
 *      and generates `google_app_id` / `gcm_defaultSenderId` resources. Without
 *      it the Firebase SDK never initialises and `getExpoPushTokenAsync()`
 *      fails silently (the app catches it and just has no push token).
 *
 * Both are Owner-supplied: the JSON is a credential and stays out of the repo.
 * When it is absent this plugin is a no-op, so local and CI builds keep working
 * exactly as before. Drop the file at `mobile/google-services.json` (or point
 * `GOOGLE_SERVICES_JSON` at it) and re-run `npx expo prebuild` to enable push.
 */

const GOOGLE_SERVICES_CLASSPATH = "classpath('com.google.gms:google-services:4.4.3')";

const APPLY_BLOCK = [
  "// Firebase Cloud Messaging: only applied when google-services.json exists so",
  "// builds without push credentials keep working unchanged.",
  'if (file("google-services.json").exists()) {',
  '    apply plugin: "com.google.gms.google-services"',
  "}",
].join("\n");

function resolveCredentialsPath(projectRoot) {
  const configured = process.env.GOOGLE_SERVICES_JSON?.trim();
  if (configured) {
    return path.isAbsolute(configured) ? configured : path.resolve(projectRoot, configured);
  }
  return path.join(projectRoot, "google-services.json");
}

function hasCredentials(projectRoot) {
  try {
    return fs.statSync(resolveCredentialsPath(projectRoot)).isFile();
  } catch {
    return false;
  }
}

function ensureGoogleServicesClasspath(contents) {
  if (contents.includes("com.google.gms:google-services")) return contents;
  return contents.replace(/(\n\s*dependencies\s*\{)/, `$1\n    ${GOOGLE_SERVICES_CLASSPATH}`);
}

function ensureGoogleServicesApply(contents) {
  if (contents.includes("com.google.gms.google-services")) return contents;
  const anchor = /apply plugin: "com\.facebook\.react"\r?\n/;
  if (anchor.test(contents)) {
    return contents.replace(anchor, match => `${match}\n${APPLY_BLOCK}\n`);
  }
  return `${APPLY_BLOCK}\n\n${contents}`;
}

module.exports = function withFcmGoogleServices(config) {
  const projectRoot = config._internal?.projectRoot ?? process.cwd();
  if (!hasCredentials(projectRoot)) return config;

  config = withProjectBuildGradle(config, pluginConfig => {
    pluginConfig.modResults.contents = ensureGoogleServicesClasspath(
      pluginConfig.modResults.contents,
    );
    return pluginConfig;
  });

  config = withAppBuildGradle(config, pluginConfig => {
    pluginConfig.modResults.contents = ensureGoogleServicesApply(pluginConfig.modResults.contents);
    return pluginConfig;
  });

  config = withDangerousMod(config, [
    "android",
    async pluginConfig => {
      const target = path.join(
        pluginConfig.modRequest.platformProjectRoot,
        "app",
        "google-services.json",
      );
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.copyFileSync(resolveCredentialsPath(projectRoot), target);
      return pluginConfig;
    },
  ]);

  return config;
};

module.exports.ensureGoogleServicesClasspath = ensureGoogleServicesClasspath;
module.exports.ensureGoogleServicesApply = ensureGoogleServicesApply;
module.exports.resolveCredentialsPath = resolveCredentialsPath;
module.exports.hasCredentials = hasCredentials;
module.exports.APPLY_BLOCK = APPLY_BLOCK;
module.exports.GOOGLE_SERVICES_CLASSPATH = GOOGLE_SERVICES_CLASSPATH;
