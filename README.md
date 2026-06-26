<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="media/logo-dark.png" />
    <img src="media/logo-light.png" alt="MalkDown Editor logo" width="520" />
  </picture>
</p>

# MalkDown Editor - VS Code/VSCodium Extension

MalkDown Editor is a WYSIWYG Markdown editor for VS Code and VSCodium. It uses [Milkdown](https://milkdown.dev/) and the [Milkdown Crepe editor](https://milkdown.dev/docs/guide/using-crepe) to edit Markdown files in a rich editor while keeping the source file as Markdown on disk.

The compatibility target is CommonMark-style Markdown plus GitHub Flavored Markdown tables. See [CommonMark Compatibility](docs/COMMONMARK.md) for the current policy and limits.

## Quick Start

```bash
npm install
npm run build
```

For development with rebuilds:

```bash
npm run watch
```

Then press `F5` in VS Code to launch the Extension Development Host. Open a `.md` file and click `MalkDown Editor` in the editor title bar.

## Main Features

- WYSIWYG Markdown editing through Milkdown Crepe
- Dark, light, and high-contrast theme support
- Local attachment saving with configurable folders and filenames
- Attachment cleanup dialog with `Cancel`, `Remove from Page`, `Move to Trash`, and `Delete Everywhere`
- Recoverable attachment trash folder with optional index
- Table insertion and table editing controls
- Date and time snippets from commands, slash menu actions, and inline shortcuts
- Code block language and Copy button visibility settings
- Session-local read-only mode
- Drag/drop insertion line for moved blocks
- Custom MalkDown logo and editor-title icon

## Documentation

- [User Guide](docs/USER_GUIDE.md): how to use the editor and main workflows.
- [Settings Reference](docs/SETTINGS.md): all `mdEditor.*` settings grouped by topic.
- [Settings Standards](docs/SETTINGS_STANDARDS.md): how future settings should be named, documented, categorized, and tested.
- [CommonMark Compatibility](docs/COMMONMARK.md): Markdown compatibility policy and test expectations.
- [Security And Privacy](docs/SECURITY.md): pre-commit sweep, automated guardrails, and active risk tracker.
- [Quality Audit](docs/QUALITY_AUDIT.md): audit criteria, coverage reality, and verification workflow.
- [Showcase Document](docs/SHOWCASE.md): source-of-truth smoke document mirrored into `tests/fixtures/test.md`.
- [Feature Roadmap](docs/FEATURES.md): current feature checklist and future work.
- [Bug Tracker](docs/BUGS.md): active and resolved bugs.

## Commands

```bash
npm run build
npm run watch
npm run typecheck
npm test
npm run test:security
npm run test:integration:doctor
npm run test:integration
npm run audit
npm run audit:full
npm run verify
npm run package:vsix
```

- `npm run test:integration:doctor` checks whether the current machine can launch a VS Code executable for integration diagnostics.
- `npm run test:integration` runs the `.vscode-test.mjs` integration configuration through `@vscode/test-cli`.
- `npm run audit` runs the default automated audit gate for this repo.
- `npm run audit:full` runs the automated audit gate, checks launch diagnostics, and then runs the live integration smoke suite.
- `npm run verify` runs typecheck, production build, unit tests, and security or privacy checks.
- `npm run package:vsix` writes a packaged extension into `artifacts/`.

## Packaging And Releases

The installable extension file is a `.vsix` file.

```bash
npm run verify
npm run package:vsix
```

The latest packaged preview release is:

- [v0.1.3 release](https://github.com/FlamingoDaBird/MalkDownEditor/releases/tag/v0.1.3)
- Installable asset: `md-editor-0.1.3.vsix`

To test a packaged build locally:

```bash
code --install-extension artifacts/md-editor-0.1.3.vsix
```

## AI Assistance

AI tools, including OpenAI Codex, have been used as development assistants in this project for implementation support, documentation updates, code review-style reasoning, and release preparation. Project direction, testing decisions, and release publishing are maintained by the project owner.

## Project Structure

```text
VS-CODE-Plugin-MD-Editor/
├── src/                 # Extension host, attachment logic, webview, shared protocol
├── docs/                # User docs, roadmap, bugs, showcase, audit, session notes
├── tests/               # Unit tests, fixtures, integration, and manual verification
├── media/               # Logo, icon, and marketplace assets
├── dist/                # Generated build output, ignored by git
├── artifacts/           # Generated VSIX packages, ignored by git
├── .vscode-test.mjs     # VS Code integration test CLI configuration
├── package.json         # VS Code extension manifest
├── esbuild.mjs          # Extension and webview build script
└── AGENTS.md            # Agent/project working instructions
```

## License

Apache License 2.0. See [LICENSE](LICENSE).
