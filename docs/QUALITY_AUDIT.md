# Quality Audit

This document is the consolidated audit view for feature coverage, repository hygiene, and test gaps in MalkDown Editor.

Use it with these files:

- `tests/README.md` for the automated test strategy and coverage gaps
- `tests/manual/README.md` for VS Code-only smoke steps
- `docs/SHOWCASE.md` for the source-of-truth feature fixture
- `docs/FEATURES.md` for roadmap status
- `docs/BUGS.md` for confirmed defects
- `docs/SECURITY.md` for security and privacy findings

## Audit Commands

Use these commands depending on how deep you need to go:

- `npm run audit`: safe default audit. Runs the same automated gate as `npm run verify`.
- `npm run verify`: typecheck, production build, unit suite, and security/privacy sweep.
- `npm run test:integration:doctor`: checks whether this machine can launch a VS Code executable needed for integration diagnostics.
- `npm run test:integration`: runs the `.vscode-test.mjs` integration configuration through `@vscode/test-cli`.
- `npm run audit:full`: runs `verify`, then the integration doctor, and then the live integration smoke suite.

Recommended usage:

1. Run `npm run audit` before handoff for normal source changes.
2. Run `npm run test:integration:doctor` before spending time debugging machine-level launch failures.
3. Run `npm run audit:full` when you want the repo audit plus integration smoke in one command.

## Current Audit Summary

Current state as of 2026-06-26:

- Fast unit and security checks are in place and `npm run audit` is green.
- The showcase smoke fixture is now synchronized with `docs/SHOWCASE.md` and protected by tests.
- Settings, package metadata, shared protocol wiring, and major Mermaid preview regressions have automated coverage.
- The largest remaining quality gap is deeper real VS Code integration coverage for runtime UI behavior inside the live webview.

## Current Abnormalities

These are not necessarily bugs, but they are quality risks or areas where the repo is less verified than it looks:

- A minimal Extension Development Host smoke suite now exists, but it covers only custom-editor open or close and read-only state smoke paths. Most deeper behavior is still source-level, fixture-level, or helper-level.
- `tests/fixtures/test.md` is a strong smoke fixture, but it does not prove every feature renders and behaves correctly inside the live custom editor.
- Visual behavior such as hover layout, lightbox motion, drag behavior, clipboard writes, and focus order still depends on manual verification.
- Mermaid coverage is good for wiring and regression protection, but not yet for live browser-level rendering assertions in VS Code.
- Integration failures need to be separated between machine launch diagnostics and test-host/runtime failures. Use `npm run test:integration:doctor` first when the host cannot launch at all.

## Audit Criteria

A change is in a good audited state when all of these are true:

- `npm run audit` passes.
- Changed settings, commands, protocol fields, or docs are covered by the fastest useful automated test.
- `docs/SHOWCASE.md` and `tests/fixtures/test.md` stay synchronized when showcase-visible behavior changes.
- Manual-only behavior is called out in `tests/manual/README.md`, `docs/BUGS.md`, or this file.
- VS Code host or live webview changes also get `test:integration` attention when the machine can launch the suite.

## Feature Coverage Audit

### Showcase Sections

| Showcase Area | Automated Coverage | Manual Coverage | Main Gap |
|---|---|---|---|
| 1. WYSIWYG Editing | Fixture structure, parser, protocol smoke, integration smoke for open or close | Yes | Real editor restore and richer runtime assertions |
| 2. Text Formatting | Limited source and fixture coverage | Yes | Live toolbar behavior and round-trip fidelity |
| 3. Date & Time Tools | Settings and parser-level checks | Partial | End-to-end slash menu and command insertion |
| 4. Slash Menu | Indirect only | Yes | Real keyboard navigation and acceptance flow |
| 5. Lists | Fixture smoke only | Light | Live editing/regression coverage |
| 6. Read-Only Mode | Source-level coverage plus integration smoke for toggle flow | Yes | Full interaction lockout in the live webview |
| 7. Tables | Settings and source-level checks | Yes | Real toolbar, context menu, and slash actions |
| 8. Math and LaTeX | Fixture smoke only | Yes | Rendering and edit behavior |
| 9. Code Blocks and Mermaid | Strong source/regression coverage | Yes | Live webview rendering assertions |
| 10. Attachments | Strong helper/protocol/settings coverage | Yes | Full upload/undo/fallback workflows |
| 11. Image Lightbox | Limited source-level coverage | Yes | Runtime pointer, zoom, and close behavior |
| 12. Keyboard Shortcuts | Fixture/manual only | Yes | Real command/keybinding integration |

### Cross-Cutting Areas

| Area | Current Strength | Main Risk |
|---|---|---|
| Package/manifest consistency | Strong | Low |
| Settings taxonomy and docs | Strong | Low |
| Security/privacy repo sweep | Strong for static checks | Runtime validation still missing |
| Protocol message coverage | Good | No runtime schema validation yet |
| Showcase fixture synchronization | Strong | Drift if source-of-truth changes without review |

## Audit Workflow

When adding or changing a feature:

1. Update `docs/SHOWCASE.md` if the feature should appear in the smoke document.
2. Sync `tests/fixtures/test.md` with the showcase source of truth.
3. Add or update the fastest useful automated test first.
4. Update `tests/manual/README.md` if real VS Code behavior still needs a smoke step.
5. Update `docs/BUGS.md` for known failures or `docs/FEATURES.md` for planned work.
6. Update this audit if the coverage status or main gap changes materially.
7. Re-run `npm run audit`, and run the integration doctor or full integration lane when relevant.

## Suggested Next Test Layer

The next meaningful improvement is expanding the new `tests/integration/` layer built on `@vscode/test-cli`.

Current integration smoke covers:

- Open `tests/fixtures/test.md` in an Extension Development Host.
- Switch to MalkDown Editor and confirm the custom editor tab becomes active.
- Toggle read-only mode on and off through the public commands.
- Toggle back to the raw Markdown editor.

Next targets:

- Assert startup success using webview or output-channel signals such as `editorMounted`.
- Verify one Mermaid block renders in the live webview.
- Verify one attachment image exposes hover controls.
- Verify read-only mode blocks editing interactions inside the webview, not just in host state.

## File Audit Checklist

Use this checklist when doing a repo audit or reviewing a large change:

- `package.json`: commands, settings, activation events, custom editor registration
- `.vscode-test.mjs`: integration CLI configuration drift
- `src/shared/protocol.ts`: message contract drift
- `src/provider.ts`: host-side message handling and settings propagation
- `src/webview/index.ts`: live runtime complexity, observers, UI state, Mermaid behavior
- `docs/SHOWCASE.md` and `tests/fixtures/test.md`: smoke fixture sync
- `docs/SETTINGS.md` and `docs/SETTINGS_TAXONOMY.json`: settings drift
- `docs/SECURITY.md`: runtime hardening backlog
- `tests/README.md` and `tests/manual/README.md`: stated coverage versus reality
