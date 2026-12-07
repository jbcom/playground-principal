import { matchStyleOption } from '../lib/styles.js';

// Drives the editor's own controls, exactly as a person would: open the asset,
// fill the fields, press Generate. Selectors come from the editor bundle (see
// docs/protocol.md); labels assume the English UI.

export const UI = {
  manageAssets: 'Manage assets',
  editAssetTitle: 'Edit asset',
  usageLabel: 'How will this be used?',
  lookLabel: 'How will this look?',
  generateLabels: ['Generate again', 'Generate asset'],
  generating: 'Generating...',
  selectAssetPrefix: 'Select asset: ',
  editName: 'Edit Asset Name',
  saveName: 'Save Asset Name',
  nameInput: '[data-testid="asset-name-input"]',
  nameDisplay: '[data-testid="asset-name-display"]',
  styleFirstOption: 'Art style',
};

const OWN_HOST_ID = 'playground-principal-root';

function isOwn(node) {
  return !!node?.closest?.(`#${OWN_HOST_ID}`);
}

function visible(el) {
  if (!el || isOwn(el)) return false;
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function waitFor(check, { timeoutMs = 15000, what = 'the editor', signal } = {}) {
  return new Promise((resolve, reject) => {
    const first = check();
    if (first) {
      resolve(first);
      return;
    }
    let done = false;
    const finish = (fn, value) => {
      if (done) return;
      done = true;
      observer.disconnect();
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      fn(value);
    };
    const observer = new MutationObserver(() => {
      const result = check();
      if (result) finish(resolve, result);
    });
    observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
    const timer = setTimeout(() => finish(reject, new Error(`Timed out waiting for ${what}`)), timeoutMs);
    const onAbort = () => finish(reject, new Error('Stopped'));
    signal?.addEventListener('abort', onAbort);
  });
}

function setNativeValue(el, value) {
  const proto = Object.getPrototypeOf(el);
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
  setter.call(el, value);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}

function buttonsByText(text, root = document) {
  return [...root.querySelectorAll('button')].filter((b) => visible(b) && b.textContent.trim() === text);
}

function editorDialog() {
  const label = [...document.querySelectorAll('label')].find((l) => visible(l) && l.textContent.trim().startsWith(UI.lookLabel));
  return label ? label.closest('[role="dialog"]') || document.body : null;
}

function fieldByLabel(root, labelText) {
  const label = [...root.querySelectorAll('label')].find((l) => l.textContent.trim().startsWith(labelText));
  return label?.parentElement?.querySelector('textarea') || null;
}

function currentAssetName(root) {
  return root.querySelector(UI.nameDisplay)?.textContent.trim() ?? root.querySelector(UI.nameInput)?.value ?? '';
}

function sidebarItem(name) {
  return [...document.querySelectorAll('[aria-label]')].find((el) => visible(el) && el.getAttribute('aria-label') === `${UI.selectAssetPrefix}${name}`);
}

function libraryEditButton(name) {
  for (const row of document.querySelectorAll('tr')) {
    if (!visible(row)) continue;
    const cells = [...row.querySelectorAll('td')].map((td) => td.textContent.trim());
    if (!cells.includes(name)) continue;
    const button = row.querySelector(`button[title="${UI.editAssetTitle}"]`);
    if (button) return button;
  }
  return null;
}

/** Opens the editor on the named asset, via the asset library if needed. */
export async function openAsset(name, { signal } = {}) {
  let editor = editorDialog();
  if (editor && currentAssetName(editor) === name) return editor;
  if (!editor) {
    if (!libraryEditButton(name)) {
      const manage = buttonsByText(UI.manageAssets)[0] || [...document.querySelectorAll('button')].find((b) => visible(b) && b.textContent.includes(UI.manageAssets));
      if (!manage) throw new Error('Cannot find the Manage assets button');
      manage.click();
    }
    const edit = await waitFor(() => libraryEditButton(name), { what: `"${name}" in the asset library`, signal });
    edit.click();
    editor = await waitFor(editorDialog, { what: 'the asset editor', signal });
  }
  if (currentAssetName(editor) !== name) {
    const item = await waitFor(() => sidebarItem(name), { what: `"${name}" in the editor list`, signal });
    item.click();
    await waitFor(() => (currentAssetName(editorDialog() || document) === name ? true : null), { what: `the editor to show "${name}"`, signal });
  }
  return editorDialog();
}

export async function renameOpenAsset(newName, { signal } = {}) {
  const editor = editorDialog();
  const edit = editor.querySelector(`[aria-label="${UI.editName}"]`);
  if (!edit) throw new Error('Cannot find the rename control');
  edit.click();
  const input = await waitFor(() => editorDialog()?.querySelector(UI.nameInput), { what: 'the name field', signal });
  setNativeValue(input, newName);
  const save = editorDialog().querySelector(`[aria-label="${UI.saveName}"]`);
  if (!save) throw new Error('Cannot find the save-name control');
  save.click();
  await waitFor(() => (currentAssetName(editorDialog() || document) === newName ? true : null), { what: 'the new name', signal });
}

export function fillOpenAsset({ usage, prompt, style }) {
  const editor = editorDialog();
  if (!editor) throw new Error('The asset editor is not open');
  // Resolve everything before changing anything, so a bad style never leaves half-edited text.
  let styleSelect = null;
  let styleValue = null;
  if (style !== undefined) {
    styleSelect = [...editor.querySelectorAll('select')].find((s) => s.options[0]?.textContent.trim() === UI.styleFirstOption);
    if (!styleSelect) throw new Error('Cannot find the style menu');
    const wanted = (matchStyleOption(style) || style).trim().toLowerCase();
    const option = [...styleSelect.options].find((o) => !o.disabled && (o.value.toLowerCase() === wanted || o.textContent.trim().toLowerCase() === wanted));
    if (!option) throw new Error(`No style named "${style}"`);
    styleValue = option.value;
  }
  const usageField = usage !== undefined ? fieldByLabel(editor, UI.usageLabel) : null;
  if (usage !== undefined && !usageField) throw new Error('Cannot find the usage field');
  const lookField = prompt !== undefined ? fieldByLabel(editor, UI.lookLabel) : null;
  if (prompt !== undefined && !lookField) throw new Error('Cannot find the look field');
  if (usageField) setNativeValue(usageField, usage);
  if (lookField) setNativeValue(lookField, prompt);
  if (styleSelect) setNativeValue(styleSelect, styleValue);
}

export function readOpenAsset() {
  const editor = editorDialog();
  if (!editor) return null;
  return {
    name: currentAssetName(editor),
    usage: fieldByLabel(editor, UI.usageLabel)?.value ?? '',
    prompt: fieldByLabel(editor, UI.lookLabel)?.value ?? '',
  };
}

function generateButton(editor) {
  return [...editor.querySelectorAll('button')].find((b) => visible(b) && UI.generateLabels.includes(b.textContent.trim()));
}

function isGenerating(editor) {
  return [...editor.querySelectorAll('button')].some((b) => visible(b) && b.textContent.trim() === UI.generating);
}

const BLOCKING = /usage limit|limit reached|out of (credits|generations)|try again later|upgrade to/i;

/**
 * Text of any limit or error dialog Playground is showing, else ''. Dialogs
 * holding form fields (the asset editor itself) are skipped: their text is
 * asset names and prompts, not messages.
 */
export function blockingMessage() {
  for (const dialog of document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="alert"]')) {
    if (!visible(dialog) || dialog.querySelector('textarea, input, select')) continue;
    const text = dialog.textContent.replace(/\s+/g, ' ').trim();
    if (BLOCKING.test(text)) return text.slice(0, 300);
  }
  return '';
}

