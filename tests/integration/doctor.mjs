import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "..", "..");
const vscodeVersion = "1.85.0";

function resolveExistingExecutable(...candidates) {
  for (const candidate of candidates) {
    if (!candidate) {
      continue;
    }

    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }

  return undefined;
}

function resolveVsCodeExecutablePath() {
  const explicitPath = process.env.VSCODE_EXECUTABLE_PATH?.trim();
  if (explicitPath) {
    return { source: "env", path: explicitPath };
  }

  if (process.platform !== "win32") {
    return { source: "download", path: undefined };
  }

  const candidate = resolveExistingExecutable(
    path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code", "Code.exe"),
    path.join(process.env.ProgramFiles ?? "", "Microsoft VS Code", "Code.exe"),
    path.join(process.env["ProgramFiles(x86)"] ?? "", "Microsoft VS Code", "Code.exe"),
    path.join(process.env.LOCALAPPDATA ?? "", "Programs", "Microsoft VS Code Insiders", "Code - Insiders.exe"),
    path.join(process.env.ProgramFiles ?? "", "Microsoft VS Code Insiders", "Code - Insiders.exe"),
    path.join(process.env["ProgramFiles(x86)"] ?? "", "Microsoft VS Code Insiders", "Code - Insiders.exe")
  );

  return candidate
    ? { source: "local-install", path: candidate }
    : { source: "download", path: undefined };
}

function inspectExecutable(executablePath) {
  if (!executablePath) {
    return {
      exists: false,
      kind: "download-required",
    };
  }

  const stat = fs.statSync(executablePath);
  return {
    exists: true,
    kind: stat.isFile() ? "file" : "other",
    size: stat.size,
  };
}

function probeSpawn(executablePath) {
  if (!executablePath) {
    return {
      ok: false,
      reason: `No local executable resolved. The integration runner will fall back to the downloaded VS Code ${vscodeVersion} test build.`,
    };
  }

  try {
    const result = spawnSync(executablePath, ["--version"], {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: 15000,
      windowsHide: true,
    });

    if (result.error) {
      return {
        ok: false,
        reason: `${result.error.code ?? "spawn-error"}: ${result.error.message}`,
      };
    }

    return {
      ok: result.status === 0,
      status: result.status,
      signal: result.signal,
      stdout: result.stdout?.trim() ?? "",
      stderr: result.stderr?.trim() ?? "",
      reason: result.status === 0
        ? "VS Code executable responded to --version."
        : `Exited with status ${result.status ?? "unknown"}${result.signal ? ` and signal ${result.signal}` : ""}.`,
    };
  } catch (error) {
    return {
      ok: false,
      reason: `${error.code ?? "spawn-error"}: ${error.message}`,
    };
  }
}

function printLine(label, value) {
  console.log(`${label}: ${value}`);
}

const resolved = resolveVsCodeExecutablePath();
const inspected = inspectExecutable(resolved.path);
const probe = probeSpawn(resolved.path);

console.log("MalkDown integration doctor");
printLine("repo", repoRoot);
printLine("platform", `${process.platform} ${process.arch}`);
printLine("node", process.version);
printLine("hostname", os.hostname());
printLine("strategy", resolved.source);
printLine("requested vscode version", vscodeVersion);
printLine("resolved executable", resolved.path ?? "(none)");
printLine("executable exists", inspected.exists ? "yes" : "no");
if (inspected.exists) {
  printLine("executable kind", inspected.kind);
  printLine("executable bytes", String(inspected.size));
}
printLine("spawn probe", probe.ok ? "ok" : "failed");
printLine("probe detail", probe.reason);
if (probe.stdout) {
  printLine("probe stdout", probe.stdout.replace(/\s+/g, " "));
}
if (probe.stderr) {
  printLine("probe stderr", probe.stderr.replace(/\s+/g, " "));
}

if (!probe.ok) {
  console.error("\nIntegration launch preflight failed.");
  console.error("This usually means the current environment blocks spawning the VS Code executable, not that the MalkDown smoke assertions failed.");
  console.error("Try setting VSCODE_EXECUTABLE_PATH explicitly or run the integration suite from an unrestricted local shell.");
  process.exit(1);
}
