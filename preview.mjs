import { createReadStream } from 'node:fs';
import { stat, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { resolve, sep } from 'node:path';
import './build.mjs';

const root = resolve('dist');
const config = JSON.parse(await readFile('vercel.json', 'utf8'));
const headers = Object.fromEntries(config.headers[0].headers.map(({ key, value }) => [key, value]));
const types = { html: 'text/html; charset=utf-8', css: 'text/css', mjs: 'text/javascript',
  wasm: 'application/wasm', svg: 'image/svg+xml', png: 'image/png' };
createServer(async (request, response) => {
  try {
    const name = new URL(request.url, 'http://127.0.0.1').pathname;
    const path = resolve(root, '.' + (name === '/' ? '/index.html' : name));
    if (!path.startsWith(root + sep) || request.method !== 'GET' || !(await stat(path)).isFile()) throw new Error();
    response.writeHead(200, { ...headers, 'Content-Type': types[path.split('.').at(-1)] ?? 'application/octet-stream' });
    createReadStream(path).pipe(response);
  } catch {
    response.writeHead(404).end();
  }
}).listen(Number(process.argv[2] || 4185), '127.0.0.1', () => console.log('DepotWeave preview ready'));
