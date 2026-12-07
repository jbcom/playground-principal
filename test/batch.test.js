import { describe, expect, it } from 'vitest';
import { parseBatch, planBatch, resolveAsset } from '../src/lib/batch.js';

const assets = [
  { name: 'Hero', assetId: '1', id: 'hero', usage: 'u', prompt: 'p' },
  { name: 'Sky', assetId: '2', id: 'sky', usage: '', prompt: 'blue' },
];

describe('parseBatch', () => {
  it('accepts an array and defaults generate to true', () => {
    const { entries, errors } = parseBatch(JSON.stringify([{ assetName: 'Hero', usage: 'new', prompt: 'look' }]));
    expect(errors).toEqual([]);
    expect(entries).toEqual([{ assetName: 'Hero', usage: 'new', prompt: 'look', generate: true }]);
  });

  it('accepts an entries object', () => {
    expect(parseBatch(JSON.stringify({ entries: [{ assetName: 'Hero', generate: true }] })).errors).toEqual([]);
  });

  it('reports bad input precisely', () => {
    expect(parseBatch('{').errors[0]).toMatch(/Not valid JSON/);
    expect(parseBatch('{}').errors[0]).toMatch(/Expected an array/);
    const { errors } = parseBatch(JSON.stringify([
      {},
      { assetName: 'A', usage: '' },
      { assetName: 'B', colour: 'x' },
      { assetName: 'C', generate: false },
      { assetName: 'a', generate: 'yes' },
    ]));
    expect(errors).toEqual([
      'Entry 1: "assetName" is required',
      'Entry 2: "usage" must be a non-empty string',
      'Entry 3: unknown field(s) colour',
      'Entry 4: nothing to do',
      'Entry 5: "a" appears more than once',
      'Entry 5: "generate" must be true or false',
    ]);
  });
});

describe('planBatch', () => {
  it('resolves names exactly, then case-insensitively', () => {
    expect(resolveAsset(assets, 'hero').asset.id).toBe('hero');
    expect(resolveAsset(assets, 'Moon').error).toMatch(/No asset/);
    expect(resolveAsset([...assets, { name: 'hero' }], 'HERO').error).toMatch(/matches 2/);
  });

  it('refuses to generate without both fields', () => {
    const { steps, errors } = planBatch(assets, [{ assetName: 'Sky', generate: true }, { assetName: 'Hero', prompt: 'x', generate: true }]);
    expect(errors).toEqual(['"Sky": generating needs both usage and prompt']);
    expect(steps).toEqual([{ assetName: 'Hero', prompt: 'x', generate: true, assetId: '1', id: 'hero', currentName: 'Hero' }]);
  });

  it('allows a save-only change on an asset missing usage', () => {
    expect(planBatch(assets, [{ assetName: 'Sky', usage: 'backdrop', generate: false }]).errors).toEqual([]);
  });
});
