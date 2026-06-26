import * as path from "path";
import * as vscode from "vscode";
import { AttachmentManager } from "./attachments";
import {
  DEFAULT_CODE_BLOCK_SETTINGS,
  DEFAULT_DATE_TIME_SETTINGS,
  DEFAULT_DEVELOPER_SETTINGS,
  DEFAULT_EDITOR_THEME,
  DEFAULT_TABLE_SETTINGS,
  normalizeCodeBlockSettings,
  normalizeDateTimeSettings,
  normalizeDeveloperSettings,
  normalizeTableSettings,
  themeClassForSetting,
  type EditorThemeSetting,
} from "./utils/editor-settings";
import { parseMarkdownToStructure } from "./utils/markdown-parser";
import type {
  CodeBlockSettings,
  CopyAttachmentPathMessage,
  DateTimeAction,
  DateTimeSettings,
  DeveloperSettings,
  EditorDialogResultMessage,
  HostToWebviewMessage,
  MermaidTestStateMessage,
  ResolveAttachmentSrcMessage,
  ShowEditorDialogMessage,
  TableSettings,
  UploadAttachmentMessage,
  WebviewToHostMessage,
} from "./shared/protocol";

export const VIEW_TYPE = "mdeditor.markdownEditor";

// Minimal message bridge for the webview
class WebviewBridge {
  constructor(readonly panel: vscode.WebviewPanel) {}

  postMessage(message: HostToWebviewMessage): Thenable<boolean> {
    return this.panel.webview.postMessage(message);
  }
}

interface PendingEditorDialog {
  bridge: WebviewBridge;
  resolve: (buttonId: string | undefined) => void;
}

interface PendingMermaidTestStateRequest {
  bridge: WebviewBridge;
  resolve: (state: MermaidTestStateMessage) => void;
  reject: (error: Error) => void;
}

export class MarkdownEditorProvider implements vscode.CustomTextEditorProvider {
  static viewType = VIEW_TYPE;

  static async createOrShow(
    document: vscode.TextDocument,
    panel: vscode.WebviewPanel,
  ): Promise<void> {
    const provider = MarkdownEditorProvider._instance;
    if (provider) {
      provider._updateWebview(panel);
      return;
    }
  }

  private static _instance: MarkdownEditorProvider | undefined;
  private _statusBar: vscode.StatusBarItem;
  private readonly _attachments: AttachmentManager;
  private readonly _bridges = new Map<string, WebviewBridge>();
  private readonly _mountedEditors = new Set<string>();
  private readonly _pendingEditorDialogs = new Map<string, PendingEditorDialog>();
  private readonly _pendingMermaidTestStateRequests = new Map<string, PendingMermaidTestStateRequest>();
  private readonly _latestMermaidTestStates = new Map<string, MermaidTestStateMessage>();
  private _dialogRequestSeq = 0;
  private _mermaidTestRequestSeq = 0;
  private readonly _readOnlyStates = new Map<string, boolean>();
  private readonly _output: vscode.OutputChannel;

