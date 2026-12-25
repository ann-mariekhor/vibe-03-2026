// Serves the two pages, their files and the QR code.

import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname } from 'node:path';
import QRCode from 'qrcode';

const root = new URL('../', import.meta.url);

const font = (family, subset) => (
  `node_modules/@fontsource/${family}/files/${family}-${subset}-400-normal.woff2`);
const FILES = {
  '/': 'public/play.html',
  '/host': 'public/host.html',
  '/play.js': 'public/play.js',
  '/host.js': 'public/host.js',
  '/shared.js': 'public/shared.js',
  '/art.js': 'public/art.js',
  '/style.css': 'public/style.css',
  '/host.css': 'public/host.css',
  '/play.css': 'public/play.css',
  '/fonts/body.woff2': font('patrick-hand', 'latin'),
  '/fonts/body-ext.woff2': font('patrick-hand', 'latin-ext'),
  '/fonts/caps.woff2': font('patrick-hand-sc', 'latin'),
  '/fonts/caps-ext.woff2': font('patrick-hand-sc', 'latin-ext'),
};
const TEXT = 'text/plain; charset=utf-8';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
};

/** Addresses that phones on the same Wi-Fi can reach. */
export function joinUrls(port) {
  if (process.env.PUBLIC_URL) return [process.env.PUBLIC_URL.replace(/\/+$/, '')];
  const found = [];
  for (const [name, addresses] of Object.entries(networkInterfaces())) {
    if (/^(utun|awdl|llw|bridge|docker|veth|vmnet|vEthernet)/.test(name)) continue;
    for (const { family, internal, address } of addresses ?? []) {
      if (family === 'IPv4' && !internal && !address.startsWith('169.254.')) found.push(address);
    }
  }
  if (!found.length) found.push('localhost');
  return found.map((address) => `http://${address}:${port}`);
}

export function createPages({ port, mayHost }) {
  return async (req, res) => {
    const send = (status, type, body) => {
      res.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache' });
      res.end(body);
    };
    try {
      const { pathname, searchParams } = new URL(req.url, 'http://localhost');
      if (pathname === '/host' && !mayHost(req)) {
        return send(403, TEXT, 'The host screen only opens on the computer running the game. To play, scan the QR code.');
      }
      if (pathname === '/qr.svg') {
        const urls = joinUrls(port);
        const url = urls[Number(searchParams.get('i'))] ?? urls[0];
        const color = { dark: '#2b2627', light: '#ffffff' };
        return send(200, 'image/svg+xml', await QRCode.toString(url, { type: 'svg', margin: 0, color }));
      }
      if (!Object.hasOwn(FILES, pathname)) return send(404, TEXT, 'Nothing here.');
      const file = FILES[pathname];
      send(200, TYPES[extname(file)], await readFile(new URL(file, root)));
    } catch (error) {
      console.error(error);
      if (!res.headersSent) send(500, TEXT, 'Something went wrong.');
    }
  };
}
