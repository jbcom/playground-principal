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

  it('refuses renames onto a name that exists or that another entry uses', () => {
    const villain = [...assets, { name: 'Villain', assetId: '3', id: 'villain', usage: 'u', prompt: 'p' }];
    expect(planBatch(villain, [{ assetName: 'Hero', rename: 'villain', generate: false }, { assetName: 'Villain', prompt: 'x', generate: true }]).errors)
      .toEqual(['"Hero": the new name "villain" is already used']);
    expect(planBatch(assets, [{ assetName: 'Hero', rename: 'Sky', generate: false }, { assetName: 'Sky', rename: 'Hero', generate: false }]).errors).toHaveLength(2);
    expect(planBatch(assets, [{ assetName: 'Hero', rename: 'Moon', generate: false }, { assetName: 'Sky', rename: 'moon', generate: false }]).errors)
      .toEqual(['"Sky": the new name "moon" is already used']);
    expect(planBatch(assets, [{ assetName: 'Hero', rename: 'Hero Inked', generate: false }]).errors).toEqual([]);
  });

  it('validates and normalizes styles before anything runs', () => {
    expect(planBatch(assets, [{ assetName: 'Hero', style: 'Oil paint', prompt: 'x', generate: false }]).errors).toEqual(['"Hero": no style named "Oil paint"']);
    expect(planBatch(assets, [{ assetName: 'Hero', style: 'three d cartoon', generate: false }]).steps[0].style).toBe('3D Cartoon');
  });

  it('refuses assets whose name is not unique', () => {
    expect(planBatch([...assets, { name: 'Hero', assetId: '9' }], [{ assetName: 'Hero', generate: true }]).errors).toEqual(['"Hero" matches 2 assets']);
  });

  it('allows a save-only change on an asset missing usage', () => {
    expect(planBatch(assets, [{ assetName: 'Sky', usage: 'backdrop', generate: false }]).errors).toEqual([]);
  });
});
