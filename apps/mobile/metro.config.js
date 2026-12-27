const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// Allow Metro to follow workspace libraries outside apps/mobile.
config.watchFolders = [workspaceRoot];

// Resolve dependencies from both apps/mobile/node_modules and the workspace root.
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

// Enable package.json exports and remap workspace libs to mobile-safe entries so
// Node-only dependencies (e.g. @aws-sdk/client-s3 in @ai-news/media) never enter
// the React Native bundle.
const mobileAliases = {
  '@ai-news/media': path.resolve(workspaceRoot, 'libs/media/src/mobile.ts'),
  '@ai-news/shared': path.resolve(workspaceRoot, 'libs/shared/src/mobile.ts'),
  '@ai-news/schemas': path.resolve(workspaceRoot, 'libs/schemas/src/index.ts'),
};

const defaultResolveRequest = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (Object.prototype.hasOwnProperty.call(mobileAliases, moduleName)) {
    return {
      filePath: mobileAliases[moduleName],
      type: 'sourceFile',
    };
  }
  if (defaultResolveRequest) {
    return defaultResolveRequest(context, moduleName, platform);
  }
  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
