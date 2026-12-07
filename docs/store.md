# Chrome Web Store readiness

## Listing

- **Name:** Playground Principal
- **Summary (132 characters max):** Unofficial asset dashboard, batch regeneration and history export for your own Google Playground projects.
- **Category:** Developer Tools
- **Single purpose:** Manage the assets of the Google Playground project you have open: view and edit them in one table, regenerate them in a paced batch, and export them and their history.
- **Description:** The opening section of the README, from "What it does" through "Agent API", with the affiliation disclaimer first.
- **Icon:** `dist/extension/icons/128.png`, produced by the build.
- **Screenshots:** 1280×800 captures of the panel and the dashboard on the owner's project, taken before submission. They show real assets only.

## Permissions justification

| Item | Why |
| --- | --- |
| Content script on `https://gamegen.playground.google/*` (all frames, main world, document_start) | The editor runs in this frame. The extension must observe its RPC messages before the editor starts, and drive its own fields and buttons. |
| Content script on `https://playground.google/*` (main world) | Exposes the `window.playgroundPrincipal` API to scripts on the Playground page and relays to the editor frame. |

No `permissions` or `host_permissions` entries, no remote code, no background worker.

## Data use disclosures

The extension collects nothing and sends nothing anywhere. Drafts, snapshots and run logs stay in the browser's IndexedDB for the `gamegen.playground.google` origin. Exports go only to files the user downloads. See [PRIVACY.md](../PRIVACY.md).

## Policy checks (2026-12-07)

- No impersonation: the name and icon carry no Google marks, and the listing and README state that the extension is unofficial.
- No circumvention: generation goes through the editor's own button, one asset at a time, and halts on limit dialogs. Prompts, labels and safety behaviour are untouched.
- Minimum permissions: two content-script matches only.
- Before submitting, re-read the Playground Terms of Service and the Chrome Web Store program policies for changes.

## Owner steps

1. Run `npm run package`.
2. Pay for and sign in to a Chrome Web Store developer account. This is the owner's step: it has a fee and needs the owner's identity.
3. Upload the zip, fill in the listing above, add the screenshots, set the privacy-policy URL to the `PRIVACY.md` blob URL on GitHub, and submit.
