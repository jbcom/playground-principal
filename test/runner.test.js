import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = [];
vi.mock('../src/frame/driver.js', () => ({
  openAsset: vi.fn(async (name) => calls.push(`open ${name}`)),
  renameOpenAsset: vi.fn(),
  fillOpenAsset: vi.fn(),
  readOpenAsset: vi.fn(() => ({})),
  blockingMessage: vi.fn(() => ''),
  generateOpenAsset: vi.fn(async () => {
    calls.push('generate');
    const error = new Error('Timed out waiting for generation to finish');
    error.afterPress = true;
    throw error;
  }),
}));
vi.mock('../src/frame/db.js', () => ({ db: { putRun: vi.fn(async () => 1) } }));

const { createRunner } = await import('../src/frame/runner.js');

describe('runner', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('halts after a generation that may still be running', async () => {
    const store = { state: { gameId: 'g', assets: [] }, log: vi.fn() };
    const runner = createRunner({ api: { refreshAssets: vi.fn() }, store });
    const record = await runner.run([
      { currentName: 'A', assetId: '1', generate: true },
      { currentName: 'B', assetId: '2', generate: true },
    ]);
    expect(calls).toEqual(['open A', 'generate']);
    expect(record.steps).toHaveLength(1);
    expect(record.steps[0]).toMatchObject({ assetName: 'A', assetId: '1', status: 'failed' });
    expect(record.steps[0].finishedAt).toEqual(expect.any(String));
    expect(runner.running).toBe(false);
  });

  it('fills again when the editor was still loading the old text', async () => {
    const driver = await import('../src/frame/driver.js');
    let reads = 0;
    driver.readOpenAsset.mockImplementation(() => {
      reads += 1;
      return reads === 1 ? { usage: 'old', prompt: 'old' } : { usage: 'u', prompt: 'p' };
    });
    driver.generateOpenAsset.mockImplementationOnce(async () => {});
    const assets = [{ assetId: '1', name: 'A', usage: 'u', prompt: 'p', versions: [{ variantId: 'v1' }] }];
    const store = { state: { gameId: 'g', assets }, log: vi.fn() };
    const api = { refreshAssets: vi.fn(async () => { assets[0] = { ...assets[0], versions: [{ variantId: 'v1' }, { variantId: 'v2' }] }; }) };
    vi.useFakeTimers();
    const pending = createRunner({ api, store }).run([{ currentName: 'A', assetId: '1', usage: 'u', prompt: 'p', generate: true }]);
    await vi.runAllTimersAsync();
    const record = await pending;
    vi.useRealTimers();
    expect(driver.fillOpenAsset).toHaveBeenCalledTimes(2);
    expect(record.steps[0]).toMatchObject({ status: 'generated', newVariantIds: ['v2'] });
    driver.readOpenAsset.mockImplementation(() => ({}));
    driver.fillOpenAsset.mockClear();
  });

  it('fails a step whose generation left no new version and reverted the text', async () => {
    const driver = await import('../src/frame/driver.js');
    driver.readOpenAsset.mockImplementation(() => ({ usage: 'u', prompt: 'p' }));
    driver.generateOpenAsset.mockImplementationOnce(async () => {});
    const assets = [{ assetId: '1', name: 'A', usage: 'old', prompt: 'old', versions: [{ variantId: 'v1' }] }];
    const store = { state: { gameId: 'g', assets }, log: vi.fn() };
    vi.useFakeTimers();
    const pending = createRunner({ api: { refreshAssets: vi.fn() }, store })
      .run([{ currentName: 'A', assetId: '1', usage: 'u', prompt: 'p', generate: true }]);
    await vi.runAllTimersAsync();
    const record = await pending;
    vi.useRealTimers();
    expect(record.steps[0]).toMatchObject({ status: 'failed' });
    expect(store.log).toHaveBeenCalledWith(expect.stringMatching(/probably refused/), expect.anything());
    driver.readOpenAsset.mockImplementation(() => ({}));
  });
});
