// Serves these files on this computer only, under /vibe-03-2026/ like GitHub Pages does.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const PORT = Number(process.env.PORT ?? 3000);
const BASE = '/vibe-03-2026/';
const root = new URL('../', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.json': 'application/json' };

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost');
  if (!pathname.startsWith(BASE)) return res.writeHead(302, { location: BASE }).end();
  const file = normalize(decodeURIComponent(pathname.slice(BASE.length)) || 'index.html');
  try {
    if (file.startsWith('.')) throw new Error('hidden');
    const body = await readFile(join(root, file));
    res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'text/plain', 'cache-control': 'no-cache' }).end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Big screen: http://localhost:${PORT}${BASE}host.html`);
});
