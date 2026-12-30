import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditOffline, MAX_BYTES } from '../src/offline.mjs';
import { parseStrictJSON } from '../src/strict-json.mjs';
import { cli, mcp } from './fixtures/run.mjs';

const root = dirname(fileURLToPath(new URL('../package.json', import.meta.url)));
const preload = new URL('./fixtures/intercept.mjs', import.meta.url).href;
const read = file => readFileSync(join(root, file), 'utf8');
const pkg = parseStrictJSON(read('package.json'));
const spec = parseStrictJSON(read('public/ai-tool.json'));
const { mcp: provider, 'local-cli': local } = spec.interfaces;
const demo = parseStrictJSON(read('public/demonstration.json'));
const template = '/absolute/path/to/geo-inspector';
const offline = 'audit_offline_artifacts';
const init = { jsonrpc: '2.0', id: 'init', method: 'initialize', params: { protocolVersion: '2025-06-18' } };
const list = { jsonrpc: '2.0', id: 'list', method: 'tools/list', params: {} };

test('offline package identity, frozen dependencies and bilingual setup commands agree', () => {
  const { offlineInstall } = spec;
  const tar = `${pkg.name}-${pkg.version}.tgz`;
  assert.equal(offlineInstall.package, tar);
  assert.equal(offlineInstall.node, pkg.engines.node);
  assert.equal(offlineInstall.network, 'none');
  assert.deepEqual(offlineInstall.commands, [
    'shasum -a 256 -c ' + tar + '.sha256',
    'npm install --prefix ./geo-local --offline --ignore-scripts --no-audit --no-fund ./' + tar,
    'GEO="$(pwd -P)/geo-local/node_modules/geo-inspector"'
  ]);
  assert.deepEqual(offlineInstall.bins, Object.keys(pkg.bin).map(bin => 'geo-local/node_modules/.bin/' + bin));
  for (const file of ['README.md', 'public/guide.html', 'public/llms.txt']) {
    const commands = offlineInstall.commands.join(' &&\n');
    assert.equal(read(file).replaceAll('&amp;', '&').split(commands).length - 1, file === 'README.md' ? 2 : 1);
    assert.ok(read(file).includes('npm ci'));
  }
  for (const file of ['index.html', 'zh.html'])
    assert.ok(read(file).includes('"softwareVersion": "' + pkg.version + '"'));
  assert.equal(cli(['--version']).stdout, pkg.version + '\n');
  const lock = parseStrictJSON(read('package-lock.json'));
  assert.equal(lock.version, pkg.version);
  assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies);
  assert.deepEqual(pkg.bundleDependencies, Object.keys(pkg.dependencies));
  for (const [name, version] of Object.entries(pkg.dependencies))
    assert.equal(version, lock.packages['node_modules/' + name].version);
  assert.ok(pkg.files.includes(offlineInstall.notices));
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || entry.dev) continue;
    assert.ok(entry.inBundle && !entry.hasInstallScript);
    const dep = path.slice('node_modules/'.length);
    assert.ok(read(offlineInstall.notices).includes(`| ${dep} | ${entry.version} | ${entry.license} |`));
  }
});

function workspace(t) {
  const cwd = mkdtempSync(join(root, '.other checkout '));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  mkdirSync(join(cwd, 'bin'));
  return cwd;
}

// NODE_OPTIONS covers both the example client and the server it spawns.
function run(cwd, command, args, { input, processes = 1, status = 0 } = {}) {
  const child = spawnSync(command, args, {
    cwd, input, timeout: 15000, encoding: 'utf8',
    env: { PATH: dirname(process.execPath), GEO: root, NODE_OPTIONS: '--import=' + preload }
  });
  assert.ifError(child.error);
  assert.equal(child.status, status, child.stderr);
  const traces = [...child.stderr.matchAll(/^TRACE (.*)$/gm)].map(m => JSON.parse(m[1]));
  assert.equal(traces.length, processes, child.stderr);
  for (const { dns, https, unexpected } of traces)
    assert.deepEqual({ dns, https, unexpected }, { dns: [], https: [], unexpected: 0 });
  return child;
}