/**
 * Presses Generate on the open asset and waits until the editor stops
 * generating. Any error raised after the press carries `afterPress: true`:
 * a generation may still be running, so callers must not start another.
 */
export async function generateOpenAsset({ signal, timeoutMs = 600000, startTimeoutMs = 20000 } = {}) {
  const editor = editorDialog();
  const button = generateButton(editor);
  if (!button) throw new Error('Cannot find the Generate button');
  if (button.disabled) throw new Error('Generate is disabled: usage and look must both be filled');
  button.click();
  try {
    await waitFor(() => isGenerating(editorDialog() || document) || blockingMessage() || null, { what: 'generation to start', timeoutMs: startTimeoutMs, signal });
    const blocked = blockingMessage();
    if (blocked) throw new Error(`Playground stopped the request: ${blocked}`);
    const result = await waitFor(() => {
      const blockedNow = blockingMessage();
      if (blockedNow) return { blocked: blockedNow };
      return isGenerating(editorDialog() || document) ? null : { blocked: '' };
    }, { what: 'generation to finish', timeoutMs, signal });
    if (result.blocked) throw new Error(`Playground stopped the request: ${result.blocked}`);
  } catch (error) {
    error.afterPress = true;
    throw error;
  }
}

export { OWN_HOST_ID };
