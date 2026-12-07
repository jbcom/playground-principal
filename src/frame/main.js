import { parseBatch, planBatch } from '../lib/batch.js';
import { PARENT_ORIGIN } from '../lib/rpc.js';
import { createApi } from './api.js';
import { installBridge } from './bridge.js';
import { createRunner } from './runner.js';
import { createStore } from './store.js';
import { createUi } from './ui.js';

// Only the editor frame whose direct parent is the Playground page.
const directParent = window.location.ancestorOrigins?.[0];
const bridge = directParent === PARENT_ORIGIN && !window.__playgroundPrincipal ? installBridge() : null;

if (bridge) {
  window.__playgroundPrincipal = true;
  const store = createStore(bridge);
  const api = createApi(bridge, store);
  const runner = createRunner({ api, store });
  const announce = (body) => bridge.reply(body);
  const ui = createUi({ store, api, runner, announce });

  const commands = {
    status: () => ({
      gameId: store.state.gameId,
      assetCount: store.state.assets.length,
      assetsAt: store.state.assetsAt,
      running: runner.running,
      current: runner.current,
      rpcSeen: store.state.rpcSeen,
      notifications: store.state.notifications.slice(-50),
    }),
    export: (args = {}) => api.exportAssets(args),
    history: () => api.historyMarkdown(),
    log: () => store.state.log.slice(-200),
    plan: ({ batch }) => {
      const { entries, errors } = parseBatch(typeof batch === 'string' ? batch : JSON.stringify(batch));
      if (errors.length) return { steps: [], errors };
      return planBatch(store.state.assets, entries);
    },
    run: async ({ batch }) => {
      const { entries, errors } = parseBatch(typeof batch === 'string' ? batch : JSON.stringify(batch));
      if (errors.length) throw new Error(errors.join('; '));
      if (!store.state.assets.length) await api.refreshAssets();
      const plan = planBatch(store.state.assets, entries);
      if (plan.errors.length) throw new Error(plan.errors.join('; '));
      return runner.run(plan.steps, { label: 'agent' });
    },
    stop: () => {
      runner.stop();
      return { stopping: runner.running };
    },
    dashboard: () => {
      ui.openDashboard();
      return { open: true };
    },
  };

  bridge.on(async (event) => {
    if (event.kind !== 'command') return;
    const { id, op, args } = event.command || {};
    if (typeof id !== 'string' || !Object.hasOwn(commands, op)) return;
    try {
      bridge.reply({ id, ok: true, result: await commands[op](args) });
    } catch (error) {
      bridge.reply({ id, ok: false, error: error.message });
    }
  });

  bridge.reply({ event: 'ready' });
}
