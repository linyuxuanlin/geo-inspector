import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { join } from 'node:path';

// Compare the entire e773323 synthetic report, excluding only the clock and release identity.
function verifyReport(text, version) {
  const { auditedAt, version: actual, ...report } = JSON.parse(text);
  assert.equal(actual, version);
  assert.equal(new Date(auditedAt).toISOString(), auditedAt);
  assert.equal(report.findings.length, 19);
  assert.deepEqual(report.counts, { pass: 11, warning: 6, missing: 1, unknown: 1 });
  assert.equal(createHash('sha256').update(JSON.stringify(report)).digest('hex'),
    '3bccb8715d5fde0d415197afb6273ca5efbdf63d88cc2b1234069eaec2ae42dd');
}

export function verifyInstall({ temp, stage, files, filename, npm, run, pkg }) {
  const cache = join(temp, 'empty-cache');
  const cwd = join(temp, 'unrelated directory');
  const prefix = join(temp, 'geo-local');
  mkdirSync(cache);
  mkdirSync(cwd);
  assert.deepEqual(readdirSync(cache), []);
  npm(temp, ['install', '--prefix', './geo-local', './first/' + filename], cache);
  const root = join(prefix, 'node_modules', pkg.name);
  for (const path of files) {
    assert.equal(realpathSync(join(root, path)), join(root, path));
    assert.ok(readFileSync(join(root, path)).equals(readFileSync(join(stage, path))), path);
  }
  const load = path => JSON.parse(readFileSync(join(root, path)));
  const spec = load('public/ai-tool.json');
  assert.equal(spec.offlineInstall.package, filename);
  const bins = join(prefix, 'node_modules/.bin');
  assert.deepEqual(readdirSync(bins).sort(), Object.keys(pkg.bin).sort());
  for (const [name, file] of Object.entries(pkg.bin))
    assert.equal(realpathSync(join(bins, name)), join(root, file));

  const cli = join(bins, 'geo-inspector');
  assert.equal(run(cwd, cli, ['--version']), pkg.version + '\n');
  assert.match(run(cwd, cli, ['--help']), /explicit authorization/);
  const { url, html, robots, sitemap, llms } = load('public/demonstration.json');
  assert.equal(run(cwd, cli, [url], { status: 1 }), '');
  const fixture = join(root, 'examples');
  verifyReport(run(cwd, cli, [url, '--html', join(fixture, 'fixture.html'),
    '--robots', join(fixture, 'robots.txt'), '--sitemap', join(fixture, 'sitemap.xml'),
    '--llms', join(fixture, 'llms.txt')]), pkg.version);
  verifyReport(run(cwd, process.execPath, [join(fixture, 'offline-mcp.mjs')], { processes: 2 }), pkg.version);

  const call = (id, args) => ({ id, method: 'tools/call', params: {
    name: 'audit_offline_artifacts', arguments: args
  } });
  const requests = [
    { id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { method: 'notifications/initialized' }, { id: 2, method: 'tools/list' },
    call(3, { url, html: '<' }), call(4, { url, html, robots, sitemap, llms })
  ];
  const input = requests.map(r => JSON.stringify({ jsonrpc: '2.0', ...r }) + '\n').join('');
  const replies = run(cwd, join(bins, 'geo-inspector-mcp'), [], { input }).trimEnd().split('\n').map(JSON.parse);
  assert.deepEqual(replies.map(r => r.id), [1, 2, 3, 4]);
  const [init, list, invalid, audit] = replies.map(r => r.result);
  assert.deepEqual(init.serverInfo, { name: pkg.name, version: pkg.version });
  assert.deepEqual(list.tools.map(({ name, inputSchema }) => ({ name, inputSchema })),
    spec.interfaces.mcp.tools.map(({ name, inputSchema }) => ({ name, inputSchema })));
  assert.equal(invalid.isError, true);
  verifyReport(audit.content[0].text, pkg.version);
}
