#!/usr/bin/env node
// Tiny local server: code comes from dist/, runtime art comes from public/
// (either installed resource packs or a developer workspace).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const portArg = args.find((a) => a.startsWith('--port='));
const port = Number(portArg ? portArg.slice(7) : (process.env.PORT || 4178));
const host = process.env.HOST || '127.0.0.1';
const openBrowser = args.includes('--open');
const distDir = path.join(root, 'dist');
const publicDir = path.join(root, 'public');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.hdr': 'application/octet-stream',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
};

function safeJoin(baseDir, relative) {
  const resolved = path.resolve(baseDir, relative);
  if (resolved !== baseDir && !resolved.startsWith(baseDir + path.sep)) return null;
  return resolved;
}

function findFile(relative) {
  // dist/ is always authoritative for code and index.html; public/ supplies
  // runtime packs and the dev workspace's assets, never application code.
  for (const dir of [distDir, publicDir]) {
    const candidate = safeJoin(dir, relative);
    if (!candidate) continue;
    try {
      const stat = fs.statSync(candidate);
      if (stat.isFile()) return { file: candidate, stat };
    } catch { /* try the next root */ }
  }
  return null;
}

const server = http.createServer((req, res) => {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('Method Not Allowed');
      return;
    }
    const rawUrl = req.url || '/';
    const url = new URL(rawUrl, 'http://localhost');
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400); res.end('Bad Request'); return; }
    if (pathname.endsWith('/')) pathname += 'index.html';
    if (pathname.includes('\0')) { res.writeHead(400); res.end('Bad Request'); return; }
    const relative = pathname.replace(/^[/\\]+/, '');
    const found = findFile(relative);
    if (!found) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(`404 Not Found: ${url.pathname}`);
      return;
    }
    const ext = path.extname(found.file).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': found.stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=0, must-revalidate',
      'X-Content-Type-Options': 'nosniff',
    };
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    const stream = fs.createReadStream(found.file);
    stream.on('error', () => { try { res.destroy(); } catch { /* ignore */ } });
    stream.pipe(res);
  } catch (err) {
    console.error('[serve]', err);
    if (!res.headersSent) res.writeHead(500);
    res.end('Internal Server Error');
  }
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`Port ${port} is already in use. Stop the other server or set PORT to another value.`);
  } else {
    console.error('[serve] failed to start:', err?.message || err);
  }
  process.exitCode = 1;
});

server.listen(port, host, () => {
  const address = `http://${host}:${port}/`;
  console.log(`Calradia Atelier · 卡拉迪亚工坊`);
  console.log(`Local: ${address}`);
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    console.log('提示：尚未找到 dist/index.html，请先运行 npm run build。');
  }
  if (openBrowser) {
    const start = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', address]] : process.platform === 'darwin' ? ['open', [address]] : ['xdg-open', [address]];
    try {
      const child = spawn(start[0], start[1], { stdio: 'ignore', detached: true });
      child.on('error', () => { /* opening a browser is optional */ });
      child.unref();
    } catch { /* ignore */ }
  }
});
