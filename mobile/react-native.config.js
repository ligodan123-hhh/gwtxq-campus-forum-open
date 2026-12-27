const enabled = Boolean(process.env.CAMPUS_JPUSH_APP_KEY?.trim());
module.exports = {
  dependencies: enabled ? {} : {
    "jcore-react-native": { platforms: { android: null } },
    "jpush-react-native": { platforms: { android: null } },
  },
};