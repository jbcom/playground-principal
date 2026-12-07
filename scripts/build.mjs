import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { iconPng } from './icons.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'dist', 'extension');

rmSync(join(root, 'dist'), { recursive: true, force: true });
mkdirSync(join(out, 'icons'), { recursive: true });

const common = { bundle: true, format: 'iife', target: 'chrome111', legalComments: 'none', minify: false, logLevel: 'warning' };
await build({ ...common, entryPoints: [join(root, 'src/frame/main.js')], outfile: join(out, 'frame.js') });
await build({ ...common, entryPoints: [join(root, 'src/top/shim.js')], outfile: join(out, 'top.js') });

const manifest = JSON.parse(readFileSync(join(root, 'src/manifest.json'), 'utf8'));
writeFileSync(join(out, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
for (const size of [16, 32, 48, 128]) writeFileSync(join(out, 'icons', `${size}.png`), iconPng(size));

if (process.argv.includes('--zip')) {
  const zip = join(root, 'dist', `playground-principal-${manifest.version}.zip`);
  execFileSync('zip', ['-qr', zip, '.'], { cwd: out });
  console.log(zip);
}
console.log(`Built ${out}`);
