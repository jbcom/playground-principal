import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const here = dirname(fileURLToPath(import.meta.url));
const result = await build({ entryPoints: [join(here, 'harness.js')], bundle: true, format: 'iife', write: false });
const script = result.outputFiles[0].text;
const page = `<!doctype html><meta charset="utf-8"><title>Harness</title><body style="margin:0;background:#0e0d11;height:100vh"><script>${script}</script>`;
const port = Number(process.env.PORT || 4317);
createServer((_req, res) => {
  res.setHeader('content-type', 'text/html; charset=utf-8');
  res.end(page);
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
