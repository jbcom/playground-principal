# Playground Principal

An unofficial Chrome extension for people who build games in [Google Playground](https://playground.google). It adds a fast asset dashboard, a paced batch runner for regenerating assets, a development-history export, and a scripting API for coding agents. It works only inside your own signed-in Playground session.

**Not affiliated with, endorsed by or supported by Google.** "Playground" names the product this extension works with, not the extension's origin.

## What it does

- **Asset dashboard.** One table with every asset in the open project: image, name, type, usage text, look prompt, style and version count. You can edit name, usage, look and style in place. Edits stay as drafts in your browser until you press **Save** or **Generate** on a row, or **Save changed**, **Generate changed** or **Generate all** in the toolbar.
- **Batch runs.** Load a JSON file of changes. The extension applies them one asset at a time through the editor's own controls: it opens the asset, fills the fields, presses Generate again, waits for generation to finish and records the new version id. It never selects a version and never deletes anything. A run halts on any usage-limit or error dialog.
- **Export.** A JSON download of every asset (ids, name, type, usage, look prompt, style, aspect ratio, every version with its image URL, the selected version, and the raw record the editor received).
- **Development record.** **Export history** writes Markdown with the chat history, game versions, a diff of asset changes between snapshots, batch-run results, and every current prompt. The extension saves a snapshot each time the editor loads a changed asset list, so the record builds up as you work.
- **Agent API.** Scripts in the Playground page (for example an agent's `javascript_tool` in Claude in Chrome) can call `window.playgroundPrincipal`. See [Agent API](#agent-api).

## Install

### Unpacked, from source

```bash
git clone https://github.com/jbcom/playground-principal
cd playground-principal
npm install
npm run build
```

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose `dist/extension`.
3. Open or reload your project at `https://playground.google/create/<projectId>`. A **Playground Principal** panel appears in the lower right of the editor.

After pulling changes, run `npm run build` again and press the reload icon on the extension's card.

### Chrome Web Store

The store build is `npm run package`, which writes `dist/playground-principal-<version>.zip`. [docs/store.md](docs/store.md) covers listing text, permissions and the policy review. Submitting needs the owner's Chrome Web Store developer account.

## Using it

- **Dashboard.** Opens the table. **Refresh** reloads the asset list from Playground. **Changed only** filters to rows with drafts. Drafts survive a reload.
- **Export.** Downloads the asset JSON and also posts it to the Playground page as a `playground-principal` event.
- **Load batch / Run / Stop.** Load a `.json` file (or paste JSON into the box), check the log for validation errors, then press **Run**. **Stop** finishes the current wait and halts the run.

Generation spends your Playground quota, and **Generate all** asks before it starts. Runs go one asset at a time, so keep the Playground tab in the foreground while a long run is going.

### Batch format

An array of entries, or `{ "entries": [...] }`:

| Field | Required | Meaning |
| --- | --- | --- |
| `assetName` | yes | The asset's current name: an exact match, else a unique case-insensitive one |
| `usage` | no | New "How will this be used?" text |
| `prompt` | no | New "How will this look?" text |
| `style` | no | An art style from the editor's menu, such as `Comics` |
| `rename` | no | A new name, up to 120 characters |
| `generate` | no | `true` (default) presses Generate again after filling; `false` saves the edits only |

The whole batch is validated against the current asset list before anything runs. Unknown fields, duplicate names, missing assets and generating without both usage and look are all rejected.

## Agent API

The extension defines `window.playgroundPrincipal` on `playground.google` pages. Every call returns a promise:

| Call | Result |
| --- | --- |
| `status()` | game id, asset count, run state, RPC methods seen |
| `export({ refresh = true, includeRaw = true })` | `{ gameId, exportedAt, count, assets }` |
| `history()` | the development record as Markdown |
| `plan(batch)` | `{ steps, errors }` without running anything |
| `run(batch)` | runs the batch and resolves with the run record |
| `stop()` | halts a run |
| `dashboard()` | opens the dashboard |
| `log()` | recent panel log lines |

`batch` is an array or JSON string in the format above. The page also receives `playground-principal` `CustomEvent`s on `window` (`ready`, `export`).

## How it works

The Playground editor runs in a cross-origin iframe (`https://gamegen.playground.google/`), and that frame makes no network calls of its own. It sends RPCs to the parent page with `postMessage`, and the parent calls Google's backend. The extension runs in the iframe at `document_start`, observes those RPCs, and sends a small set of read-only RPCs the editor already uses. Every change goes through the editor's own buttons and fields. [docs/protocol.md](docs/protocol.md) has the details and what was found.

What it never does:

- send any write or delete RPC itself (`UpdateGameAssetUi`, `DeleteGameAssetUi`, `ChooseGameAssetUi` and the others are refused in code, and a test enforces it);
- select, delete or revert a version or an asset;
- read, store or send credentials or cookies;
- contact any server other than the Playground page it runs in.

## Terms and policy review

Reviewed on 2026-12-07. Re-check before each store submission.

- The [Playground Terms of Service](https://playground.google/terms) govern content: no third-party IP without permission, no removing AI-generation labels or watermarks, and no bypassing safety filters. They contain no clause on browser extensions or automation. The extension leaves prompts, labels and filters as they are.
- The Google Terms of Service and the [Generative AI Prohibited Use Policy](https://policies.google.com/terms/generative-ai/use-policy) forbid abusing, disrupting or interfering with Google services, and circumventing safety filters. The extension acts only in the user's own session, through the editor's own UI, one generation at a time, and stops at any limit dialog.
- Chrome Web Store program policies: a single purpose (managing your own Playground project), no remote code, no data collection, minimal permissions (two content-script matches, no other permissions), and a disclaimer of affiliation. See [docs/store.md](docs/store.md).

## Development

```bash
npm install
npm test            # vitest: logic, RPC allowlist, DOM driver, copy guard
npm run build       # dist/extension
node test/harness/serve.mjs   # renders the panel and dashboard with fixture data
```

The DOM driver depends on the English editor UI, through labels such as "How will this look?". When Playground changes its editor, update `src/frame/driver.js` and `docs/protocol.md` together.

## License

[MIT](LICENSE)
