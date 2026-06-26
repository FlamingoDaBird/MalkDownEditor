const fs = require("node:fs");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..", "..", "..");
const integrationTmpDir = path.join(repoRoot, "tests", ".tmp", "integration-cli");
const integrationLogPath = path.join(integrationTmpDir, "integration-host.log");

process.env.MALKDOWN_INTEGRATION_LOG = integrationLogPath;
process.env.MALKDOWN_INTEGRATION_DEBUG = process.env.MALKDOWN_INTEGRATION_DEBUG || "1";

fs.mkdirSync(integrationTmpDir, { recursive: true });
fs.writeFileSync(
  integrationLogPath,
  [
    `integration-cli-run-start=${new Date().toISOString()}`,
    `repo=${repoRoot}`,
    `node=${process.version}`,
    `platform=${process.platform} ${process.arch}`,
  ].join("\n") + "\n",
  "utf8",
);

function writeLog(message) {
  const line = `[${new Date().toISOString()}] setup: ${message}`;
  console.log(line);
  fs.appendFileSync(integrationLogPath, `${line}\n`, "utf8");
}

process.on("uncaughtException", (error) => {
  writeLog(`uncaughtException: ${error?.stack || error}`);
});

process.on("unhandledRejection", (reason) => {
  writeLog(`unhandledRejection: ${reason?.stack || reason}`);
});

writeLog("mocha preload complete");
