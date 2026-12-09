const path = require("path");
const { getDefaultConfig } = require("expo/metro-config");

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, "../../packages/shared");

const config = getDefaultConfig(projectRoot);

// Permite importar @facila/shared diretamente no Metro sem symlinks do pnpm workspace
config.watchFolders = [sharedRoot];
config.resolver.extraNodeModules = {
  ...(config.resolver.extraNodeModules ?? {}),
  "@facila/shared": path.join(sharedRoot, "src/index.ts"),
};

module.exports = config;
