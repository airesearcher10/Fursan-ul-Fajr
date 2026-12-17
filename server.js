'use strict';
const { createServer } = require('./lib/http-server');
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT');
const server = createServer();
server.on('error', error => {
  console.error('Fursan-ul-Fajr startup error:', error);
  process.exitCode = 1;
});
server.listen(port, '0.0.0.0', () => console.log('Fursan-ul-Fajr listening on port ' + port));
module.exports = server;
