import { parseBatch, planBatch } from '../lib/batch.js';
import { STYLE_OPTIONS, matchStyleOption } from '../lib/styles.js';
import { db } from './db.js';
import { OWN_HOST_ID } from './driver.js';

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; font-family: "Google Sans Text", system-ui, sans-serif; }
.panel { position: fixed; right: 16px; bottom: 16px; z-index: 2147483646; width: 340px; background: #1c1b1f; color: #e6e1e5;
  border: 1px solid #49454f; border-radius: 12px; box-shadow: 0 8px 24px rgba(0,0,0,.5); font-size: 12px; }
.panel.min .body { display: none; }
.head { display: flex; align-items: center; gap: 8px; padding: 8px 10px; cursor: default; }
.title { font-weight: 600; flex: 1; }
.meta { color: #cac4d0; padding: 0 10px 6px; }
.row { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 10px 8px; }
button { background: #cdbdff; color: #381e72; border: 0; border-radius: 999px; padding: 5px 11px; font-size: 12px; font-weight: 600; cursor: pointer; }
button.quiet { background: #36343b; color: #e6e1e5; }
button.danger { background: #f2b8b5; color: #601410; }
button:disabled { opacity: .45; cursor: not-allowed; }
.log { max-height: 160px; overflow: auto; margin: 0 10px 10px; padding: 6px; background: #121115; border-radius: 8px; font-family: ui-monospace, monospace; font-size: 11px; white-space: pre-wrap; }
.log .error { color: #f2b8b5; }
textarea.batch { width: calc(100% - 20px); margin: 0 10px 8px; height: 90px; background: #121115; color: #e6e1e5; border: 1px solid #49454f; border-radius: 8px; font-family: ui-monospace, monospace; font-size: 11px; }
.overlay { position: fixed; inset: 0; z-index: 2147483645; background: #141218; color: #e6e1e5; display: none; flex-direction: column; font-size: 13px; }
.overlay.open { display: flex; }
.bar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 10px 14px; border-bottom: 1px solid #36343b; }
.bar input[type=search] { background: #1c1b1f; color: #e6e1e5; border: 1px solid #49454f; border-radius: 999px; padding: 6px 12px; min-width: 220px; }
.bar label { display: flex; gap: 4px; align-items: center; color: #cac4d0; }
.bar .grow { flex: 1; }
.scroll { overflow: auto; flex: 1; }
table { border-collapse: collapse; width: 100%; }
th { position: sticky; top: 0; background: #1c1b1f; text-align: left; font-weight: 600; padding: 8px; z-index: 1; color: #cac4d0; }
td { padding: 6px 8px; border-top: 1px solid #2b2930; vertical-align: top; }
td img { width: 64px; height: 64px; object-fit: contain; background: #0e0d11; border-radius: 6px; }
td input, td textarea, td select { width: 100%; background: #1c1b1f; color: #e6e1e5; border: 1px solid #36343b; border-radius: 6px; padding: 5px 6px; font-size: 12px; }
td textarea { min-height: 64px; resize: vertical; }
tr.dirty td { background: #241f2e; }
.dirty-field { border-color: #cdbdff !important; }
.small { color: #cac4d0; font-size: 11px; }
.actions { display: flex; flex-direction: column; gap: 4px; }
.status-error { color: #f2b8b5; }
`;

function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === 'class') node.className = value;
    else if (key === 'text') node.textContent = value;
    else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (value !== undefined && value !== false) node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of [].concat(children)) if (child) node.append(child);
  return node;
}

export function download(filename, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = el('a', { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

const FIELDS = ['name', 'usage', 'prompt', 'style'];

export function createUi({ store, api, runner, announce }) {
  const { state } = store;
  const drafts = new Map();
  const rows = new Map();
  let loadedSteps = null;
  let loadedDraftsFor = '';

  const host = el('div', { id: OWN_HOST_ID });
  const root = host.attachShadow({ mode: 'open' });
  root.append(el('style', { text: CSS }));

  // Floating panel
  const meta = el('div', { class: 'meta' });
  const log = el('div', { class: 'log', role: 'log', 'aria-live': 'polite' });
  const batchText = el('textarea', { class: 'batch', spellcheck: 'false', 'aria-label': 'Batch JSON' });
  const fileInput = el('input', { type: 'file', accept: 'application/json,.json', hidden: true });
  const runButton = el('button', { text: 'Run', disabled: true });
  const stopButton = el('button', { class: 'danger', text: 'Stop', disabled: true });
  const panel = el('section', { class: 'panel', 'aria-label': 'Playground Principal' }, [
    el('div', { class: 'head' }, [
      el('span', { class: 'title', text: 'Playground Principal' }),
      el('button', { class: 'quiet', text: '–', title: 'Collapse', onclick: () => panel.classList.toggle('min') }),
    ]),
    el('div', { class: 'body' }, [
      meta,
      el('div', { class: 'row' }, [
        el('button', { text: 'Dashboard', onclick: () => openDashboard() }),
        el('button', { class: 'quiet', text: 'Export', onclick: () => exportJson() }),
        el('button', { class: 'quiet', text: 'Load batch', onclick: () => fileInput.click() }),
        runButton,
        stopButton,
      ]),
      batchText,
      fileInput,
      log,
    ]),
  ]);
  root.append(panel);

  // Dashboard
  const search = el('input', { type: 'search', 'aria-label': 'Filter assets by name or prompt' });
  const changedOnly = el('input', { type: 'checkbox' });
  const counts = el('span', { class: 'small' });
  const tbody = el('tbody');
  const overlay = el('div', { class: 'overlay', role: 'dialog', 'aria-label': 'Asset dashboard' }, [
    el('div', { class: 'bar' }, [
      search,
      el('label', {}, [changedOnly, 'Changed only']),
      counts,
      el('span', { class: 'grow' }),
      el('button', { class: 'quiet', text: 'Refresh', onclick: () => refresh() }),
      el('button', { class: 'quiet', text: 'Save changed', onclick: () => runDrafts(false) }),
      el('button', { text: 'Generate changed', onclick: () => runDrafts(true) }),
      el('button', { text: 'Generate all', onclick: () => generateAll() }),
      el('button', { class: 'quiet', text: 'Export JSON', onclick: () => exportJson() }),
      el('button', { class: 'quiet', text: 'Export history', onclick: () => exportHistory() }),
      el('button', { class: 'quiet', text: 'Close', onclick: () => overlay.classList.remove('open') }),
    ]),
    el('div', { class: 'scroll' }, [
      el('table', {}, [
        el('thead', {}, [el('tr', {}, ['', 'Name', 'Usage', 'Look', 'Style', 'Versions', ''].map((label) => el('th', { text: label })))]),
        tbody,
      ]),
    ]),
  ]);
  root.append(overlay);

  const mount = () => document.documentElement.append(host);
  if (document.body) mount();
  else document.addEventListener('DOMContentLoaded', mount, { once: true });

  // Log
  function renderLog() {
    log.replaceChildren(...state.log.slice(-80).map((entry) => el('div', { class: entry.level === 'error' ? 'error' : '', text: `${entry.at.slice(11, 19)} ${entry.text}` })));
    log.scrollTop = log.scrollHeight;
  }

  function renderMeta() {
    const running = runner.running ? ` · running ${runner.current ? `${runner.current.index + 1}/${runner.current.total}` : ''}` : '';
    meta.textContent = state.gameId ? `Game ${state.gameId} · ${state.assets.length} assets${running}` : 'Waiting for the editor to open a project.';
    runButton.disabled = runner.running || !loadedSteps?.length;
    stopButton.disabled = !runner.running;
  }

  // Drafts
  const assetKey = (asset) => asset.assetId || asset.id;
  const draftFor = (asset) => drafts.get(assetKey(asset)) || {};
  const valueOf = (asset, field) => {
    const draft = draftFor(asset);
    if (draft[field] !== undefined) return draft[field];
    return field === 'style' ? matchStyleOption(asset.style) : asset[field];
  };

  async function loadDrafts() {
    if (!state.gameId || loadedDraftsFor === state.gameId) return;
    loadedDraftsFor = state.gameId;
    drafts.clear();
    for (const draft of await db.drafts(state.gameId).catch(() => [])) drafts.set(draft.assetKey, draft.fields);
    renderTable();
  }

  function setDraft(asset, field, value) {
    const key = assetKey(asset);
    const fields = { ...(drafts.get(key) || {}) };
    const original = field === 'style' ? matchStyleOption(asset.style) : asset[field];
    if (value === original) delete fields[field];
    else fields[field] = value;
    const storeKey = `${state.gameId}:${key}`;
    if (Object.keys(fields).length) {
      drafts.set(key, fields);
      db.putDraft({ key: storeKey, gameId: state.gameId, assetKey: key, fields });
    } else {
      drafts.delete(key);
      db.deleteDraft(storeKey);
    }
    updateRowState(asset);
  }

  function clearDraft(asset) {
    const key = assetKey(asset);
    drafts.delete(key);
    db.deleteDraft(`${state.gameId}:${key}`);
  }

  // Table
  function buildRow(asset) {
    const inputs = {
      name: el('input', { type: 'text', maxlength: '120', 'aria-label': `Name of ${asset.name}` }),
      usage: el('textarea', { 'aria-label': `Usage of ${asset.name}` }),
      prompt: el('textarea', { 'aria-label': `Look of ${asset.name}` }),
      style: el('select', { 'aria-label': `Style of ${asset.name}` }, [el('option', { value: '', text: '—' }), ...STYLE_OPTIONS.map((option) => el('option', { value: option, text: option }))]),
    };
    const image = el('img', { loading: 'lazy', alt: '' });
    const versions = el('div', { class: 'small' });
    const status = el('div', { class: 'small' });
    const tr = el('tr', {}, [
      el('td', {}, [image]),
      el('td', {}, [inputs.name, el('div', { class: 'small', text: asset.type || '' })]),
      el('td', {}, [inputs.usage]),
      el('td', {}, [inputs.prompt]),
      el('td', {}, [inputs.style]),
      el('td', {}, [versions]),
      el('td', {}, [el('div', { class: 'actions' }, [
        el('button', { class: 'quiet', text: 'Save', onclick: () => runAssets([rows.get(assetKey(asset)).asset], false) }),
        el('button', { text: 'Generate', onclick: () => runAssets([rows.get(assetKey(asset)).asset], true) }),
        status,
      ])]),
    ]);
    const row = { tr, inputs, image, versions, status, asset };
    for (const field of FIELDS) {
      const event = field === 'style' ? 'change' : 'input';
      inputs[field].addEventListener(event, () => setDraft(row.asset, field, inputs[field].value));
    }
    return row;
  }

  function fillRow(row) {
    const { asset } = row;
    for (const field of FIELDS) {
      const input = row.inputs[field];
      if (root.activeElement === input) continue;
      const value = valueOf(asset, field) || '';
      if (input.value !== value) input.value = value;
    }
    const url = asset.imageUrl;
    const thumb = url && /^https:\/\/[a-z0-9.-]*googleusercontent\.com\//.test(url) ? `${url.replace(/=[^/=]*$/, '')}=s128` : url;
    if (thumb && row.image.getAttribute('src') !== thumb) row.image.src = thumb;
    row.image.alt = asset.imageUrl ? `Current image of ${asset.name}` : '';
    const selected = asset.versions.findIndex((v) => v.selected);
    row.versions.textContent = `${asset.versions.length}${selected >= 0 ? ` · selected #${selected + 1}` : ''}`;
    updateRowState(asset);
  }

  function updateRowState(asset) {
    const row = rows.get(assetKey(asset));
    if (!row) return;
    const draft = draftFor(asset);
    row.tr.classList.toggle('dirty', Object.keys(draft).length > 0);
    for (const field of FIELDS) row.inputs[field].classList.toggle('dirty-field', draft[field] !== undefined);
    applyFilter();
  }

  function applyFilter() {
    const query = search.value.trim().toLowerCase();
    let shown = 0;
    for (const row of rows.values()) {
      const { asset } = row;
      const text = `${asset.name} ${asset.usage} ${asset.prompt}`.toLowerCase();
      const visible = (!query || text.includes(query)) && (!changedOnly.checked || drafts.has(assetKey(asset)));
      row.tr.hidden = !visible;
      if (visible) shown += 1;
    }
    counts.textContent = `${shown} of ${rows.size} shown · ${drafts.size} changed`;
  }

  function renderTable() {
    const seen = new Set();
    const ordered = [];
    for (const asset of state.assets) {
      const key = assetKey(asset);
      seen.add(key);
      let row = rows.get(key);
      if (!row) {
        row = buildRow(asset);
        rows.set(key, row);
      }
      row.asset = asset;
      fillRow(row);
      ordered.push(row.tr);
    }
    for (const key of [...rows.keys()]) if (!seen.has(key)) rows.delete(key);
    tbody.replaceChildren(...ordered);
    applyFilter();
  }

  search.addEventListener('input', applyFilter);
  changedOnly.addEventListener('change', applyFilter);

  // Actions
  async function refresh() {
    try {
      await api.refreshAssets();
      store.log(`Refreshed: ${state.assets.length} assets`);
    } catch (error) {
      store.log(`Refresh failed: ${error.message}`, 'error');
    }
  }

  async function exportJson() {
    try {
      const data = await api.exportAssets();
      download(`playground-${data.gameId}-assets.json`, JSON.stringify(data, null, 2), 'application/json');
      announce({ event: 'export', data });
      store.log(`Exported ${data.count} assets`);
    } catch (error) {
      store.log(`Export failed: ${error.message}`, 'error');
    }
  }

  async function exportHistory() {
    try {
      store.log('Building development history…');
      const markdown = await api.historyMarkdown();
      download(`playground-${state.gameId}-history.md`, markdown, 'text/markdown');
      store.log('History exported');
    } catch (error) {
      store.log(`History export failed: ${error.message}`, 'error');
    }
  }

  /** A batch entry for one row's drafts, or null when a save has nothing to save. */
  function entryFor(asset, generate) {
    const draft = draftFor(asset);
    const entry = { assetName: asset.name, generate };
    if (draft.name !== undefined && draft.name.trim() && draft.name.trim() !== asset.name) entry.rename = draft.name.trim();
    for (const field of ['usage', 'prompt', 'style']) if (draft[field] !== undefined && draft[field] !== '') entry[field] = draft[field];
    const changes = ['usage', 'prompt', 'style', 'rename'].some((field) => entry[field] !== undefined);
    return generate || changes ? entry : null;
  }

  async function runSteps(steps, label) {
    if (!steps.length) {
      store.log('Nothing to run');
      return;
    }
    const record = await runner.run(steps, { label });
    for (const entry of record.steps) {
      if (entry.status === 'saved' || entry.status.startsWith('generated')) {
        const asset = state.assets.find((a) => a.assetId === entry.assetId);
        if (asset) clearDraft(asset);
      }
    }
    renderTable();
  }

  // Dashboard runs go through the same planner as batch files, so duplicate
  // names, name clashes from renames and unknown styles are refused up front.
  async function runAssets(assets, generate) {
    const entries = assets.map((asset) => entryFor(asset, generate)).filter(Boolean);
    const { steps, errors } = planBatch(state.assets, entries);
    errors.forEach((message) => store.log(message, 'error'));
    const byName = new Map(assets.map((asset) => [asset.name, asset]));
    const safe = steps.filter((step) => byName.get(step.currentName)?.assetId === step.assetId);
    if (errors.length) store.log(`Skipped ${entries.length - safe.length} asset(s); see the messages above`, 'error');
    try {
      await runSteps(safe, generate ? 'dashboard generate' : 'dashboard save');
    } catch (error) {
      store.log(error.message, 'error');
    }
  }

  function runDrafts(generate) {
    const assets = state.assets.filter((asset) => drafts.has(assetKey(asset)));
    if (generate && assets.length > 1 && !confirm(`Generate ${assets.length} changed assets, one at a time?`)) return;
    runAssets(assets, generate);
  }

  function generateAll() {
    const assets = state.assets.filter((asset) => !asset.type || !['music', 'sound'].includes(asset.type));
    if (!confirm(`Generate a new version of all ${assets.length} assets, one at a time? Each uses generation quota. Versions are added, never selected or deleted.`)) return;
    runAssets(assets, true);
  }

  // Batch
  function loadBatch(text) {
    loadedSteps = null;
    const { entries, errors } = parseBatch(text);
    if (errors.length) {
      errors.forEach((message) => store.log(message, 'error'));
      renderMeta();
      return;
    }
    if (!state.assets.length) {
      store.log('The asset list has not loaded yet; press Refresh in the dashboard first', 'error');
      renderMeta();
      return;
    }
    const plan = planBatch(state.assets, entries);
    if (plan.errors.length) {
      plan.errors.forEach((message) => store.log(message, 'error'));
      store.log('Batch not loaded: fix the entries above', 'error');
      renderMeta();
      return;
    }
    loadedSteps = plan.steps;
    store.log(`Batch loaded: ${plan.steps.length} asset(s), ${plan.steps.filter((s) => s.generate).length} to generate`);
    renderMeta();
  }

  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    batchText.value = await file.text();
    fileInput.value = '';
    loadBatch(batchText.value);
  });
  batchText.addEventListener('change', () => batchText.value.trim() && loadBatch(batchText.value));
  runButton.addEventListener('click', async () => {
    if (!loadedSteps?.length) return;
    const steps = loadedSteps;
    loadedSteps = null;
    try {
      await runSteps(steps, 'batch file');
    } catch (error) {
      store.log(error.message, 'error');
    }
    renderMeta();
  });
  stopButton.addEventListener('click', () => runner.stop());

  function openDashboard() {
    overlay.classList.add('open');
    panel.classList.add('min');
    loadDrafts();
    if (!state.assets.length) refresh();
    renderTable();
  }

  store.subscribe((what) => {
    if (what === 'log') renderLog();
    if (what === 'assets') {
      loadDrafts();
      if (overlay.classList.contains('open')) renderTable();
    }
    renderMeta();
  });
  renderMeta();

  return { loadBatch, openDashboard, get loadedSteps() { return loadedSteps; } };
}
