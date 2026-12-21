'use strict';
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const assets = {
  'index.html': 'text/html; charset=utf-8',
  'icon.svg': 'image/svg+xml',
  'manifest.webmanifest': 'application/manifest+json; charset=utf-8',
  'privacy.html': 'text/html; charset=utf-8',
  'sw.js': 'text/javascript; charset=utf-8',
};

function createServer(root = path.resolve(__dirname, '..')) {
  const files = new Map(Object.entries(assets).map(([name, type]) => [
    '/' + name, { type, body: fs.readFileSync(path.join(root, name)) },
  ]));
  files.set('/', files.get('/index.html'));
  return http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    function send(status, type, body, cache = 'no-store') {
      const bytes = Buffer.isBuffer(body) ? body : Buffer.from(body);
      res.writeHead(status, { 'Content-Type': type, 'Content-Length': bytes.length, 'Cache-Control': cache });
      res.end(req.method === 'HEAD' ? undefined : bytes);
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.setHeader('Allow', 'GET, HEAD');
      return send(405, 'text/plain; charset=utf-8', 'Method not allowed');
    }
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; }
    catch { return send(400, 'text/plain; charset=utf-8', 'Bad request'); }
    if (pathname === '/api/health') {
      return send(200, 'application/json; charset=utf-8', JSON.stringify({ status: 'ok', service: 'fursan-ul-fajr', runtime: 'nodejs' }));
    }
    const asset = files.get(pathname);
    if (!asset) return send(404, 'text/plain; charset=utf-8', 'Not found');
    return send(200, asset.type, asset.body, 'no-cache');
  });
}


module.exports = { createServer };
