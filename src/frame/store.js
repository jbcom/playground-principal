import { compactAsset, idString, normalizeAssetList } from '../lib/normalize.js';
import { db } from './db.js';

const LOG_LIMIT = 400;

// Live view of the project, fed by every RPC response the editor (or this
// extension) receives. Saves a snapshot whenever the asset list content changes.
export function createStore(bridge) {
  const state = {
    gameId: '',
    game: null,
    assets: [],
    assetsAt: '',
    rawAssetResponse: null,
    rpcSeen: {},
    notifications: [],
    log: [],
  };
  const subscribers = new Set();
  const changed = (what) => subscribers.forEach((fn) => fn(what, state));
  let lastSnapshotKey = '';

  const log = (text, level = 'info') => {
    state.log.push({ at: new Date().toISOString(), level, text });
    if (state.log.length > LOG_LIMIT) state.log.splice(0, state.log.length - LOG_LIMIT);
    changed('log');
  };

  const snapshotKey = (assets) => JSON.stringify(assets.map((a) => [a.assetId, a.name, a.usage, a.prompt, a.style, a.selectedVariantId, a.versions.length]));

  async function maybeSnapshot() {
    if (!state.gameId || !state.assets.length) return;
    const key = snapshotKey(state.assets);
    if (key === lastSnapshotKey) return;
    if (!lastSnapshotKey) {
      const previous = await db.snapshots(state.gameId).catch(() => []);
      const last = previous[previous.length - 1];
      lastSnapshotKey = last ? snapshotKey(last.assets) : '';
      if (key === lastSnapshotKey) return;
    }
    lastSnapshotKey = key;
    await db.addSnapshot({ gameId: state.gameId, at: state.assetsAt, assets: state.assets.map(compactAsset) }).catch((error) => log(`Could not save snapshot: ${error.message}`, 'error'));
  }

  bridge.on((event) => {
    if (event.kind === 'request') {
      const gameId = idString(event.payload?.gameId);
      if (gameId && gameId !== state.gameId) {
        state.gameId = gameId;
        lastSnapshotKey = '';
        changed('game');
      }
      return;
    }
    if (event.kind === 'notification') {
      state.notifications.push({ at: new Date().toISOString(), type: event.type, keys: event.payload && typeof event.payload === 'object' ? Object.keys(event.payload) : [] });
      if (state.notifications.length > LOG_LIMIT) state.notifications.shift();
      changed('notification');
      return;
    }
    if (event.kind !== 'response') return;
    state.rpcSeen[event.type] = (state.rpcSeen[event.type] || 0) + 1;
    if (!event.ok) return;
    if (event.type === 'ListGameAssetsUi' && Array.isArray(event.payload?.gameAssets)) {
      state.rawAssetResponse = event.payload;
      state.assets = normalizeAssetList(event.payload);
      state.assetsAt = new Date().toISOString();
      changed('assets');
      maybeSnapshot();
    } else if (event.type === 'GetGameUi' && event.payload?.game) {
      state.game = event.payload.game;
      changed('game');
    }
  });

  return {
    state,
    log,
    subscribe(fn) {
      subscribers.add(fn);
      return () => subscribers.delete(fn);
    },
  };
}
