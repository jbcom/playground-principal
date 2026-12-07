import { matchStyleOption } from './styles.js';

// Batch file format (README "Batch format"):
//   [{ "assetName": "...", "usage": "...", "prompt": "...", "style": "...",
//      "rename": "...", "generate": true }]
// or { "entries": [ ... ] }. `assetName` is required; at least one change or
// `generate: true` is required. `generate` defaults to true.

const FIELDS = ['assetName', 'usage', 'prompt', 'style', 'rename', 'generate'];

export function parseBatch(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (error) {
    return { entries: [], errors: [`Not valid JSON: ${error.message}`] };
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.entries) ? data.entries : null;
  if (!list) return { entries: [], errors: ['Expected an array of entries or an object with an "entries" array'] };

  const errors = [];
  const entries = [];
  const seen = new Set();
  list.forEach((item, index) => {
    const where = `Entry ${index + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${where}: not an object`);
      return;
    }
    const unknown = Object.keys(item).filter((key) => !FIELDS.includes(key));
    if (unknown.length) errors.push(`${where}: unknown field(s) ${unknown.join(', ')}`);
    const assetName = typeof item.assetName === 'string' ? item.assetName.trim() : '';
    if (!assetName) {
      errors.push(`${where}: "assetName" is required`);
      return;
    }
    const key = assetName.toLowerCase();
    if (seen.has(key)) errors.push(`${where}: "${assetName}" appears more than once`);
    seen.add(key);

    const entry = { assetName, generate: item.generate === undefined ? true : item.generate };
    for (const field of ['usage', 'prompt', 'style', 'rename']) {
      if (item[field] === undefined) continue;
      if (typeof item[field] !== 'string' || !item[field].trim()) {
        errors.push(`${where}: "${field}" must be a non-empty string`);
        continue;
      }
      entry[field] = field === 'rename' ? item[field].trim() : item[field];
    }
    if (typeof entry.generate !== 'boolean') errors.push(`${where}: "generate" must be true or false`);
    if (entry.rename && entry.rename.length > 120) errors.push(`${where}: "rename" is longer than 120 characters`);
    const changes = ['usage', 'prompt', 'style', 'rename'].some((field) => entry[field] !== undefined);
    if (!changes && entry.generate === false) errors.push(`${where}: nothing to do`);
    entries.push(entry);
  });
  return { entries, errors };
}

/** Finds the asset an entry names: exact name first, then case-insensitive. */
export function resolveAsset(assets, assetName) {
  const exact = assets.filter((asset) => asset.name === assetName);
  if (exact.length === 1) return { asset: exact[0] };
  if (exact.length > 1) return { error: `"${assetName}" matches ${exact.length} assets` };
  const lower = assetName.toLowerCase();
  const loose = assets.filter((asset) => asset.name.toLowerCase() === lower);
  if (loose.length === 1) return { asset: loose[0] };
  if (loose.length > 1) return { error: `"${assetName}" matches ${loose.length} assets` };
  return { error: `No asset named "${assetName}"` };
}

/**
 * Checks every entry against the current asset list before anything runs.
 * The editor is driven by display name, so every name a step touches, before
 * and after a rename, must stay unique for the whole batch.
 */
export function planBatch(assets, entries) {
  const steps = [];
  const errors = [];
  const fold = (name) => name.toLowerCase();
  const touched = new Set(entries.map((entry) => fold(entry.assetName)));
  const renamedTo = new Set();
  for (const entry of entries) {
    const { asset, error } = resolveAsset(assets, entry.assetName);
    if (error) {
      errors.push(error);
      continue;
    }
    const usage = entry.usage ?? asset.usage;
    const prompt = entry.prompt ?? asset.prompt;
    if (entry.generate && (!usage.trim() || !prompt.trim())) {
      errors.push(`"${entry.assetName}": generating needs both usage and prompt`);
      continue;
    }
    const step = { ...entry, assetId: asset.assetId, id: asset.id, currentName: asset.name };
    if (entry.style !== undefined) {
      const option = matchStyleOption(entry.style);
      if (!option) {
        errors.push(`"${entry.assetName}": no style named "${entry.style}"`);
        continue;
      }
      step.style = option;
    }
    if (entry.rename !== undefined && entry.rename !== asset.name) {
      const target = fold(entry.rename);
      const clash = assets.some((other) => other !== asset && fold(other.name) === target);
      if (clash || renamedTo.has(target) || (touched.has(target) && target !== fold(asset.name))) {
        errors.push(`"${entry.assetName}": the new name "${entry.rename}" is already used`);
        continue;
      }
      renamedTo.add(target);
    }
    steps.push(step);
  }
  return { steps, errors };
}
