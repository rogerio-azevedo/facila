module.exports = {
  preset: "jest-expo",
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/src/$1",
    "^@facila/shared$": "<rootDir>/../../packages/shared/src/index.ts",
  },
};