  constructor(readonly context: vscode.ExtensionContext) {
    MarkdownEditorProvider._instance = this;
    this._attachments = new AttachmentManager(context);
    this._output = vscode.window.createOutputChannel("MalkDown Editor");
    this._statusBar = vscode.window.createStatusBarItem(
      vscode.StatusBarAlignment.Right,
      100,
    );
    this._statusBar.text = "$(markdown) MalkDown Editor";
    this._statusBar.command = "mdeditor.open";
    this._statusBar.show();
    context.subscriptions.push(this._statusBar, this._output);
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    webviewPanel: vscode.WebviewPanel,
  ): Promise<void> {
    this._log(`Resolving custom editor for ${document.uri.fsPath || document.uri.toString()}`);

    const localResourceRoots = this._getLocalResourceRoots(document);
    webviewPanel.webview.options = {
      enableScripts: true,
      localResourceRoots,
    };
    const addLocalResourceRoot = (uri: vscode.Uri) => {
      if (localResourceRoots.some((root) => root.toString() === uri.toString())) {
        return;
      }

      localResourceRoots.push(uri);
      webviewPanel.webview.options = {
        ...webviewPanel.webview.options,
        localResourceRoots,
      };
    };

    const bridge = new WebviewBridge(webviewPanel);

    // Get theme from VS Code settings
    const config = vscode.workspace.getConfiguration("mdEditor");
    const theme = config.get<EditorThemeSetting>("theme", DEFAULT_EDITOR_THEME);
    
    // Apply theme class to webview for proper theming
    const themeClass = themeClassForSetting(theme);

    let webviewReady = false;
    const sendInit = async () => {
      try {
        const structure = await parseMarkdownToStructure(document.getText());
        const version = document.version;
        webviewReady = true;
        this._log(
          `Sending init for version ${version}, ${structure.markdown.length} chars`,
        );

        bridge.postMessage({
          type: "init",
          markdown: structure.markdown,
          version,
          headers: structure.headers,
          editable: !this._isReadOnly(document.uri),
          readOnly: this._isReadOnly(document.uri),
          theme: { name: theme },
          themeClass,
          dateTime: this._getDateTimeSettings(document.uri),
          tables: this._getTableSettings(document.uri),
          codeBlocks: this._getCodeBlockSettings(document.uri),
          developer: this._getDeveloperSettings(document.uri),
        });
      } catch (error) {
        this._postFatalError(bridge, "MalkDown Editor failed to initialize", error);
      }
    };

    // Listen for webview messages
    const messageDisposable = webviewPanel.webview.onDidReceiveMessage(async (message: WebviewToHostMessage) => {
      switch (message.type) {
        case "edit":
          await this._applyEdit(document, message, bridge);
          break;
        case "ready":
          this._log("Webview reported ready");
          await sendInit();
          break;
        case "save":
          await document.save();
          break;
        case "error":
          this._log(`Webview error: ${message.message}`);
          console.error("MalkDown Editor webview error:", message.message, message.stack);
          break;
        case "webviewBootLog":
          this._log(
            [
              `Webview ${message.stage}: ${message.message}`,
              message.details ? `details=${message.details}` : "",
            ].filter(Boolean).join(" | "),
          );
          break;
        case "editorMounted":
          this._mountedEditors.add(document.uri.toString());
          this._log(
            `Webview editor mounted; version=${message.version}; markdownLength=${message.markdownLength}; visible=${webviewPanel.visible}; active=${webviewPanel.active}; viewColumn=${webviewPanel.viewColumn ?? "unknown"}`,
          );
          webviewPanel.reveal(webviewPanel.viewColumn, true);
          break;
        case "uploadAttachment":
          await this._handleAttachmentUpload(
            document,
            message,
            bridge,
            addLocalResourceRoot,
          );
          break;
        case "resolveAttachmentSrc":
          this._log(`Resolving attachment src: ${message.src}`);
          this._handleResolveAttachmentSrc(document, webviewPanel.webview, message, bridge);
          break;
        case "copyAttachmentPath":
          await this._handleCopyAttachmentPath(document, message, bridge);
          break;
        case "dialogResult":
          this._handleEditorDialogResult(message);
          break;
        case "mermaidTestState":
          this._latestMermaidTestStates.set(document.uri.toString(), message);
          this._handleMermaidTestState(message);
          break;
      }
    });

    webviewPanel.webview.html = this._getWebviewHtml(webviewPanel.webview);
    this._log(
      `Webview HTML assigned; visible=${webviewPanel.visible}; active=${webviewPanel.active}; viewColumn=${webviewPanel.viewColumn ?? "unknown"}`,
    );

    // Sync on document changes
    const disposable = vscode.workspace.onDidChangeTextDocument(async (e) => {
      if (webviewReady && e.document.uri.toString() === document.uri.toString()) {
        // Flush pending deletions (handles undo/redo for attachment files)
        await this._attachments.flushPendingDeletions(e.document);

        const changedStructure = await parseMarkdownToStructure(document.getText());
        bridge.postMessage({
          type: "externalUpdate",
          markdown: changedStructure.markdown,
          version: document.version,
          headers: changedStructure.headers,
        });
      }
    });

    const settingsDisposable = vscode.workspace.onDidChangeConfiguration((e) => {
      if (!webviewReady) return;
      if (
        !e.affectsConfiguration("mdEditor.dateTime", document.uri) &&
        !e.affectsConfiguration("mdEditor.tables", document.uri) &&
        !e.affectsConfiguration("mdEditor.codeBlocks", document.uri) &&
        !e.affectsConfiguration("mdEditor.developer", document.uri)
      ) {
        return;
      }

      bridge.postMessage({
        type: "settingsUpdated",
        dateTime: this._getDateTimeSettings(document.uri),
        tables: this._getTableSettings(document.uri),
        codeBlocks: this._getCodeBlockSettings(document.uri),
        developer: this._getDeveloperSettings(document.uri),
      });
    });

    const viewStateDisposable = webviewPanel.onDidChangeViewState((event) => {
      this._log(
        `View state changed; visible=${event.webviewPanel.visible}; active=${event.webviewPanel.active}; viewColumn=${event.webviewPanel.viewColumn ?? "unknown"}`,
      );
    });

    webviewPanel.onDidDispose(() => {
      disposable.dispose();
      settingsDisposable.dispose();
      messageDisposable.dispose();
      viewStateDisposable.dispose();
      if (this._bridges.get(document.uri.toString()) === bridge) {
        this._bridges.delete(document.uri.toString());
      }
      this._latestMermaidTestStates.delete(document.uri.toString());
      this._mountedEditors.delete(document.uri.toString());
      this._resolvePendingEditorDialogsForBridge(bridge, "cancel");
      this._rejectPendingMermaidTestStateRequestsForBridge(
        bridge,
        new Error("Webview disposed before Mermaid test state resolved."),
      );
    });

    this._bridges.set(document.uri.toString(), bridge);
  }

