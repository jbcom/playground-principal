// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { blockingMessage, fillOpenAsset, generateOpenAsset, openAsset, readOpenAsset, renameOpenAsset } from '../src/frame/driver.js';

// Markup mirrors the editor bundle: labels, data-testids and aria-labels.
function editorFixture(name = 'Hero') {
  document.body.innerHTML = `
    <div role="dialog" aria-modal="true">
      <aside>
        <button aria-label="Select asset: Hero">Hero</button>
        <button aria-label="Select asset: Sky">Sky</button>
      </aside>
      <header>
        <span data-testid="asset-name-display">${name}</span>
        <button aria-label="Edit Asset Name"></button>
      </header>
      <select><option value="" disabled hidden>Art style</option><option value="Comics">Comics</option><option value="3D Cartoon">3D Cartoon</option></select>
      <div><label>How will this be used? <span>*</span></label><textarea>old usage</textarea></div>
      <div><label>How will this look? <span>*</span></label><textarea>old look</textarea></div>
      <button>Generate all</button>
      <button id="gen"><svg></svg> <span>Generate again</span></button>
    </div>`;
  const display = document.querySelector('[data-testid="asset-name-display"]');
  for (const button of document.querySelectorAll('aside button')) {
    button.addEventListener('click', () => {
      display.textContent = button.textContent;
    });
  }
  document.querySelector('[aria-label="Edit Asset Name"]').addEventListener('click', () => {
    const input = document.createElement('input');
    input.dataset.testid = 'asset-name-input';
    input.value = display.textContent;
    const save = document.createElement('button');
    save.setAttribute('aria-label', 'Save Asset Name');
    save.addEventListener('click', () => {
      display.textContent = input.value;
      input.remove();
      save.remove();
      display.hidden = false;
    });
    display.after(input, save);
  });
}

beforeEach(() => {
  Element.prototype.getBoundingClientRect = function rect() {
    return { width: this.hidden ? 0 : 10, height: this.hidden ? 0 : 10, top: 0, left: 0, right: 10, bottom: 10 };
  };
  editorFixture();
});

describe('driver', () => {
  it('switches the open editor to another asset', async () => {
    await openAsset('Sky');
    expect(readOpenAsset().name).toBe('Sky');
  });

  it('fills fields through native setters and input events', () => {
    const seen = [];
    document.querySelectorAll('textarea').forEach((t) => t.addEventListener('input', (e) => seen.push(e.target.value)));
    fillOpenAsset({ usage: 'new usage', prompt: 'new look', style: 'three d cartoon' });
    expect(readOpenAsset()).toMatchObject({ usage: 'new usage', prompt: 'new look' });
    expect(seen).toEqual(['new usage', 'new look']);
    expect(document.querySelector('select').value).toBe('3D Cartoon');
  });

  it('rejects a style the menu does not offer without touching any field', () => {
    expect(() => fillOpenAsset({ usage: 'new usage', prompt: 'new look', style: 'Oil paint' })).toThrow(/No style named/);
    expect(readOpenAsset()).toMatchObject({ usage: 'old usage', prompt: 'old look' });
  });

  it('does not mistake prompt text in the editor for a limit message', async () => {
    fillOpenAsset({ prompt: 'shop icon for the upgrade to golden sword' });
    expect(blockingMessage()).toBe('');
    const generate = document.getElementById('gen');
    generate.addEventListener('click', () => {
      generate.querySelector('span').textContent = 'Generating...';
      setTimeout(() => {
        generate.querySelector('span').textContent = 'Generate again';
      }, 20);
    });
    await generateOpenAsset({ timeoutMs: 2000 });
  });

  it('marks errors after the press so a run can halt', async () => {
    const error = await generateOpenAsset({ timeoutMs: 50, startTimeoutMs: 50 }).catch((e) => e);
    expect(error.message).toMatch(/generation to start/);
    expect(error.afterPress).toBe(true);
  });

  it('renames through the editor controls', async () => {
    await renameOpenAsset('Hero Inked');
    expect(readOpenAsset().name).toBe('Hero Inked');
  });

  it('presses Generate again, never Generate all, and waits for it to finish', async () => {
    const generate = document.getElementById('gen');
    const all = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Generate all');
    let allClicked = false;
    all.addEventListener('click', () => {
      allClicked = true;
    });
    generate.addEventListener('click', () => {
      generate.querySelector('span').textContent = 'Generating...';
      setTimeout(() => {
        generate.querySelector('span').textContent = 'Generate again';
      }, 20);
    });
    await generateOpenAsset({ timeoutMs: 2000 });
    expect(allClicked).toBe(false);
    expect(generate.textContent.trim()).toBe('Generate again');
  });

  it('refuses a disabled Generate button', async () => {
    document.getElementById('gen').disabled = true;
    await expect(generateOpenAsset()).rejects.toThrow(/disabled/);
  });

  it('halts when Playground shows a limit dialog', async () => {
    const generate = document.getElementById('gen');
    generate.addEventListener('click', () => {
      const dialog = document.createElement('div');
      dialog.setAttribute('role', 'alertdialog');
      dialog.textContent = 'You have reached your usage limit for today';
      document.body.append(dialog);
    });
    await expect(generateOpenAsset({ timeoutMs: 2000 })).rejects.toThrow(/usage limit/);
    expect(blockingMessage()).toMatch(/usage limit/);
  });

  it('opens a list item scrolled out of view of the asset list', async () => {
    document.querySelector('[aria-label="Select asset: Sky"]').hidden = true;
    const sky = document.querySelector('[aria-label="Select asset: Sky"]');
    sky.addEventListener('click', () => { sky.hidden = false; });
    await openAsset('Sky');
    expect(readOpenAsset().name).toBe('Sky');
  });

  it('opens a list item that carries its name only as text', async () => {
    const aside = document.querySelector('aside');
    const item = document.createElement('div');
    item.setAttribute('role', 'button');
    item.textContent = ' Moon ';
    item.addEventListener('click', () => { document.querySelector('[data-testid="asset-name-display"]').textContent = 'Moon'; });
    aside.append(item);
    await openAsset('Moon');
    expect(readOpenAsset().name).toBe('Moon');
  });

  it('opens the editor from a library row that has no edit button', async () => {
    document.body.innerHTML = '<button>Manage assets</button><table><tr><td>Sky</td><td>Background</td></tr></table>';
    document.querySelector('td').addEventListener('click', () => editorFixture('Sky'));
    await openAsset('Sky');
    expect(readOpenAsset().name).toBe('Sky');
  });
});
