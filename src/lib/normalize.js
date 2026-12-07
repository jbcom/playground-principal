// Turns a raw `gameAssets[]` entry from ListGameAssetsUi into a stable record.
// Field names follow the editor bundle's own mapping (see docs/protocol.md).
// The raw entry is kept alongside so nothing the server sent is lost.

/** Ids can exceed Number.MAX_SAFE_INTEGER; keep them as strings everywhere. */
export function idString(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'object' && 'low' in value && 'high' in value) {
    return (BigInt.asUintN(32, BigInt(value.high)) * 2n ** 32n + BigInt.asUintN(32, BigInt(value.low))).toString();
  }
  return String(value);
}

const ENUM_PREFIXES = ['MEDIA_TYPE_V2_', 'ART_STYLE_V2_', 'ART_STYLE_', 'ASPECT_RATIO_'];

/** Turns `MEDIA_TYPE_V2_SPRITESHEET` into `spritesheet`; numbers stay as `#n`. */
export function enumLabel(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value === 'number') return value === 0 ? '' : `#${value}`;
  let label = String(value);
  for (const prefix of ENUM_PREFIXES) {
    if (label.startsWith(prefix)) {
      label = label.slice(prefix.length);
      break;
    }
  }
  if (label === 'UNKNOWN') return '';
  return label.toLowerCase().replace(/_/g, ' ');
}

function urlOf(entry) {
  if (!entry) return '';
  return entry.servingUrl || entry.imageUrl || entry.url || '';
}

export function normalizeAsset(raw) {
  const def = raw?.assetDefinition || {};
  const imageUrl = urlOf(raw);
  const variantList = Array.isArray(raw?.variants) && raw.variants.length > 0
    ? raw.variants.map((v) => ({ variantId: idString(v.variantId), url: urlOf(v) }))
    : (Array.isArray(raw?.candidates) ? raw.candidates : []).map((c) => ({ variantId: idString(c.assetId), url: urlOf(c) }));

  const explicitSelected = idString(raw?.selectedVariantId ?? raw?.chosenVariantId ?? '');
  let selectedVariantId = explicitSelected;
  let selectedBy = explicitSelected ? 'server' : '';
  if (!selectedVariantId && imageUrl) {
    const match = variantList.find((v) => v.url && v.url === imageUrl);
    if (match) {
      selectedVariantId = match.variantId;
      selectedBy = 'url-match';
    }
  }

  return {
    id: def.id || '',
    assetId: idString(raw?.assetId),
    name: def.name || def.description || def.id || '',
    type: enumLabel(def.mediaTypeV2),
    usage: def.usage || '',
    prompt: def.prompt || def.description || '',
    style: enumLabel(def.artStyleV2),
    aspectRatio: enumLabel(def.aspectRatio),
    imageUrl,
    versions: variantList.map((v, index) => ({ ...v, index, selected: !!selectedVariantId && v.variantId === selectedVariantId })),
    selectedVariantId,
    selectedBy,
    raw,
  };
}

export function normalizeAssetList(response) {
  const list = Array.isArray(response?.gameAssets) ? response.gameAssets : [];
  return list.map(normalizeAsset);
}

/** Variant ids present in `after` but not in `before`, for one asset. */
export function newVariantIds(before, after) {
  const seen = new Set((before?.versions || []).map((v) => v.variantId));
  return (after?.versions || []).map((v) => v.variantId).filter((id) => id && !seen.has(id));
}

/** Export record without the raw payload, for compact agent-facing output. */
export function compactAsset(asset) {
  const { raw, ...rest } = asset;
  return rest;
}
