'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { createServer } = require('../lib/http-server');

const root = path.resolve(__dirname, '..');
let server, base;
before(async () => {
  server = createServer(root);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => { if (server) await new Promise((resolve, reject) => server.close(err => err ? reject(err) : resolve())); });

test('root and direct HTML serve identical, unchanged application bytes', async () => {
  const expected = fs.readFileSync(path.join(root, 'index.html'));
  for (const url of ['/', '/index.html', '/?from=install']) {
    const response = await fetch(base + url);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-type'), /^text\/html/);
    assert.equal(response.headers.get('cache-control'), 'no-cache');
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), expected);
  }
});

test('offline assets have correct MIME types and exact bytes', async () => {
  for (const [name, type] of [['sw.js', 'text/javascript'], ['manifest.webmanifest', 'application/manifest+json'], ['icon.svg', 'image/svg+xml']]) {
    const response = await fetch(base + '/' + name);
    assert.equal(response.status, 200);
    assert.ok(response.headers.get('content-type').startsWith(type));
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(root, name)));
  }
});

test('health endpoint identifies the Node.js runtime without caching', async () => {
  const response = await fetch(base + '/api/health');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { status: 'ok', service: 'fursan-ul-fajr', runtime: 'nodejs' });
});

test('HEAD returns headers and no response body', async () => {
  const response = await fetch(base + '/', { method: 'HEAD' });
  assert.equal(response.status, 200);
  assert.equal(Number(response.headers.get('content-length')), fs.statSync(path.join(root, 'index.html')).size);
  assert.equal(await response.text(), '');
});

test('source, configuration, and unexpected paths are not exposed', async () => {
  for (const route of ['/server.js', '/package.json', '/README.md', '/.git/config', '/.env', '/%2e%2e%2fserver.js', '/api/records']) {
    const response = await fetch(base + route);
    assert.equal(response.status, 404, route);
    await response.text();
  }
});

test('write requests are rejected and security headers are present', async () => {
  const response = await fetch(base + '/', { method: 'POST', body: 'private data' });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET, HEAD');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
  await response.text();
});
