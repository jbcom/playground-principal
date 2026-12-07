import { FRAME_ORIGIN } from '../lib/rpc.js';

// Runs in the Playground page (top frame). Gives agents that can only script
// the top frame a direct API into the editor iframe:
//   await playgroundPrincipal.export()          every asset, with prompts and versions
//   await playgroundPrincipal.history()         development record as Markdown
//   await playgroundPrincipal.status()
//   await playgroundPrincipal.plan(batch)       validate a batch without running it
//   await playgroundPrincipal.run(batch)        apply a batch, one asset at a time
//   await playgroundPrincipal.stop()
const pending = new Map();
const events = [];
let counter = 0;

function editorWindow() {
  const frame = [...document.querySelectorAll('iframe')].find((f) => {
    try {
      return new URL(f.src).origin === FRAME_ORIGIN;
    } catch {
      return false;
    }
  });
  return frame?.contentWindow || null;
}

window.addEventListener(
  'message',
  (event) => {
    if (event.origin !== FRAME_ORIGIN || !event.data || typeof event.data !== 'object' || !event.data.__pp) return;
    if (event.source !== editorWindow()) return;
    event.stopImmediatePropagation();
    const body = event.data.__pp;
    if (body.id && pending.has(body.id)) {
      const { resolve, reject, timer } = pending.get(body.id);
      pending.delete(body.id);
      clearTimeout(timer);
      if (body.ok) resolve(body.result);
      else reject(new Error(body.error));
      return;
    }
    if (body.event) {
      if (body.event === 'ready') {
        // A fresh editor frame never answers calls made to the old one.
        for (const [id, waiter] of pending) {
          pending.delete(id);
          clearTimeout(waiter.timer);
          waiter.reject(new Error('The editor frame reloaded before answering'));
        }
      }
      events.push({ at: new Date().toISOString(), event: body.event });
      if (events.length > 50) events.shift();
      if (body.event === 'export') api.lastExport = body.data;
      window.dispatchEvent(new CustomEvent('playground-principal', { detail: body }));
    }
  },
  true,
);

// `run` lasts as long as the batch; history pages through chat and versions.
const TIMEOUTS = { run: 0, history: 300000 };
const DEFAULT_TIMEOUT = 60000;

function call(op, args) {
  const target = editorWindow();
  if (!target) return Promise.reject(new Error('The Playground editor frame is not on this page'));
  counter += 1;
  // Distinct from the frame's `pp-` RPC ids; these only ever travel inside `__pp`.
  const id = `ppt-${Date.now().toString(36)}-${counter}`;
  return new Promise((resolve, reject) => {
    const limit = TIMEOUTS[op] ?? DEFAULT_TIMEOUT;
    const timer = limit
      ? setTimeout(() => {
        pending.delete(id);
        reject(new Error(`${op} got no answer from the editor frame in ${limit / 1000} s; is the extension active there?`));
      }, limit)
      : 0;
    pending.set(id, { resolve, reject, timer });
    target.postMessage({ __pp: { id, op, args } }, FRAME_ORIGIN);
  });
}

const api = {
  lastExport: null,
  events,
  status: () => call('status'),
  export: (options = {}) => call('export', options),
  history: () => call('history'),
  log: () => call('log'),
  plan: (batch) => call('plan', { batch }),
  run: (batch) => call('run', { batch }),
  stop: () => call('stop'),
  dashboard: () => call('dashboard'),
};

Object.defineProperty(window, 'playgroundPrincipal', { value: api, configurable: false, writable: false });
