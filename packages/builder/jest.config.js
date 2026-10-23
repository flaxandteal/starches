/** @type {import("jest").Config} **/
export default {
  preset: "ts-jest/presets/default-esm",
  testEnvironment: "node",
  extensionsToTreatAsEsm: [".ts"],
  moduleNameMapper: {
    "^(\\.{1,2}/.*)\\.js$": "$1",
    "^@[^/]+/builder/(.*)$": "<rootDir>/src/$1",
    "^@[^/]+/pagefind/(.*)$": "<rootDir>/../pagefind/src/$1",
    "^@[^/]+/map/(.*)$": "<rootDir>/../map/src/$1",
    "^@[^/]+/contracts$": "<rootDir>/../contracts/src/index.ts",
    "^@[^/]+/contracts/node$": "<rootDir>/../contracts/src/validate-outputs.ts",
    "^@[^/]+/templates$": "<rootDir>/../templates/src/index.ts",
    "^@[^/]+/templates/runtime$": "<rootDir>/../templates/src/runtime/index.ts",
  },
  transform: {
    "^.+\\.tsx?$": [
      "ts-jest",
      {
        useESM: true,
      },
    ],
  },
  transformIgnorePatterns: [
    "node_modules/(?!(flatgeobuf|alizarin|pagefind)/)"
  ],
};
