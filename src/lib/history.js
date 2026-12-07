// Builds the development record: chat history, game versions, asset changes
// across saved snapshots, and batch runs. Output is Markdown.

export function timeOf(value) {
  if (value === undefined || value === null || value === '') return '';
  let date;
  if (typeof value === 'object' && value.seconds !== undefined) date = new Date(Number(value.seconds) * 1000);
  else if (typeof value === 'number') date = new Date(value < 1e12 ? value * 1000 : value);
  else date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function textOf(message) {
  const candidates = [
    message?.text,
    message?.content?.text,
    message?.content?.message,
    message?.message,
    message?.prompt,
    typeof message?.content === 'string' ? message.content : undefined,
    message?.contentJson,
  ];
  const found = candidates.find((value) => typeof value === 'string' && value.trim());
  return found ? found.trim() : '';
}

// Chat role enum from the editor bundle: 1 USER, 2 AGENT.
const ROLES = { 1: 'user', 2: 'agent', USER: 'user', AGENT: 'agent' };

function roleOf(message) {
  const role = message?.role ?? message?.author ?? message?.sender ?? '';
  return ROLES[role] || String(role).replace(/^(ROLE_|CHAT_MESSAGE_ROLE_)/, '').toLowerCase() || 'message';
}

const createdOf = (item) => item?.createdTime ?? item?.createTime ?? item?.createdAt ?? item?.timestamp;

/** Lines describing a chat message; empty when it carries nothing readable. */
function chatBody(message) {
  const parts = [];
  const text = textOf(message);
  if (text) parts.push(quote(text));
  if (message?.gameDesignDocument) parts.push('_Updated the game design document._');
  const published = message?.gamePublishedInfo;
  if (published) parts.push(`_Published version ${published.versionNumber ?? ''}${published.gameTitle ? ` as "${published.gameTitle}"` : ''}._`);
  if (Array.isArray(message?.imageAssetUrls) && message.imageAssetUrls.length) parts.push(message.imageAssetUrls.map((url) => `- ${url}`).join('\n'));
  return parts;
}

function fence(text) {
  const longest = Math.max(2, ...(text.match(/`+/g) || []).map((run) => run.length));
  const ticks = '`'.repeat(longest + 1);
  return `${ticks}\n${text}\n${ticks}`;
}

function quote(text) {
  return text.split('\n').map((line) => `> ${line}`).join('\n');
}

export function diffSnapshots(before, after) {
  const prior = new Map((before?.assets || []).map((asset) => [asset.assetId || asset.id, asset]));
  const changes = [];
  for (const asset of after?.assets || []) {
    const key = asset.assetId || asset.id;
    const old = prior.get(key);
    if (!old) {
      changes.push({ name: asset.name, kind: 'added', fields: [] });
      continue;
    }
    prior.delete(key);
    const fields = ['name', 'usage', 'prompt', 'style']
      .filter((field) => (old[field] || '') !== (asset[field] || ''))
      .map((field) => ({ field, from: old[field] || '', to: asset[field] || '' }));
    const oldIds = new Set((old.versions || []).map((v) => v.variantId));
    const added = (asset.versions || []).filter((v) => !oldIds.has(v.variantId)).map((v) => v.variantId);
    const selectionChanged = (old.selectedVariantId || '') !== (asset.selectedVariantId || '');
    if (fields.length || added.length || selectionChanged) {
      changes.push({ name: asset.name, kind: 'changed', fields, addedVersions: added, selectedVariantId: selectionChanged ? asset.selectedVariantId : undefined });
    }
  }
  for (const old of prior.values()) changes.push({ name: old.name, kind: 'removed', fields: [] });
  return changes;
}

export function buildHistoryMarkdown({ game, gameId, chatMessages = [], versions = [], snapshots = [], runs = [], assets = [], exportedAt }) {
  const title = game?.title || game?.name || game?.displayName || `Game ${gameId}`;
  const lines = [`# ${title}: development record`, ''];
  lines.push(`- Game id: \`${gameId}\``);
  lines.push(`- Exported: ${exportedAt}`);
  lines.push(`- Assets: ${assets.length}`);
  lines.push(`- Chat messages: ${chatMessages.length}`);
  lines.push(`- Game versions: ${versions.length}`);
  lines.push(`- Asset snapshots: ${snapshots.length}`);
  lines.push('');

  if (versions.length) {
    lines.push('## Game versions', '');
    for (const version of versions) {
      const when = timeOf(createdOf(version));
      const label = version.versionNumber ?? version.version ?? version.id ?? '';
      const note = textOf(version) || version.description || version.title || '';
      lines.push(`- ${[label !== '' ? `v${label}` : '', when, note].filter(Boolean).join(' · ')}`);
    }
    lines.push('');
  }

  if (chatMessages.length) {
    lines.push('## Chat', '');
    const ordered = [...chatMessages].sort((a, b) => (timeOf(createdOf(a)) || '').localeCompare(timeOf(createdOf(b)) || ''));
    for (const message of ordered) {
      const when = timeOf(createdOf(message));
      lines.push(`### ${roleOf(message)}${when ? ` · ${when}` : ''}`, '');
      const body = chatBody(message);
      lines.push(...(body.length ? body : [fence(JSON.stringify(message, null, 2))]).flatMap((part) => [part, '']));
    }
  }

  if (snapshots.length > 1) {
    lines.push('## Asset changes between snapshots', '');
    for (let i = 1; i < snapshots.length; i += 1) {
      const changes = diffSnapshots(snapshots[i - 1], snapshots[i]);
      if (!changes.length) continue;
      lines.push(`### ${snapshots[i - 1].at} → ${snapshots[i].at}`, '');
      for (const change of changes) {
        lines.push(`- **${change.name}** ${change.kind}`);
        for (const field of change.fields) {
          lines.push(`  - ${field.field}:`, '', quote(field.from || '(empty)').replace(/^/gm, '    '), '', '    became', '', quote(field.to || '(empty)').replace(/^/gm, '    '), '');
        }
        if (change.addedVersions?.length) lines.push(`  - new versions: ${change.addedVersions.map((id) => `\`${id}\``).join(', ')}`);
        if (change.selectedVariantId !== undefined) lines.push(`  - selected version: \`${change.selectedVariantId || 'none'}\``);
      }
      lines.push('');
    }
  }

  if (runs.length) {
    lines.push('## Batch runs', '');
    for (const run of runs) {
      lines.push(`### ${run.startedAt}`, '');
      for (const step of run.steps || []) {
        const detail = step.newVariantIds?.length ? ` → ${step.newVariantIds.map((id) => `\`${id}\``).join(', ')}` : '';
        lines.push(`- ${step.assetName}: ${step.status}${step.error ? ` (${step.error})` : ''}${detail}`);
      }
      lines.push('');
    }
  }

  if (assets.length) {
    lines.push('## Current assets', '');
    for (const asset of assets) {
      lines.push(`### ${asset.name}`, '');
      lines.push(`- Type: ${asset.type || 'unspecified'} · Style: ${asset.style || 'unspecified'} · Versions: ${asset.versions.length}${asset.selectedVariantId ? ` · Selected: \`${asset.selectedVariantId}\`` : ''}`);
      if (asset.imageUrl) lines.push(`- Image: ${asset.imageUrl}`);
      lines.push('', '**Usage**', '', quote(asset.usage || '(empty)'), '', '**Look**', '', quote(asset.prompt || '(empty)'), '');
    }
  }

  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()}\n`;
}
