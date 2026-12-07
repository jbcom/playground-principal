import { describe, expect, it } from 'vitest';
import { compactAsset, enumLabel, idString, newVariantIds, normalizeAsset, normalizeAssetList } from '../src/lib/normalize.js';

const raw = {
  assetId: '7341000000000000001',
  servingUrl: 'https://lh3.googleusercontent.com/b=w100',
  assetDefinition: {
    id: 'hero_idle',
    name: 'Hero',
    prompt: 'Inked hero in a red jacket',
    usage: 'Player character on every stage',
    artStyleV2: 'ART_STYLE_COMICS',
    mediaTypeV2: 'MEDIA_TYPE_V2_SPRITESHEET',
    aspectRatio: 'ASPECT_RATIO_1_1',
  },
  variants: [
    { variantId: 'v1', servingUrl: 'https://lh3.googleusercontent.com/a=w100' },
    { variantId: 'v2', servingUrl: 'https://lh3.googleusercontent.com/b=w100' },
  ],
};

describe('normalizeAsset', () => {
  it('maps the definition fields', () => {
    const asset = normalizeAsset(raw);
    expect(asset).toMatchObject({
      id: 'hero_idle',
      assetId: '7341000000000000001',
      name: 'Hero',
      usage: 'Player character on every stage',
      prompt: 'Inked hero in a red jacket',
      style: 'comics',
      type: 'spritesheet',
      aspectRatio: '1:1',
    });
    expect(asset.raw).toBe(raw);
  });

  it('marks the selected version by matching the serving url', () => {
    const asset = normalizeAsset(raw);
    expect(asset.selectedVariantId).toBe('v2');
    expect(asset.selectedBy).toBe('url-match');
    expect(asset.versions.map((v) => v.selected)).toEqual([false, true]);
  });

  it('prefers an explicit selection from the server', () => {
    expect(normalizeAsset({ ...raw, selectedVariantId: 'v1' }).selectedVariantId).toBe('v1');
  });

  it('falls back to candidates when there are no variants', () => {
    const asset = normalizeAsset({ assetDefinition: { name: 'Bg' }, candidates: [{ assetId: 9, imageUrl: 'https://x/y' }] });
    expect(asset.versions).toEqual([{ variantId: '9', url: 'https://x/y', index: 0, selected: false }]);
  });

  it('keeps large ids exact', () => {
    expect(idString('3924644472818591936')).toBe('3924644472818591936');
    expect(idString({ low: 1, high: 1 })).toBe(String(2 ** 32 + 1));
    expect(idString(undefined)).toBe('');
  });

  it('labels the numeric enums the live API sends', () => {
    const asset = normalizeAsset({ assetDefinition: { name: 'Subway', mediaTypeV2: 5, artStyleV2: 8, aspectRatio: 2 }, selectedVariantId: 'x', variants: [{ variantId: 'x' }] });
    expect(asset).toMatchObject({ type: 'image background', style: 'comics', aspectRatio: '16:9', selectedVariantId: 'x', selectedBy: 'server' });
    expect(normalizeAsset({ assetDefinition: { artStyleV2: 21, mediaTypeV2: 99 } })).toMatchObject({ style: 'three d cartoon', type: '#99' });
  });

  it('labels enums', () => {
    expect(enumLabel('MEDIA_TYPE_V2_IMAGE_BACKGROUND')).toBe('image background');
    expect(enumLabel('ART_STYLE_UNKNOWN')).toBe('');
    expect(enumLabel(0)).toBe('');
    expect(enumLabel(4)).toBe('#4');
  });

  it('lists new variant ids', () => {
    const before = normalizeAsset(raw);
    const after = normalizeAsset({ ...raw, variants: [...raw.variants, { variantId: 'v3', servingUrl: 'u' }] });
    expect(newVariantIds(before, after)).toEqual(['v3']);
  });

  it('normalizes a whole response and compacts', () => {
    const list = normalizeAssetList({ gameAssets: [raw] });
    expect(list).toHaveLength(1);
    expect(compactAsset(list[0]).raw).toBeUndefined();
    expect(normalizeAssetList({})).toEqual([]);
  });
});
