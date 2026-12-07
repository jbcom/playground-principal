import { PARENT_ORIGIN, isNotification, isOwnMessageId, isRequest, isResponse, makeRequest } from '../lib/rpc.js';

// Must run at document_start, before the editor bundle reads `window.parent`.
// `parent` is [Replaceable] on Window, so redefining it lets us see every RPC
// request the editor sends, which is the only way to pair a response (keyed by
// messageId alone) with its method. Everything is forwarded unchanged.
export function installBridge() {
  const realParent = window.parent;
  if (!realParent || realParent === window) return null;

  const listeners = new Set();
  const inflight = new Map();
  const own = new Map();

  const emit = (event) => {
    for (const listener of listeners) {
      try {
        listener(event);
      } catch (error) {
        console.error('[playground-principal] listener failed', error);
      }
    }
  };

  function forwardPost(...args) {
    try {
      const message = args[0];
      if (isRequest(message)) {
        inflight.set(message.messageId, { type: message.type, payload: message.payload, at: Date.now() });
        emit({ kind: 'request', type: message.type, payload: message.payload, own: false });
      }
    } catch (error) {
      console.error('[playground-principal] request capture failed', error);
    }
    return realParent.postMessage(...args);
  }

  const parentView = new Proxy(
    {},
    {
      get(_target, key) {
        if (key === 'postMessage') return forwardPost;
        const value = realParent[key];
        return typeof value === 'function' ? value.bind(realParent) : value;
      },
      has(_target, key) {
        return key in realParent;
      },
    },
  );

  // Keep [Replaceable] semantics: an assignment replaces the property, as it would natively.
  Object.defineProperty(window, 'parent', {
    configurable: true,
    enumerable: true,
    get: () => parentView,
    set: (value) => Object.defineProperty(window, 'parent', { value, writable: true, configurable: true, enumerable: true }),
  });

  window.addEventListener(
    'message',
    (event) => {
      if (event.source !== realParent || event.origin !== PARENT_ORIGIN) return;
      const data = event.data;
      if (data && typeof data === 'object' && data.__pp) {
        event.stopImmediatePropagation();
        emit({ kind: 'command', command: data.__pp });
        return;
      }
      if (isResponse(data)) {
        if (isOwnMessageId(data.messageId)) {
          event.stopImmediatePropagation();
          const waiter = own.get(data.messageId);
          if (!waiter) return;
          own.delete(data.messageId);
          clearTimeout(waiter.timer);
          emit({ kind: 'response', type: waiter.type, request: waiter.payload, ok: !!data.success, payload: data.payload, error: data.error, own: true });
          if (data.success) waiter.resolve(data.payload);
          else waiter.reject(new Error(data.error || `${waiter.type} failed`));
          return;
        }
        const request = inflight.get(data.messageId);
        if (!request) return;
        inflight.delete(data.messageId);
        emit({ kind: 'response', type: request.type, request: request.payload, ok: !!data.success, payload: data.payload, error: data.error, own: false });
        return;
      }
      if (isNotification(data)) emit({ kind: 'notification', type: data.type, payload: data.payload });
    },
    true,
  );

  // Requests the editor never answered stay small: drop entries older than 5 minutes.
  setInterval(() => {
    const cutoff = Date.now() - 300000;
    for (const [id, request] of inflight) if (request.at < cutoff) inflight.delete(id);
  }, 60000);

  return {
    on(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    /** Sends one allowlisted read RPC through the same channel the editor uses. */
    request(type, payload, timeoutMs = 30000) {
      const message = makeRequest(type, payload);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          own.delete(message.messageId);
          reject(new Error(`${type} timed out`));
        }, timeoutMs);
        own.set(message.messageId, { type, payload, resolve, reject, timer });
        emit({ kind: 'request', type, payload, own: true });
        realParent.postMessage(message, PARENT_ORIGIN);
      });
    },
    /** Replies to the parent-frame shim. Never uses top-level messageId/type keys. */
    reply(body) {
      realParent.postMessage({ __pp: body }, PARENT_ORIGIN);
    },
  };
}
