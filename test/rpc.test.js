import { describe, expect, it } from 'vitest';
import { NEVER_SEND, READ_METHODS, isNotification, isOwnMessageId, isRequest, isResponse, makeRequest } from '../src/lib/rpc.js';

describe('rpc allowlist', () => {
  it('builds envelopes only for read methods', () => {
    for (const type of READ_METHODS) {
      const message = makeRequest(type, { gameId: '1' });
      expect(message.type).toBe(type);
      expect(isOwnMessageId(message.messageId)).toBe(true);
      expect(isRequest(message)).toBe(true);
    }
  });

  it('refuses every write or destructive method', () => {
    for (const type of NEVER_SEND) expect(() => makeRequest(type, {})).toThrow(/Refusing/);
    expect(() => makeRequest('SomethingNew', {})).toThrow(/Refusing/);
  });

  it('keeps the two lists disjoint', () => {
    expect(READ_METHODS.filter((m) => NEVER_SEND.includes(m))).toEqual([]);
  });

  it('issues unique message ids', () => {
    const ids = new Set(Array.from({ length: 50 }, () => makeRequest('GetGameUi', {}).messageId));
    expect(ids.size).toBe(50);
  });

  it('classifies envelopes the way the editor does', () => {
    expect(isResponse({ messageId: 'a', success: true, payload: {} })).toBe(true);
    expect(isResponse({ messageId: 'a', type: 'X' })).toBe(false);
    expect(isNotification({ type: 3, payload: {} })).toBe(true);
    expect(isNotification({ __pp: { event: 'ready' }, type: 'x' })).toBe(false);
    expect(isOwnMessageId('abc')).toBe(false);
  });
});