  runDateTimeAction(documentUri: vscode.Uri, action: DateTimeAction): boolean {
    const bridge = this._bridges.get(documentUri.toString());
    if (!bridge) return false;

    bridge.postMessage({
      type: "runDateTimeAction",
      action,
    });
    return true;
  }

  toggleReadOnly(documentUri: vscode.Uri): boolean | undefined {
    return this.setReadOnly(documentUri, !this._isReadOnly(documentUri));
  }

  setReadOnly(documentUri: vscode.Uri, readOnly: boolean): boolean | undefined {
    const key = documentUri.toString();
    const bridge = this._bridges.get(key);
    if (!bridge) return undefined;

    this._readOnlyStates.set(key, readOnly);
    bridge.postMessage({
      type: "setReadOnly",
      readOnly,
    });
    return readOnly;
  }

  isReadOnly(documentUri: vscode.Uri): boolean {
    return this._isReadOnly(documentUri);
  }


  isEditorMounted(documentUri: vscode.Uri): boolean {
    return this._mountedEditors.has(documentUri.toString());
  }
  getLatestMermaidTestState(documentUri: vscode.Uri): MermaidTestStateMessage | undefined {
    return this._latestMermaidTestStates.get(documentUri.toString());
  }

  requestMermaidTestState(documentUri: vscode.Uri): Promise<MermaidTestStateMessage> | undefined {
    const bridge = this._bridges.get(documentUri.toString());
    if (!bridge) return undefined;

    const requestId = `mermaid-test-${Date.now()}-${++this._mermaidTestRequestSeq}`;

    return new Promise((resolve, reject) => {
      this._pendingMermaidTestStateRequests.set(requestId, {
        bridge,
        resolve,
        reject,
      });

      void bridge.postMessage({
        type: "requestMermaidTestState",
        requestId,
      }).then((posted) => {
        if (posted) return;

        const pending = this._pendingMermaidTestStateRequests.get(requestId);
        if (!pending) return;

        this._pendingMermaidTestStateRequests.delete(requestId);
        pending.reject(new Error("Failed to post Mermaid test state request to webview."));
      });
    });
  }

