import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STYLE_OPTIONS, matchStyleOption } from '../src/lib/styles.js';

// Guard: nothing a person can see may be example, sample or placeholder copy.
const BANNED = /\b(lorem|ipsum|placeholder text|sample (text|asset|prompt)|dummy|coming soon|tbd|your text here|e\.g\.,? )\b|\bexample\b/i;

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

describe('visible copy', () => {
  it('has no banned vocabulary in string literals under src', () => {
    const offenders = [];
    for (const path of files(join(import.meta.dirname, '..', 'src'))) {
      const text = readFileSync(path, 'utf8');
      for (const literal of text.match(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g) || []) {
        if (BANNED.test(literal)) offenders.push(`${path}: ${literal}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('styles', () => {
  it('maps server labels to menu options', () => {
    expect(matchStyleOption('three d cartoon')).toBe('3D Cartoon');
    expect(matchStyleOption('pixel')).toBe('Pixelated');
    expect(matchStyleOption('lo fi crude')).toBe('Lo-Fi Crude');
    expect(matchStyleOption('')).toBe('');
    expect(STYLE_OPTIONS).toContain('Comics');
  });
});
