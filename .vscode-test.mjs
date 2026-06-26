import { defineConfig } from "@vscode/test-cli";

export default defineConfig({
  label: "desktop-smoke",
  version: "1.85.0",
  files: "tests/integration/suite/**/*.test.cjs",
  extensionDevelopmentPath: ".",
  workspaceFolder: ".",
  launchArgs: [
    "--disable-extensions",
    "--skip-welcome",
    "--skip-release-notes",
  ],
  mocha: {
    require: ["./tests/integration/support/setup.cjs"],
    timeout: 60000,
  },
});