  private _isReadOnly(documentUri: vscode.Uri): boolean {
    return this._readOnlyStates.get(documentUri.toString()) ?? false;
  }

  private _getLocalResourceRoots(document: vscode.TextDocument): vscode.Uri[] {
    const roots = [
      vscode.Uri.file(path.join(this.context.extensionPath, "dist", "webview")),
      this._dirnameUri(document.uri),
      ...(vscode.workspace.workspaceFolders?.map((folder) => folder.uri) ?? []),
    ];
    const seen = new Set<string>();

    return roots.filter((root) => {
      const key = root.toString();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  private _getWebviewHtml(webview: vscode.Webview): string {
    const fs = require("fs") as typeof import("fs");
    const htmlPath = path.join(this.context.extensionPath, "dist", "webview", "index.html");
    const cacheBust = `v=${Date.now()}`;
    const scriptUri = webview
      .asWebviewUri(
        vscode.Uri.file(path.join(this.context.extensionPath, "dist", "webview", "index.js")),
      )
      .with({ query: cacheBust });
    const styleUri = webview
      .asWebviewUri(
        vscode.Uri.file(path.join(this.context.extensionPath, "dist", "webview", "index.css")),
      )
      .with({ query: cacheBust });

    let htmlContent = fs.readFileSync(htmlPath, "utf-8");
    htmlContent = htmlContent.replace(
      /<link[^>]*href="[^"]*index\.css"[^>]*>/,
      `<link rel="stylesheet" href="${styleUri.toString()}">`,
    );
    htmlContent = htmlContent.replace(
      /<script[^>]*src="[^"]*index\.js"[^>]*><\/script>/,
      `<script id="md-editor-module-script" type="module" src="${scriptUri.toString()}"></script>`,
    );

    return htmlContent;
  }

  private _log(message: string): void {
    this._output.appendLine(`[${new Date().toISOString()}] ${message}`);
  }

  private _getDateTimeSettings(resource: vscode.Uri): DateTimeSettings {
    const config = vscode.workspace.getConfiguration("mdEditor", resource);

    return normalizeDateTimeSettings({
      dateFormat: config.get<string>(
        "dateTime.dateFormat",
        DEFAULT_DATE_TIME_SETTINGS.dateFormat,
      ),
      timeFormat: config.get<string>(
        "dateTime.timeFormat",
        DEFAULT_DATE_TIME_SETTINGS.timeFormat,
      ),
      lastUpdatedTemplate: config.get<string>(
        "dateTime.lastUpdatedTemplate",
        DEFAULT_DATE_TIME_SETTINGS.lastUpdatedTemplate,
      ),
      historyEntryTemplate: config.get<string>(
        "dateTime.historyEntryTemplate",
        DEFAULT_DATE_TIME_SETTINGS.historyEntryTemplate,
      ),
      customTemplate: config.get<string>(
        "dateTime.customTemplate",
        DEFAULT_DATE_TIME_SETTINGS.customTemplate,
      ),
      inlineSlashShortcuts: config.get<boolean>(
        "dateTime.inlineSlashShortcuts",
        DEFAULT_DATE_TIME_SETTINGS.inlineSlashShortcuts,
      ),
    });
  }

  private _getTableSettings(resource: vscode.Uri): TableSettings {
    const config = vscode.workspace.getConfiguration("mdEditor", resource);

    return normalizeTableSettings({
      floatingToolbar: config.get<boolean>(
        "tables.floatingToolbar",
        DEFAULT_TABLE_SETTINGS.floatingToolbar,
      ),
      contextMenu: config.get<boolean>(
        "tables.contextMenu",
        DEFAULT_TABLE_SETTINGS.contextMenu,
      ),
      milkdownControls: config.get<boolean>(
        "tables.milkdownControls",
        DEFAULT_TABLE_SETTINGS.milkdownControls,
      ),
      slashMenu: config.get<boolean>(
        "tables.slashMenu",
        DEFAULT_TABLE_SETTINGS.slashMenu,
      ),
      defaultRows: config.get<number>(
        "tables.defaultRows",
        DEFAULT_TABLE_SETTINGS.defaultRows,
      ),
      defaultColumns: config.get<number>(
        "tables.defaultColumns",
        DEFAULT_TABLE_SETTINGS.defaultColumns,
      ),
      insertBehavior: config.get<TableSettings["insertBehavior"]>(
        "tables.insertBehavior",
        DEFAULT_TABLE_SETTINGS.insertBehavior,
      ),
    });
  }

  private _getCodeBlockSettings(resource: vscode.Uri): CodeBlockSettings {
    const config = vscode.workspace.getConfiguration("mdEditor", resource);

    return normalizeCodeBlockSettings({
      alwaysShowLanguage: config.get<boolean>(
        "codeBlocks.alwaysShowLanguage",
        DEFAULT_CODE_BLOCK_SETTINGS.alwaysShowLanguage,
      ),
      alwaysShowCopyButton: config.get<boolean>(
        "codeBlocks.alwaysShowCopyButton",
        DEFAULT_CODE_BLOCK_SETTINGS.alwaysShowCopyButton,
      ),
    });
  }

  private _getDeveloperSettings(resource: vscode.Uri): DeveloperSettings {
    const config = vscode.workspace.getConfiguration("mdEditor", resource);

    return normalizeDeveloperSettings({
      mermaidDebug: config.get<boolean>(
        "developer.mermaidDebug",
        DEFAULT_DEVELOPER_SETTINGS.mermaidDebug,
      ),
    });
  }

  private async _handleAttachmentUpload(
    document: vscode.TextDocument,
    message: UploadAttachmentMessage,
    bridge: WebviewBridge,
    addLocalResourceRoot: (uri: vscode.Uri) => void,
  ): Promise<void> {
    try {
      const saved = await this._attachments.saveUploadedAttachment(document, message);
      addLocalResourceRoot(saved.directory);
      bridge.postMessage({
        type: "attachmentUploaded",
        requestId: message.requestId,
        ok: true,
        src: saved.markdownPath,
      });
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (!errorMessage.includes("cancelled")) {
        void vscode.window.showErrorMessage(`Failed to save attachment: ${errorMessage}`);
      }
      bridge.postMessage({
        type: "attachmentUploaded",
        requestId: message.requestId,
        ok: false,
        message: errorMessage,
      });
    }
  }

  private _handleResolveAttachmentSrc(
    document: vscode.TextDocument,
    webview: vscode.Webview,
    message: ResolveAttachmentSrcMessage,
    bridge: WebviewBridge,
  ): void {
    try {
      bridge.postMessage({
        type: "attachmentSrcResolved",
        requestId: message.requestId,
        ok: true,
        src: this._attachments.resolveImageSrc(document, webview, message.src),
      });
    } catch (error) {
      bridge.postMessage({
        type: "attachmentSrcResolved",
        requestId: message.requestId,
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private _postFatalError(
    bridge: WebviewBridge,
    context: string,
    error: unknown,
  ): void {
    const message = error instanceof Error ? error.message : String(error);
    const stack = error instanceof Error ? error.stack : undefined;

    console.error(context, message, stack);
    bridge.postMessage({
      type: "fatalError",
      message: `${context}: ${message}`,
      stack,
    });
  }

  private async _handleCopyAttachmentPath(
    document: vscode.TextDocument,
    message: CopyAttachmentPathMessage,
    bridge: WebviewBridge,
  ): Promise<void> {
    try {
      const filePath = this._attachments.resolveImageFilePath(document, message.src);
      await vscode.env.clipboard.writeText(filePath);
      bridge.postMessage({
        type: "attachmentPathCopied",
        requestId: message.requestId,
        ok: true,
        path: filePath,
      });
    } catch (error) {
      bridge.postMessage({
        type: "attachmentPathCopied",
        requestId: message.requestId,
        ok: false,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  private async _showEditorDialog(
    bridge: WebviewBridge,
    dialog: Omit<ShowEditorDialogMessage, "type" | "requestId">,
  ): Promise<string | undefined> {
    const requestId = `dialog-${Date.now()}-${++this._dialogRequestSeq}`;

    return new Promise((resolve) => {
      this._pendingEditorDialogs.set(requestId, {
        bridge,
        resolve,
      });

      void bridge.postMessage({
        type: "showDialog",
        requestId,
        ...dialog,
      }).then((posted) => {
        if (posted) return;

        const pending = this._pendingEditorDialogs.get(requestId);
        if (!pending) return;

        this._pendingEditorDialogs.delete(requestId);
        pending.resolve(undefined);
      });
    });
  }

  private _handleEditorDialogResult(message: EditorDialogResultMessage): void {
    const pending = this._pendingEditorDialogs.get(message.requestId);
    if (!pending) return;

    this._pendingEditorDialogs.delete(message.requestId);
    pending.resolve(message.buttonId);
  }

  private _handleMermaidTestState(message: MermaidTestStateMessage): void {
    const pending = this._pendingMermaidTestStateRequests.get(message.requestId);
    if (!pending) return;

    this._pendingMermaidTestStateRequests.delete(message.requestId);
    pending.resolve(message);
  }

  private _resolvePendingEditorDialogsForBridge(
    bridge: WebviewBridge,
    buttonId: string | undefined,
  ): void {
    for (const [requestId, pending] of [...this._pendingEditorDialogs]) {
      if (pending.bridge !== bridge) continue;

      this._pendingEditorDialogs.delete(requestId);
      pending.resolve(buttonId);
    }
  }

  private _rejectPendingMermaidTestStateRequestsForBridge(
    bridge: WebviewBridge,
    error: Error,
  ): void {
    for (const [requestId, pending] of [...this._pendingMermaidTestStateRequests]) {
      if (pending.bridge !== bridge) continue;

      this._pendingMermaidTestStateRequests.delete(requestId);
      pending.reject(error);
    }
  }

  private async _applyEdit(
    document: vscode.TextDocument,
    message: { markdown: string; version: number },
    bridge: WebviewBridge,
  ): Promise<void> {
    if (this._isReadOnly(document.uri)) return;

    const previousMarkdown = document.getText();
    const edit = new vscode.WorkspaceEdit();
    const range = new vscode.Range(
      document.positionAt(0),
      document.positionAt(previousMarkdown.length),
    );
    edit.replace(document.uri, range, message.markdown);
    const applied = await vscode.workspace.applyEdit(edit);

    if (applied) {
      void this._attachments
        .promptForDeletedAttachments(
          document,
          previousMarkdown,
          message.markdown,
          (dialog) => this._showEditorDialog(bridge, dialog),
        )
        .catch((error) => {
          const message = error instanceof Error ? error.message : String(error);
          console.error("Failed to check deleted attachments:", message);
        });
    }
  }

  private _updateWebview(panel: vscode.WebviewPanel): void {
    // Update the webview panel reference
  }

  private _dirnameUri(uri: vscode.Uri): vscode.Uri {
    if (uri.scheme === "file") {
      return vscode.Uri.file(path.dirname(uri.fsPath));
    }

    const dirname = path.posix.dirname(uri.path);
    return uri.with({ path: dirname === "." ? "/" : dirname });
  }
}





