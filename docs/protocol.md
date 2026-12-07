# Playground editor protocol notes

Findings from 2026-12-07 against `gamegen.playground.google` bundle `assets/index-1kleWdQ5.js` and a live project. Playground ships often, so treat these as observations to re-check, not a contract.

## Frames

- The page `https://playground.google/create/<projectId>` hosts one iframe, `src="https://gamegen.playground.google/"`, with no `sandbox` attribute. It fills the whole editor: chat, asset library and game preview.
- The project id is not in the iframe URL. The parent tells the iframe which game to show.
- Opening `https://gamegen.playground.google/` in a tab redirects to `playground.google`, so the editor only works framed.

## Transport: postMessage RPC, not fetch

The iframe bundle contains no backend URLs, `batchexecute` or `$rpc` calls. Wrapping `fetch`/`XMLHttpRequest` in the iframe would capture nothing useful. Its `RpcManager` class:

- **Request** (iframe → parent): `window.parent.postMessage({ messageId, type, payload }, targetOrigin)`, where `type` is the method name and `targetOrigin` is `location.ancestorOrigins[0]` (`https://playground.google`).
- **Response** (parent → iframe): `{ messageId, success, payload, error }`, with no `type` key.
- **Notification** (parent → iframe): `{ type, payload }`, with no `messageId`.
- Default timeout 20 s, with two retries on "Error code = 103" or "Incomplete XSS header".
- Origin checks only: messages must come from a trusted Playground origin.

The parent page runs the backend calls (`/_/PlaygroundUi/data/batchexecute` and others). Those are not visible from the iframe, and wrapping the parent's `XMLHttpRequest`/`fetch` did not capture the asset traffic either.

### Capturing it

`window.parent` is `[Replaceable]`. At `document_start` the extension replaces it with a proxy whose `postMessage` records `{messageId, type, payload}` and forwards the call unchanged. A capture-phase `message` listener pairs each response with its request by `messageId`. Replacing the parent's `iframe.contentWindow` getter instead broke the bridge handshake, so the extension does not do that.

### Methods (`uiServer.*` in the bundle)

Read, and sent by this extension: `ListGameAssetsUi {gameId}`, `GetGameUi {gameId, fetchDraftMetadata}`, `ListGameChatMessagesUi {gameId, pageSize, pageToken}`, `ListGameVersionsUi {gameId, pageSize: 15, pageToken}`.

Writes, never sent by this extension: `UpdateGameAssetUi`, `CreateGameAssetUi`, `DeleteGameAssetUi`, `ChooseGameAssetUi` (selects a version), `RevertUi`, `GenerateFreestyleAssetsUi`, `RefineAssetPromptUi`, `CallAgentUi`, `CallGameGenerationAgentUi`, `UpdateGameVisibilityUi` and the others.

Seen on load: `AppReadyUi`, `GetG1UserInfoUi`, `GetGameUi`, `SetNavbarVisibility`, `LogTelemetryUi`, `ServeGameUi`, `ListGameAssetsUi`, `FetchGameFiles`.

`gameId` is the project id from the page URL. It exceeds `Number.MAX_SAFE_INTEGER`, so it is always handled as a string.

## Asset record (`ListGameAssetsUi` → `gameAssets[]`)

From the bundle's mapping functions:

- `assetId`: the internal id (used by write RPCs)
- `assetDefinition`: `{ id, name, description, prompt, usage, artStyleV2, aspectRatio, mediaTypeV2, chromaKey, action, actions, customActions }`. The editor shows `prompt` (falling back to `description`) as "How will this look?".
- `servingUrl` / `imageUrl` / `url`: the current image
- `variants[]`: `{ variantId, servingUrl|imageUrl|url, metadata }` (the version strip), or `candidates[]` with `assetId` in older records

Checked live on 2026-12-07 (94 assets, 258 versions): each entry has exactly `assetId`, `imageUrl`, `servingUrl`, `selectedVariantId`, `variants[]` (`variantId`, `imageUrl`, `servingUrl`) and `assetDefinition` (`id`, `name`, `prompt`, `description`, `usage`, `aspectRatio`, `chromaKey`, `artStyleV2`, `mediaTypeV2`). The server sends `selectedVariantId` (`selectedBy: "server"`), and the URL match is only a fallback. The enums arrive as numbers:

- `mediaTypeV2`: 1 image, 2 spritesheet, 3 sound, 4 music, 5 image background, 6 image other, 7 character 3D, 8 model 3D
- `artStyleV2`: 1 pixel, 2 cartoon, 3 watercolor, 4 anime, 5 chibi, 6 fantasy, 7 cinematic, 8 comics, 9 claymation, 10 cozy wholesome, 11 gritty horror, 12 isometric sim, 13 hand sketched, 14 lo-fi crude, 15 modern vector, 16 cyberpunk neon, 17 low poly, 18 noir, 19 glassmorphism, 20 graffiti street, 21 3D cartoon, 22 photorealistic, 23 other
- `aspectRatio`: 1 1:1, 2 16:9, 3 9:16, 4 4:3, 5 3:2

`ListGameVersionsUi` returns `{ versions[], nextPageToken }`; versions carry `versionNumber`. `ListGameChatMessagesUi` returns `{ chatMessages[], nextPageToken }`.

## Editor DOM (English UI)

- The asset library opens from the "Manage assets" button. Each row's edit button has `title="Edit asset"`, and the name is a cell.
- The editor is a `role="dialog"` portal. Its sidebar items have `aria-label="Select asset: <name>"`.
- Name: `[data-testid="asset-name-display"]`. Renaming: `[aria-label="Edit Asset Name"]` → `[data-testid="asset-name-input"]` → `[aria-label="Save Asset Name"]`.
- Fields: a `<label>` "How will this be used?" and a `<label>` "How will this look?", each followed by a `<textarea>` in the same parent. These are React-controlled, so the extension sets values with the native setter and an `input` event.
- Style: a `<select>` whose first, hidden option is "Art style". Options: Pixelated, Cinematic, Comics, Anime, 3D Cartoon, Cartoon, Claymation, Cozy Wholesome, Gritty Horror, Isometric Sim, Hand Sketched, Lo-Fi Crude, Modern Vector, Cyberpunk Neon, Low Poly, Noir, Watercolor, Glassmorphism, Graffiti Street, Chibi, Fantasy, Photorealistic.
- Generate: a button labelled "Generate asset" (no image yet) or "Generate again", which reads "Generating..." while busy. It is disabled until both fields are non-empty. Separate buttons exist for "Generate all" and "Use this" (selects a variation), and the extension never presses them.
