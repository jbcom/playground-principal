import { newVariantIds } from '../lib/normalize.js';
import { db } from './db.js';
import { blockingMessage, fillOpenAsset, generateOpenAsset, openAsset, readOpenAsset, renameOpenAsset } from './driver.js';

const SETTLE_MS = 1500;
const FILL_ATTEMPTS = 3;
const VERSION_POLL_ATTEMPTS = 10;
const VERSION_POLL_MS = 3000;

const sleep = (ms, signal) => new Promise((resolve, reject) => {
  const timer = setTimeout(resolve, ms);
  signal?.addEventListener('abort', () => {
    clearTimeout(timer);
    reject(new Error('Stopped'));
  }, { once: true });
});

// Applies steps one at a time through the editor. Never selects or deletes a
// version: the new version is only recorded, and choosing it stays with you.
export function createRunner({ api, store }) {
  let controller = null;
  let current = null;

  const findAsset = (step) => store.state.assets.find((a) => a.assetId === step.assetId) || store.state.assets.find((a) => a.name === (step.rename || step.currentName));

  async function runStep(step, signal) {
    const before = findAsset(step);
    await openAsset(step.currentName, { signal });
    if (step.rename && step.rename !== step.currentName) {
      await renameOpenAsset(step.rename, { signal });
      store.log(`${step.currentName}: renamed to ${step.rename}`);
    }
    if (step.usage !== undefined || step.prompt !== undefined || step.style !== undefined) {
      const took = () => {
        const shown = readOpenAsset();
        return (step.usage === undefined || shown.usage === step.usage) && (step.prompt === undefined || shown.prompt === step.prompt);
      };
      // Right after switching assets the editor can still be loading the old text,
      // which overwrites a fill made too early; fill again once it has settled.
      for (let attempt = 0; attempt < FILL_ATTEMPTS; attempt += 1) {
        fillOpenAsset(step);
        await sleep(SETTLE_MS, signal);
        if (took()) break;
        if (attempt === FILL_ATTEMPTS - 1) throw new Error('The editor did not take the new text');
      }
    }
    if (!step.generate) {
      await api.refreshAssets();
      const after = findAsset(step);
      const persisted = after && (step.usage === undefined || after.usage === step.usage) && (step.prompt === undefined || after.prompt === step.prompt);
      return { status: persisted ? 'saved' : 'filled, not yet saved by Playground', newVariantIds: [] };
    }
    await generateOpenAsset({ signal });
    for (let attempt = 0; attempt < VERSION_POLL_ATTEMPTS; attempt += 1) {
      await api.refreshAssets();
      const fresh = newVariantIds(before, findAsset(step));
      if (fresh.length) return { status: 'generated', newVariantIds: fresh };
      await sleep(VERSION_POLL_MS, signal);
    }
    // Playground drops a run it refuses (for example a Code of Conduct refusal) after
    // the spinner ends, and reverts the asset's text, so no new version is a failure.
    const after = findAsset(step);
    const reverted = after && step.prompt !== undefined && after.prompt !== step.prompt;
    throw new Error(reverted
      ? 'No new version, and Playground reverted the look text: the prompt was probably refused'
      : `No new version appeared within ${(VERSION_POLL_ATTEMPTS * VERSION_POLL_MS) / 1000} s of generating`);
  }

  return {
    get running() {
      return !!controller;
    },
    get current() {
      return current;
    },
    async run(steps, { label = 'batch' } = {}) {
      if (controller) throw new Error('A run is already in progress');
      controller = new AbortController();
      const { signal } = controller;
      const record = { gameId: store.state.gameId, startedAt: new Date().toISOString(), label, steps: [] };
      record.key = await db.putRun(record);
      store.log(`Run started: ${steps.length} asset(s)`);
      try {
        for (const [index, step] of steps.entries()) {
          if (signal.aborted) break;
          current = { index, total: steps.length, assetName: step.currentName };
          store.log(`[${index + 1}/${steps.length}] ${step.currentName}`);
          const entry = { assetName: step.currentName, assetId: step.assetId, rename: step.rename, generate: step.generate, startedAt: new Date().toISOString(), newVariantIds: [] };
          let halt = false;
          try {
            Object.assign(entry, await runStep(step, signal));
            store.log(`${step.currentName}: ${entry.status}${entry.newVariantIds.length ? ` (${entry.newVariantIds.join(', ')})` : ''}`);
          } catch (error) {
            entry.status = signal.aborted ? 'stopped' : 'failed';
            entry.error = error.message;
            store.log(`${step.currentName}: ${error.message}`, 'error');
            const blocked = blockingMessage();
            if (error.afterPress || blocked) {
              halt = true;
              store.log(blocked
                ? 'Playground reported a limit or error. The run has halted.'
                : 'Generate was pressed and may still be running. The run has halted so two generations never overlap.', 'error');
            }
          }
          entry.finishedAt = new Date().toISOString();
          record.steps.push(entry);
          await db.putRun(record);
          if (halt) break;
        }
      } finally {
        record.finishedAt = new Date().toISOString();
        await db.putRun(record);
        store.log(signal.aborted ? 'Run stopped' : 'Run finished');
        controller = null;
        current = null;
      }
      return record;
    },
    stop() {
      controller?.abort();
    },
  };
}
