const { expo } = require("./app.json");

module.exports = () => {
  const origin = new URL(process.env.CAMPUS_API_ORIGIN || "http://10.0.2.2:3000");
  const local = ["10.0.2.2", "localhost", "127.0.0.1", "[::1]"].includes(origin.hostname);
  if (origin.username || origin.password || origin.search || origin.hash || origin.pathname !== "/" ||
      !(origin.protocol === "https:" || (local && origin.protocol === "http:"))) {
    throw new Error("Use a local development origin or an HTTPS origin without credentials, paths or query parameters.");
  }
  const projectId = process.env.CAMPUS_EXPO_PROJECT_ID?.trim();
  const jpushAppKey = process.env.CAMPUS_JPUSH_APP_KEY?.trim();
  if (jpushAppKey && !/^[a-z0-9]{24}$/i.test(jpushAppKey)) throw new Error("Invalid JPush app identifier");
  const plugins = [...expo.plugins, "./plugins/with-font-scale-config"];
  const extra = { ...expo.extra, apiBaseUrl: origin.origin };
  if (projectId) {
    extra.eas = { projectId };
    plugins.push("./plugins/with-fcm-google-services");
  }
  if (jpushAppKey) {
    extra.jpushAppKey = jpushAppKey;
    plugins.push("./plugins/with-jpush");
  }
  if (process.env.CAMPUS_VERIFICATION_HELP_URL) {
    const url = new URL(process.env.CAMPUS_VERIFICATION_HELP_URL);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error("Provide a public HTTPS help URL");
    extra.verificationHelpUrl = url.href;
  }
  return { ...expo, plugins, extra };
};