test('private config template, bilingual examples and source files agree with the checkout', () => {
  assert.equal(spec.name, 'geo-inspector');
  assert.equal(spec.name, pkg.name);
  assert.equal(spec.version, pkg.version);
  assert.equal(spec.source, 'https://github.com/linyuxuanlin/geo-inspector');
  assert.equal(spec.firstRun.fixture, 'public/demonstration.json');
  assert.equal(spec.firstRun.network, 'none');
  assert.equal(provider.transport, 'stdio');
  assert.equal(provider.command, 'node');
  assert.deepEqual(provider.args, [template + '/bin/mcp.mjs']);
  assert.deepEqual(provider.serverInfo, { name: pkg.name, version: pkg.version });
  assert.equal(pkg.bin['geo-inspector-mcp'], 'bin/mcp.mjs');
  assert.equal(pkg.bin['geo-inspector'], 'bin/geo-inspector.mjs');
  for (const file of [...Object.values(pkg.bin), spec.firstRun.fixture, 'examples/offline-mcp.mjs'])
    assert.ok(lstatSync(join(root, file)).isFile());

  const files = { html: 'fixture.html', robots: 'robots.txt', sitemap: 'sitemap.xml', llms: 'llms.txt' };
  for (const [key, name] of Object.entries(files)) {
    const file = join(root, 'examples', name);
    assert.ok(lstatSync(file).isFile());
    assert.deepEqual(readFileSync(file), Buffer.from(demo[key]));
  }
  const config = JSON.stringify({ command: provider.command, args: provider.args });
  for (const file of ['README.md', 'public/guide.html', 'public/llms.txt', 'public/ai-tool.json']) {
    const contents = read(file).replace(/\\\n +/g, '');
    assert.doesNotMatch(contents, /page\.html|node bin\/mcp\.mjs|\/Users\/|\/home\//);
    assert.ok(!contents.includes(root));
    if (file === 'public/ai-tool.json') continue;
    for (const example of [config, 'GEO="$(pwd -P)"', local.offline, provider.offlineExample])
      assert.equal(contents.split(example).length - 1, file === 'README.md' ? 2 : 1, file + ' ' + example);
    for (const term of ['serverInfo.name', 'tools/list', offline, 'unknown', '未知', '排名', '绝对路径'])
      assert.ok(contents.includes(term), file + ' ' + term);
  }
});

function verifyReport(report, inputs) {
  const { auditedAt } = report;
  assert.equal(new Date(auditedAt).toISOString(), auditedAt);
  assert.deepEqual(report, { ...auditOffline(inputs), auditedAt });
  const finding = id => report.findings.find(f => f.id === id);
  assert.equal(finding('http-status').state, 'unknown');
  assert.equal(finding('indexability').state, 'warning');
  assert.match(JSON.stringify(finding('indexability').evidence), /noindex/i);
  assert.match(report.method, /not ranking or AI visibility/);
  assert.equal(report.artifacts.title, 'Fixture Workshop');
  for (const key of ['robots', 'sitemap', 'llms'])
    assert.equal(finding(key).state, inputs[key] ? 'pass' : 'unknown');
}

// Pin the public shell snippets before executing them, including every flag and path.
function examples(cwd) {
  const minimal = 'node "$GEO/bin/geo-inspector.mjs" https://fixture.example.com/ --html "$GEO/examples/fixture.html"';
  assert.equal(local.command, local.offline);
  assert.equal(local.offline, minimal +
    ' --robots "$GEO/examples/robots.txt" --sitemap "$GEO/examples/sitemap.xml" --llms "$GEO/examples/llms.txt"');
  assert.equal(provider.offlineExample, 'node "$GEO/examples/offline-mcp.mjs"');
  const execute = (snippet, processes) => parseStrictJSON(run(cwd, '/bin/sh', ['-c', snippet], { processes }).stdout);
  const full = execute(local.offline, 1);
  assert.equal(full.findings.length, 19);
  assert.deepEqual(full.counts, { pass: 11, warning: 6, missing: 1, unknown: 1 });
  const viaMCP = execute(provider.offlineExample, 2);
  verifyReport(full, demo);
  verifyReport(viaMCP, demo);
  assert.deepEqual(viaMCP, { ...full, auditedAt: viaMCP.auditedAt });
  return execute(minimal, 1);
}

test('real discovery and first runs select this checkout even with a conflicting provider in cwd', t => {
  const cwd = workspace(t);
  const other = { jsonrpc: '2.0', id: init.id, result: { serverInfo: { name: 'other-provider' } } };
  writeFileSync(join(cwd, 'bin/mcp.mjs'), `
    import { createInterface } from 'node:readline';
    for await (const line of createInterface({ input: process.stdin })) {
      const { id, method } = JSON.parse(line);
      if (method === 'initialize') console.log(JSON.stringify({ jsonrpc: '2.0', id, result: ${JSON.stringify(other.result)} }));
    }
  `);
  writeFileSync(join(cwd, 'bin/geo-inspector.mjs'), 'process.exitCode = 1;');
  const input = JSON.stringify(init) + '\n';
  assert.deepEqual(parseStrictJSON(run(cwd, 'node', ['bin/mcp.mjs'], { input }).stdout), other);

  assert.equal(provider.command, 'node');
  const args = provider.args.map(arg => arg.replace(template, () => root));
  assert.deepEqual(args, [join(root, pkg.bin['geo-inspector-mcp'])]);
  const result = run(cwd, provider.command, args, {
    input: input + JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n' + JSON.stringify(list) + '\n'
  });
  const replies = result.stdout.trimEnd().split('\n').map(line => parseStrictJSON(line));
  assert.equal(replies.length, 2);
  assert.deepEqual(replies[0], { jsonrpc: '2.0', id: init.id, result: {
    protocolVersion: init.params.protocolVersion, capabilities: { tools: {} }, serverInfo: provider.serverInfo
  } });
  const { tools } = replies[1].result;
  assert.deepEqual(replies[1], { jsonrpc: '2.0', id: list.id, result: { tools } });
  assert.deepEqual(tools.map(t => t.name), ['audit_public_https', offline]);
  assert.deepEqual(provider.tools.map(t => t.name), tools.map(t => t.name));
  assert.equal(provider.maxRequestBytes, 8 * 1024 * 1024);
  assert.equal(provider.tools[1].maxBytesPerArtifact, MAX_BYTES);
  assert.equal(provider.tools[1].network, 'none');
  for (const [i, { inputSchema }] of tools.entries()) {
    assert.deepEqual(inputSchema, provider.tools[i].inputSchema);
    assert.deepEqual(Object.keys(inputSchema.properties), Object.keys(provider.tools[i].input));
    assert.deepEqual(inputSchema.required, provider.tools[i].required);
    assert.equal(inputSchema.additionalProperties, provider.tools[i].additionalProperties);
  }

  const minimal = examples(cwd);
  const refused = run(cwd, 'node', [join(root, 'examples/offline-mcp.mjs'), '--live'], { status: 1 });
  assert.equal(refused.stdout, '');
  const { url, html } = demo;
  const call = args => ({ jsonrpc: '2.0', id: 'demo', method: 'tools/call', params: { name: offline, arguments: args } });
  const { messages } = mcp([call({ url, html }), { ...call({ url }), id: 'missing' }], { cwd });
  const fromMCP = parseStrictJSON(messages[0].result.content[0].text);
  verifyReport(minimal, { url, html });
  verifyReport(fromMCP, { url, html });
  assert.deepEqual(fromMCP, { ...minimal, auditedAt: fromMCP.auditedAt });
  assert.equal(messages[1].result.isError, true);
  for (const flags of [[], ['--html', 'absent'], ['--html', 'absent', '--live']]) {
    const rejected = cli([url, ...flags], { cwd });
    assert.equal(rejected.status, 1);
    assert.equal(rejected.stdout, '');
  }
});

test('example stops before disclosing inputs on invalid discovery, and never falls back on call errors', t => {
  const cwd = workspace(t);
  for (const dir of ['examples', 'public', 'src']) mkdirSync(join(cwd, dir));
  for (const file of ['examples/offline-mcp.mjs', 'package.json', 'public/demonstration.json', 'src/strict-json.mjs'])
    copyFileSync(join(root, file), join(cwd, file));

  // Replay real discovery replies with one fault at a time. Record all requests, including notifications.
  writeFileSync(join(cwd, 'bin/mcp.mjs'), `
    import { readFileSync } from 'node:fs';
    import { createInterface } from 'node:readline';
    const replies = JSON.parse(readFileSync('replies.json'));
    for await (const line of createInterface({ input: process.stdin })) {
      console.error('REQUEST ' + line);
      if (JSON.parse(line).id) console.log(replies.shift());
    }
  `);
  const { messages: [identity, catalog] } = mcp([init, list], { cwd });
  const { url, html, robots, sitemap, llms } = demo;
  const args = { url, html, robots, sitemap, llms };
  const valid = { jsonrpc: '2.0', id: 'audit', result: {
    content: [{ type: 'text', text: JSON.stringify(auditOffline(args)) }]
  } };
  const expected = [
    { ...init, params: { ...init.params, capabilities: {}, clientInfo: { name: 'geo-inspector-demo', version: pkg.version } } },
    { jsonrpc: '2.0', method: 'notifications/initialized' }, list,
    { jsonrpc: '2.0', id: 'audit', method: 'tools/call', params: { name: offline, arguments: args } }
  ];
  function reject(count, mutate) {
    const frames = structuredClone([identity, catalog, valid]);
    mutate(...frames);
    const lines = frames.map(frame => JSON.stringify(frame));
    writeFileSync(join(cwd, 'replies.json'), JSON.stringify(lines));
    const result = run(cwd, 'node', [join(cwd, 'examples/offline-mcp.mjs')], { status: 1, processes: 2 });
    assert.equal(result.stdout, '');
    const requests = [...result.stderr.matchAll(/^REQUEST (.*)$/gm)].map(m => parseStrictJSON(m[1]));
    assert.deepEqual(requests, expected.slice(0, count));
  }
  reject(1, r => { r.result.serverInfo.name = 'other-provider'; });
  reject(1, r => { r.result.serverInfo.version = '0.0.0'; });
  reject(1, r => { r.jsonrpc = '1.0'; });
  reject(1, r => { r.id = 'list'; });
  reject(1, r => { r.error = { code: -32600, message: 'Bad request' }; });
  reject(3, (_, r) => { r.result.tools[1].name = 'audit_public_https'; });
  reject(3, (_, r) => { r.result.tools[1].inputSchema.required = ['url']; });
  reject(3, (_, r) => { r.result.tools[1].inputSchema.properties.html.maxLength = 1; });
  reject(3, (_, r) => { r.result.tools[1].inputSchema.properties.html.pattern = '^$'; });
  reject(3, (_, r) => { r.result.tools[1].inputSchema.properties.url.minLength = 500; });
  reject(3, (_, r) => { r.result.tools[0].inputSchema.properties.url.pattern = '^http:'; });
  reject(3, (_, r) => { r.result.tools[1].inputSchema.not = {}; });
  reject(3, (_, r) => { delete r.result.tools[1].inputSchema.properties.robots.maxLength; });
  reject(3, (_, r) => { r.result.tools[1].inputSchema.properties.sitemap.additional = true; });
  reject(3, (_, r) => { r.id = 1; });
  reject(4, (_, __, r) => { r.result.isError = true; });
  reject(4, (_, __, r) => { r.id = 'init'; });
});
