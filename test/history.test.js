import { describe, expect, it } from 'vitest';
import { buildHistoryMarkdown, diffSnapshots, timeOf } from '../src/lib/history.js';

const asset = (over = {}) => ({ assetId: '1', name: 'Hero', usage: 'u', prompt: 'p', style: 'comics', versions: [{ variantId: 'v1' }], selectedVariantId: 'v1', imageUrl: '', type: 'image', ...over });

describe('history', () => {
  it('formats proto and numeric times', () => {
    expect(timeOf({ seconds: '0' })).toBe('1970-01-01T00:00:00.000Z');
    expect(timeOf(1)).toBe('1970-01-01T00:00:01.000Z');
    expect(timeOf('nonsense')).toBe('');
  });

  it('diffs snapshots by field, version and selection', () => {
    const before = { assets: [asset(), asset({ assetId: '2', name: 'Old' })] };
    const after = { assets: [asset({ prompt: 'p2', versions: [{ variantId: 'v1' }, { variantId: 'v2' }], selectedVariantId: 'v2' }), asset({ assetId: '3', name: 'New' })] };
    expect(diffSnapshots(before, after)).toEqual([
      { name: 'Hero', kind: 'changed', fields: [{ field: 'prompt', from: 'p', to: 'p2' }], addedVersions: ['v2'], selectedVariantId: 'v2' },
      { name: 'New', kind: 'added', fields: [] },
      { name: 'Old', kind: 'removed', fields: [] },
    ]);
  });

  it('builds a record with every section', () => {
    const markdown = buildHistoryMarkdown({
      game: { title: 'Fist' },
      gameId: '3924644472818591936',
      chatMessages: [
        { role: 2, text: 'inked it', gameDesignDocument: '{}', createdTime: '1970-01-01T00:00:30Z' },
        { role: 1, text: 'make it inked', createdTime: { seconds: 10 } },
        { role: 2, gamePublishedInfo: { versionNumber: 4, gameTitle: 'Fist' }, createdTime: '1970-01-01T00:00:40Z' },
        { role: 'model', content: { unknown: 1 } },
      ],
      versions: [{ versionNumber: 3, createdTime: '1970-01-01T00:00:20Z' }],
      snapshots: [{ at: 't1', assets: [asset()] }, { at: 't2', assets: [asset({ usage: 'u2' })] }],
      runs: [{ startedAt: 't3', steps: [{ assetName: 'Hero', status: 'generated', newVariantIds: ['v9'] }] }],
      assets: [asset()],
      exportedAt: 'now',
    });
    expect(markdown).toContain('# Fist: development record');
    expect(markdown).toContain('`3924644472818591936`');
    expect(markdown).toContain('### user · 1970-01-01T00:00:10.000Z');
    expect(markdown).toContain('> make it inked');
    expect(markdown).toContain('"unknown": 1');
    expect(markdown.indexOf('make it inked')).toBeLessThan(markdown.indexOf('inked it'));
    expect(markdown).toContain('### agent · 1970-01-01T00:00:30.000Z');
    expect(markdown).toContain('_Updated the game design document._');
    expect(markdown).toContain('_Published version 4 as "Fist"._');
    expect(markdown).toContain('- v3 · 1970-01-01T00:00:20.000Z');
    expect(markdown).toContain('### t1 → t2');
    expect(markdown).toContain('- Hero: generated → `v9`');
    expect(markdown).not.toMatch(/\n{3}/);
  });
});
