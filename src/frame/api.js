import { buildHistoryMarkdown } from '../lib/history.js';
import { compactAsset } from '../lib/normalize.js';
import { db } from './db.js';

const PAGE_LIMIT = 200;

// Read-only project access built on the editor's own RPC channel.
export function createApi(bridge, store) {
  const { state } = store;

  function requireGame() {
    if (!state.gameId) throw new Error('No project is open in the editor yet');
    return state.gameId;
  }

  async function paged(type, listKey, pageSize) {
    const gameId = requireGame();
    const items = [];
    let pageToken = '';
    for (let page = 0; page < PAGE_LIMIT; page += 1) {
      const response = await bridge.request(type, { gameId, pageSize, pageToken });
      items.push(...(response?.[listKey] || []));
      pageToken = response?.nextPageToken || '';
      if (!pageToken) return items;
    }
    throw new Error(`${type} returned more than ${PAGE_LIMIT} pages`);
  }

  const api = {
    async refreshAssets() {
      const gameId = requireGame();
      await bridge.request('ListGameAssetsUi', { gameId });
      return state.assets;
    },
    async fetchGame() {
      const gameId = requireGame();
      const response = await bridge.request('GetGameUi', { gameId, fetchDraftMetadata: true });
      return response?.game || null;
    },
    fetchChat: () => paged('ListGameChatMessagesUi', 'chatMessages', 50),
    fetchVersions: () => paged('ListGameVersionsUi', 'versions', 15),

    /** Every asset with prompts, style, versions and image URLs. */
    async exportAssets({ refresh = true, includeRaw = true } = {}) {
      if (refresh || !state.assets.length) await api.refreshAssets();
      return {
        gameId: state.gameId,
        exportedAt: new Date().toISOString(),
        count: state.assets.length,
        assets: includeRaw ? state.assets : state.assets.map(compactAsset),
      };
    },

    async historyMarkdown() {
      const gameId = requireGame();
      const [game, chatMessages, versions] = await Promise.all([api.fetchGame(), api.fetchChat(), api.fetchVersions()]);
      await api.refreshAssets();
      const [snapshots, runs] = await Promise.all([db.snapshots(gameId), db.runs(gameId)]);
      return buildHistoryMarkdown({
        game,
        gameId,
        chatMessages,
        versions,
        snapshots,
        runs,
        assets: state.assets,
        exportedAt: new Date().toISOString(),
      });
    },
  };
  return api;
}
