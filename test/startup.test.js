'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const net = require('node:net');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
async function freePort() {
  const socket = net.createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}
for (const [name, args] of [
  ['direct entry', ['server.js']],
  ['module loader', ['-e', "require('./server')"]],
  ['app.js fallback', ['app.js']],
  ['index.js fallback', ['index.js']],
]) {
  test('startup: ' + name, { timeout: 10000 }, async t => {
    const port = await freePort();
    const child = spawn(process.execPath, args, { cwd: root, env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
    const exited = once(child, 'exit');
    t.after(async () => { if (child.exitCode === null && child.signalCode === null) child.kill(); await exited; });
    let logs = '';
    child.stderr.on('data', data => { logs += data; });
    await new Promise((resolve, reject) => {
      child.stdout.on('data', data => { if (String(data).includes('listening on port')) resolve(); });
      child.once('error', reject);
      child.once('exit', code => reject(new Error('Early exit ' + code + ': ' + logs)));
      const timer = setTimeout(() => reject(new Error('Startup timeout: ' + logs)), 5000);
      child.once('exit', () => clearTimeout(timer));
    });
    const response = await fetch('http://127.0.0.1:' + port + '/api/health');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).runtime, 'nodejs');
  });
}
