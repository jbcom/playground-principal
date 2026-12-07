// The gamegen editor iframe has no network of its own. Its RpcManager posts
// `{messageId, type, payload}` to `window.parent` (https://playground.google)
// and the parent answers with `{messageId, success, payload, error}` or pushes
// notifications shaped `{type, payload}`. See docs/protocol.md.

export const PARENT_ORIGIN = 'https://playground.google';
export const FRAME_ORIGIN = 'https://gamegen.playground.google';

/** Methods this extension may send itself. All are reads the editor already makes. */
export const READ_METHODS = Object.freeze([
  'ListGameAssetsUi',
  'GetGameUi',
  'ListGameChatMessagesUi',
  'ListGameVersionsUi',
]);

/**
 * Methods that change or destroy state. The extension never sends these; writes
 * happen only by driving the editor's own controls.
 */
export const NEVER_SEND = Object.freeze([
  'DeleteGameAssetUi',
  'ChooseGameAssetUi',
  'RevertUi',
  'UpdateGameVisibilityUi',
  'CreateGameAssetUi',
  'UpdateGameAssetUi',
  'GenerateFreestyleAssetsUi',
  'CallAgentUi',
  'CallGameGenerationAgentUi',
]);

const ID_PREFIX = 'pp-';
let counter = 0;

export function isOwnMessageId(id) {
  return typeof id === 'string' && id.startsWith(ID_PREFIX);
}

/** Builds a request envelope, refusing anything outside the read allowlist. */
export function makeRequest(type, payload) {
  if (!READ_METHODS.includes(type)) {
    throw new Error(`Refusing to send ${type}: only read methods are allowed`);
  }
  counter += 1;
  const messageId = `${ID_PREFIX}${Date.now().toString(36)}-${counter}`;
  return { messageId, type, payload };
}

export function isRequest(data) {
  return !!data && typeof data === 'object' && typeof data.messageId === 'string' && typeof data.type === 'string';
}

export function isResponse(data) {
  return !!data && typeof data === 'object' && typeof data.messageId === 'string' && data.type === undefined;
}

export function isNotification(data) {
  return !!data && typeof data === 'object' && data.messageId === undefined && data.type !== undefined && !('__pp' in data);
}
