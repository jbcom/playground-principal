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
});
