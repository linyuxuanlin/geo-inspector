// Preload before either executable. Exercise the real live path down to Node's
// DNS and HTTPS boundaries, with no sockets and no external service.
import dns from 'node:dns/promises';
import callbackDNS from 'node:dns';
import https from 'node:https';
import net from 'node:net';
import fs from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import { syncBuiltinESMExports } from 'node:module';

const calls = { dns: [], https: [], unexpected: 0, files: [] };
process.on('exit', () => process.stderr.write('TRACE ' + JSON.stringify(calls) + '\n'));
globalThis.fetch = callbackDNS.lookup = net.Socket.prototype.connect = () => {
  calls.unexpected++;
  throw Error('Network disabled in tests');
};
dns.lookup = async (host) => {
  calls.dns.push(host);
  return [{ address: '1.1.1.1', family: 4 }];
};
https.request = (url, options, respond) => {
  calls.https.push(url.href);
  if (url.username || url.password || options.headers.Authorization || options.headers.Cookie)
    throw Error('Unexpected credentials');
  const req = new EventEmitter();
  req.end = () => {
    const body = {
      '/robots.txt': 'User-agent: *\nAllow: /',
      '/sitemap.xml': '<urlset/>',
      '/llms.txt': '# Fixture'
    }[url.pathname] ?? '<title>Mock live</title>';
    const res = Readable.from([Buffer.from(body)]);
    respond(Object.assign(res, { statusCode: 200, headers: {} }));
  };
  return req;
};
for (const method of ['stat', 'lstat', 'open', 'readFile', 'writeFile', 'access']) {
  const original = fs[method];
  fs[method] = (path, ...args) => {
    if (typeof path === 'string') calls.files.push(method);
    return original(path, ...args);
  };
}
syncBuiltinESMExports();
