// Visual harness for the panel and dashboard: renders the real UI module with
// an in-memory store. Run `node test/harness/serve.mjs` and open the printed URL.
// Fixture rows are test data and never ship in the extension.
import { normalizeAssetList } from '../../src/lib/normalize.js';
import { createUi } from '../../src/frame/ui.js';

const gameAssets = Array.from({ length: 12 }, (_, i) => ({
  assetId: String(9000000000000000000n + BigInt(i)),
  servingUrl: '',
  assetDefinition: {
    id: `fixture_${i}`,
    name: `Fixture ${i + 1}`,
    usage: `Fixture usage ${i + 1}`,
    prompt: `Fixture look ${i + 1}`,
    artStyleV2: i % 2 ? 'ART_STYLE_COMICS' : 'ART_STYLE_THREE_D_CARTOON',
    mediaTypeV2: i % 3 ? 'MEDIA_TYPE_V2_SPRITESHEET' : 'MEDIA_TYPE_V2_IMAGE_BACKGROUND',
  },
  variants: [{ variantId: `a${i}` }, { variantId: `b${i}` }],
}));

const subscribers = new Set();
const state = { gameId: '3924644472818591936', assets: normalizeAssetList({ gameAssets }), log: [], notifications: [], rpcSeen: {} };
const store = {
  state,
  log(text, level = 'info') {
    state.log.push({ at: new Date().toISOString(), level, text });
    subscribers.forEach((fn) => fn('log', state));
  },
  subscribe(fn) {
    subscribers.add(fn);
    return () => subscribers.delete(fn);
  },
};
const api = { refreshAssets: async () => state.assets, exportAssets: async () => ({ count: state.assets.length }), historyMarkdown: async () => '' };
const runner = { running: false, current: null, run: async () => ({ steps: [] }), stop() {} };
const ui = createUi({ store, api, runner, announce() {} });
store.log('Harness loaded');
if (location.hash === '#dashboard') ui.openDashboard();
