const { getDefaultConfig } = require('expo/metro-config');
const path = require('node:path');

const config = getDefaultConfig(__dirname);
// Shared domain projections live in the parent project; UI dependencies stay
// resolved from mobile, avoiding the website's separate React major version.
config.watchFolders = [...new Set([...(config.watchFolders || []), path.resolve(__dirname, '..')])];
config.resolver.nodeModulesPaths = [path.resolve(__dirname, 'node_modules')];
module.exports = config;
