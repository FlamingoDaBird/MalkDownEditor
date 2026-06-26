import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");
const npmCli = process.env.npm_execpath;

if (!npmCli) {
  console.error("Unable to resolve npm CLI path from npm_execpath.");
  process.exit(1);
}

function runStep(label, args) {
  console.log(`\n== ${label} ==`);
  const result = spawnSync(process.execPath, [npmCli, ...args], {
    cwd: repoRoot,
    stdio: "inherit",
    env: process.env,
    windowsHide: true,
  });

  if (result.error) {
    console.error(`Step failed before completion: ${label}`);
    console.error(result.error);
    process.exit(typeof result.status === "number" ? result.status : 1);
  }

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

runStep("Default audit gate", ["run", "verify"]);
runStep("Integration launch doctor", ["run", "test:integration:doctor"]);
runStep("Extension Development Host smoke suite", ["run", "test:integration"]);
