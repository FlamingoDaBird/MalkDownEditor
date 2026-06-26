const { describe, it } = require("mocha");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vscode = require("vscode");

const VIEW_TYPE = "mdeditor.markdownEditor";
const FIXTURE_PATH = path.resolve(__dirname, "..", "..", "fixtures", "test.md");
const MERMAID_FIXTURE_PATH = path.resolve(__dirname, "..", "..", "fixtures", "mermaid-smoke.md");
const integrationLogPath = process.env.MALKDOWN_INTEGRATION_LOG;

function writeLog(message) {
  const line = `[${new Date().toISOString()}] smoke: ${message}`;
  console.log(line);
  if (integrationLogPath) {
    fs.appendFileSync(integrationLogPath, `${line}\n`, "utf8");
  }
}

async function waitFor(predicate, timeoutMs, label) {
  const started = Date.now();
  let lastError;

  while (Date.now() - started < timeoutMs) {
    try {
      const value = await predicate();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }

    await new Promise((resolve) => setTimeout(resolve, 100));
  }

  const reason = lastError instanceof Error
    ? lastError.message
    : String(lastError ?? "condition returned falsy");
  throw new Error(`${label} timed out after ${timeoutMs}ms: ${reason}`);
}

async function activeState(resource) {
  return vscode.commands.executeCommand("mdeditor._test.getState", resource);
}

async function mermaidState(resource) {
  return vscode.commands.executeCommand("mdeditor._test.getMermaidState", resource);
}

describe("MalkDown integration smoke", function () {
  this.timeout(60000);

  it("opens the custom editor and toggles read-only mode", async () => {
    writeLog("starting smoke test");
    const fixtureUri = vscode.Uri.file(FIXTURE_PATH);
    writeLog(`fixture uri: ${fixtureUri.toString()}`);

    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    writeLog("closed all editors");

    const document = await vscode.workspace.openTextDocument(fixtureUri);
    writeLog(`opened text document: ${document.uri.toString()}`);
    await vscode.window.showTextDocument(document, { preview: false });
    writeLog("shown raw text document");

    await vscode.commands.executeCommand("mdeditor.open", fixtureUri);
    writeLog("executed mdeditor.open");
    const customState = await waitFor(async () => {
      const state = await activeState(fixtureUri);
      return state?.isCustomEditor ? state : undefined;
    }, 20000, "custom editor open");

    writeLog(`custom state: ${JSON.stringify(customState)}`);
    assert.equal(customState.activeViewType, VIEW_TYPE);
    assert.equal(customState.isReadOnly, false);

    await vscode.commands.executeCommand("mdeditor._test.setReadOnly", true, fixtureUri);
    writeLog("executed mdeditor._test.setReadOnly true");
    const enabledState = await waitFor(async () => {
      const state = await activeState(fixtureUri);
      return state?.isCustomEditor && state.isReadOnly ? state : undefined;
    }, 10000, "read-only enable");
    writeLog(`enabled state: ${JSON.stringify(enabledState)}`);
    assert.equal(enabledState.isReadOnly, true);

    await vscode.commands.executeCommand("mdeditor._test.setReadOnly", false, fixtureUri);
    writeLog("executed mdeditor._test.setReadOnly false");
    const disabledState = await waitFor(async () => {
      const state = await activeState(fixtureUri);
      return state?.isCustomEditor && !state.isReadOnly ? state : undefined;
    }, 10000, "read-only disable");
    writeLog(`disabled state: ${JSON.stringify(disabledState)}`);
    assert.equal(disabledState.isReadOnly, false);

    await vscode.commands.executeCommand("mdeditor.open", fixtureUri);
    writeLog("executed mdeditor.open for raw reopen");
    const rawState = await waitFor(async () => {
      const state = await activeState(fixtureUri);
      return state && !state.isCustomEditor ? state : undefined;
    }, 10000, "raw editor reopen");

    writeLog(`raw state: ${JSON.stringify(rawState)}`);
    assert.equal(rawState.isCustomEditor, false);
    assert.equal(rawState.isReadOnly, false);

    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    writeLog("smoke test complete");
  });

  it("renders the Mermaid preview inside the custom editor", async function () {
    const fixtureUri = vscode.Uri.file(FIXTURE_PATH);
    writeLog("starting Mermaid smoke test");

    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    const document = await vscode.workspace.openTextDocument(fixtureUri);
    await vscode.window.showTextDocument(document, { preview: false });
    await vscode.commands.executeCommand("mdeditor.open", fixtureUri);
    writeLog("opened custom editor for Mermaid assertion");

    await waitFor(async () => {
      const state = await activeState(fixtureUri);
      return state?.isCustomEditor ? state : undefined;
    }, 20000, "custom editor open for Mermaid test");

    const mermaid = await waitFor(async () => {
      const state = await mermaidState(fixtureUri);
      return state?.readyCount > 0 && state?.hasSvg ? state : undefined;
    }, 20000, "Mermaid preview ready");

    writeLog(`mermaid state: ${JSON.stringify(mermaid)}`);
    assert.ok(mermaid.previewCount >= 1);
    assert.ok(mermaid.states.includes("ready"));
    assert.equal(mermaid.hasSvg, true);
    assert.equal(mermaid.errorCount, 0);

    await vscode.commands.executeCommand("workbench.action.closeAllEditors");
    writeLog("Mermaid smoke test complete");
  });
});


