import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { auditOffline, MAX_BYTES, readOfflineFile } from '../src/offline.mjs';
import { cli, mcp } from './fixtures/run.mjs';

const url = 'https://fixture.example.com/';
const html = '<title>Synthetic</title><h1>Demo</h1>';
const malformedHTML = ['<', ' \n<\t', '\0', ' \0\n', '<title>bad\0title</title>'];
const robots = 'User-agent: *\nAllow: /';
const sitemap = '<urlset><url><loc>' + url + '</loc></url></urlset>';
const llms = '# Fixture\n' + url;
const observation = { model: 'Fixture', question: 'Example?', date: '2026-12-29', response: 'Local only' };

async function workspace(t) {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'geo-fixture-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  return cwd;
}

test('offline browser API requires content, accepts local artifacts and never fetches', async (t) => {
  const fetch = t.mock.method(globalThis, 'fetch', () => { throw Error('Unexpected fetch'); });
  const report = auditOffline({ url, html, robots });
  assert.equal(report.artifacts.title, 'Synthetic');
  assert.equal(report.findings.find((x) => x.id === 'http-status').state, 'unknown');
  assert.equal(await readOfflineFile(new File(['hello'], 'fixture.html')), 'hello');
  assert.equal(await readOfflineFile(new File(['界�'], 'utf8.html')), '界�');
  await assert.rejects(readOfflineFile(new File([Uint8Array.of(0xff)], 'bad.html')), TypeError);
  await assert.rejects(readOfflineFile({ size: MAX_BYTES + 1 }), /2 MB/);
  assert.throws(() => auditOffline({ url: 'https://user:pass@example.com', html }), /credentials/);
  for (const value of [undefined, null, '', ' \n\t ', 1, false, [], ...malformedHTML])
    assert.throws(() => auditOffline({ url, html: value }), /HTML/);
  assert.equal(auditOffline({ url, html: '<title>1 < 2</title>' }).artifacts.title, '1 < 2');
  assert.equal(fetch.mock.callCount(), 0);
});

test('invalid CLI commands fail before file access, DNS or HTTPS, including trailing errors', async (t) => {
  const cwd = await workspace(t);
  const files = ['--observations', 'notes.json', '--output', 'out.json'];
  const invalid = [
    [], ['--live'], ['--help', url], [url], [url, '--help'], [url, '--html'],
    [url, '--html', ''], [url, '--html', '  '], [url, '--html=index.html'],
    [url, '--htlm', 'index.html'], [url, '--format', 'bad'], [url, '--format', 'md'],
    [url, '--observations', 'notes.json'], [url, '--output', 'out.json'],
    [url, '--live', '--live'], [url, '--live', 'false'], [url, '--live=true'],
    [url, '--live', '--'], [url, '--live', url], [url, '--live', '--htlm', 'page'],
    [url, '--live', '--html=page'], [url, '--live', '--help'],
    [url, '--html', '--live'], [url, '--html', '-x'], [url, '--html', ' --live'],
    [url, '--html', 'page', ...files, '--format', 'BAD'],
    [url, '--live', ...files, '--format', 'bad'], [url, '--live', ...files, '--format=json'],
    [url, '--live', '--output', 'folder/'], [url, '--live', '--output', '--format', 'md'],
    [url, '--live', ...files, 'extra'], [url, '--live', ...files, '--unknown=PRIVATE'],
    [url, '--live', ...files, '--observations', 'other'], [url, '--live', ...files, '--output', 'file'],
    [url, '--live', '--format', 'json', '--format', 'md'],
    ['https://user:PRIVATE@fixture.example.com/', '--html', 'page', ...files],
    ['https://user:PRIVATE@fixture.example.com/', '--live', ...files],
    ['https:fixture.example.com', '--live', ...files], ['http://fixture.example.com', '--live', ...files],
    ['https://localhost', '--live', ...files], ['https://127.0.0.1', '--live', ...files]
  ];
  for (const flag of ['--html', '--robots', '--sitemap', '--llms']) {
    if (flag !== '--html') invalid.push([url, flag, 'file']);
    invalid.push([url, '--live', flag, 'file'], [url, flag, 'a', '--html', 'page', flag, 'b']);
  }
  for (const flag of ['--observations', '--output', '--format', '--robots', '--sitemap', '--llms']) {
    const mode = ['--robots', '--sitemap', '--llms'].includes(flag) ? ['--html', 'page'] : ['--live'];
    invalid.push([url, ...mode, flag], [url, ...mode, flag, ' '], [url, ...mode, flag, '--live']);
  }
  for (const args of invalid) {
    const result = cli(args, { cwd });
    assert.equal(result.status, 1, JSON.stringify(args));
    assert.deepEqual(result.calls.files, [], JSON.stringify(args));
    assert.equal(result.stdout, '');
    assert.ok(result.stderr);
    assert.doesNotMatch(result.stderr, /PRIVATE/);
  }
  const help = cli(['--help'], { cwd });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /--live/);
  assert.deepEqual(help.calls.files, []);
  assert.deepEqual(await fs.readdir(cwd), []);
});

test('real offline CLI reads UTF-8 files, matches auditOffline, writes once and never fetches', async (t) => {
  const cwd = await workspace(t);
  const source = 'http://local.test/page';
  const inputs = { 'saved page.html': html, robots, sitemap, llms, notes: JSON.stringify([observation]) };
  for (const [name, text] of Object.entries(inputs)) await fs.writeFile(path.join(cwd, name), text);
  const args = [source, '--robots', 'robots', '--html', 'saved page.html', '--llms', 'llms',
    '--sitemap', 'sitemap', '--observations', 'notes', '--output', 'report.json'];
  const result = cli(args, { cwd });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, '');
  assert.ok(result.calls.files.includes('open'));
  assert.ok(result.calls.files.includes('writeFile'));
  const out = path.join(cwd, 'report.json');
  const report = JSON.parse(await fs.readFile(out, 'utf8'));
  const expected = auditOffline({ url: source, html, robots, sitemap, llms, observations: [observation] });
  assert.deepEqual(report, { ...expected, auditedAt: report.auditedAt });
  assert.equal(cli(args, { cwd }).status, 1);
  assert.deepEqual(JSON.parse(await fs.readFile(out, 'utf8')), report);
  const md = cli([url, '--html', 'saved page.html', '--format', 'md'], { cwd });
  assert.equal(md.status, 0, md.stderr);
  assert.match(md.stdout, /^# GEO Inspector audit/);
});

test('invalid local inputs and invalid output destinations produce no report and no requests', async (t) => {
  const cwd = await workspace(t);
  const input = path.join(cwd, 'PRIVATE');
  const bad = (args) => {
    const result = cli([url, ...args], { cwd });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.doesNotMatch(result.stderr, /PRIVATE/);
  };
  bad(['--html', 'PRIVATE']);
  bad(['--html', '.']);
  for (const data of ['', ' \n\t', ...malformedHTML, Buffer.from([0xff]), '界'.repeat(Math.ceil(MAX_BYTES / 3))]) {
    await fs.writeFile(input, data);
    bad(['--html', 'PRIVATE', '--output', 'out.json']);
  }
  await fs.symlink(input, path.join(cwd, 'link'));
  await fs.writeFile(input, html);
  bad(['--html', 'link']);
  bad(['--live', '--output', 'PRIVATE']);
  bad(['--live', '--output', 'absent/out']);
  for (const text of ['PRIVATE', '{}', '[null]', '[{}]', JSON.stringify([{ ...observation, model: [] }]),
    JSON.stringify(Array(31).fill(observation))]) {
    await fs.writeFile(input, text);
    bad(['--live', '--observations', 'PRIVATE', '--output', 'out.json']);
  }
  assert.deepEqual((await fs.readdir(cwd)).sort(), ['PRIVATE', 'link']);
});

function assertLive(calls) {
  assert.deepEqual(calls.dns, Array(4).fill('fixture.example.com'));
  assert.deepEqual(calls.https, ['', 'robots.txt', 'sitemap.xml', 'llms.txt'].map((p) => url + p));
}

test('explicit CLI live mode reaches both mocks and keeps observations local', async (t) => {
  const cwd = await workspace(t);
  const timestamp = { ...observation, date: '2024-02-29T23:59:59.100+08:00',
    response: 'Escaped "model": {"x":1} \\', citations: [url, { url: url + '#section' }] };
  await fs.writeFile(path.join(cwd, 'notes'), JSON.stringify([observation, timestamp]));
  const result = cli([url + '#fragment', '--live', '--observations', 'notes', '--format', 'json'], { cwd, live: true });
  assert.equal(result.status, 0, result.stderr);
  assertLive(result.calls);
  const report = JSON.parse(result.stdout);
  assert.equal(report.artifacts.title, 'Mock live');
  assert.equal(report.observations[0].response, 'Local only');
  assert.equal(report.observations[1].date, timestamp.date);
  assert.deepEqual(report.observations[1].userReportedCitations, [url, url + '#section']);
  assert.equal(report.fetchEvidence.page.status, 200);
  const md = cli([url, '--live', '--format', 'md', '--output', 'audit.md'], { cwd, live: true });
  assert.equal(md.status, 0, md.stderr);
  assertLive(md.calls);
  assert.match(await fs.readFile(path.join(cwd, 'audit.md'), 'utf8'), /Mock live/);
});

const offline = 'audit_offline_artifacts';
const live = 'audit_public_https';
const call = (name, args, id = 1) => ({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: args } });

test('stdio MCP discovery and offline execution match the common validator', () => {
  const artifacts = { url, html: html + '<p>{"quoted":"}"}</p>', robots, sitemap, llms };
  const { messages } = mcp([
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } },
    { jsonrpc: '2.0', id: 2, method: 'tools/list' },
    call(offline, artifacts, 3), call(offline, { url: 'http://local.test', html }, 4)
  ]);
  assert.equal(messages[0].result.protocolVersion, '2025-06-18');
  const tools = messages[1].result.tools;
  assert.deepEqual(tools.map((t) => t.name), [live, offline]);
  assert.ok(tools.every((t) => t.inputSchema.additionalProperties === false));
  const schema = tools[1].inputSchema;
  assert.ok(tools.every(t => /8 MiB/.test(t.inputSchema.description)));
  for (const key of ['html', 'robots', 'sitemap', 'llms']) {
    assert.equal(schema.properties[key].maxLength, MAX_BYTES);
    assert.match(schema.properties[key].description, /2097152 UTF-8 bytes/);
  }
  assert.deepEqual(schema.required, ['url', 'html']);
  const pattern = new RegExp(schema.properties.html.pattern);
  for (const value of ['  ', ...malformedHTML]) assert.ok(!pattern.test(value));
  assert.ok(pattern.test(html));
  const report = JSON.parse(messages[2].result.content[0].text);
  assert.deepEqual(report, { ...auditOffline(artifacts), auditedAt: report.auditedAt });
  assert.equal(JSON.parse(messages[3].result.content[0].text).artifacts.title, 'Synthetic');
});

test('MCP rejects incomplete, oversized, mixed or unexpected arguments before DNS or HTTPS', () => {
  const invalid = [
    ...[undefined, null, '', ' \n\t ', [], {}, false, 1, ...malformedHTML].map((html) => call(offline, { url, html })),
    ...[null, [], undefined, {}, '', { url: [url], html }, { html }, { url: 'file:///PRIVATE', html },
      { url: 'https://user:PRIVATE@fixture.example.com', html }, { url, html, extra: true },
      { url, html, robots: null }, { url, html, llms: [] }, { url, html, sitemap: 1 },
      { url, html, robots: '界'.repeat(Math.ceil(MAX_BYTES / 3)) }].map((args) => call(offline, args)),
    ...[undefined, null, {}, [], { url: [url] }, { url: 'https://localhost' }, { url: 'https:fixture.example.com' },
      { url, html }, { url, robots: '' }, { url, observations: [] }, { url, htlm: null },
      { url, constructor: 1 }, { url, ['__proto__']: {} }].map((args) => call(live, args)),
    call('audit_unknown', { url }), { ...call(live, { url }), params: { name: live, arguments: { url }, html } }
  ];
  const { messages } = mcp(invalid.map((r, id) => ({ ...r, id })));
  assert.equal(messages.length, invalid.length);
  for (const [id, message] of messages.entries()) {
    assert.equal(message.id, id);
    assert.equal(message.result.isError, true);
    assert.doesNotMatch(message.result.content[0].text, /findings|PRIVATE/);
  }
});

test('ambiguous MCP dispatch and notifications cannot trigger a live audit', () => {
  const request = JSON.stringify(call(live, { url }));
  const { messages } = mcp([
    request.replace('"name":', '"name":"audit_offline_artifacts","name":'),
    request.replace('"url":', '"u\\u0072l":"https://other.example.com","url":'),
    request.replace('"id":', '"\\u0069d":null,"id":'),
    { ...call(live, { url }), id: null },
    { ...call(live, { url }), id: false },
    { ...call(live, { url }), result: {} },
    { ...call(live, { url }), method: 'notifications/initialized' },
    { ...call(live, { url }), html },
    { ...call(live, { url }), jsonrpc: undefined },
    { ...call(live, { url }), id: undefined }
  ]);
  assert.equal(messages.length, 9);
  assert.ok(messages.every((m) => m.error));
});

test('stdio rejects inexact or noncanonical numeric IDs before live dispatch, without reusing ID 0', () => {
  const ping = (id) => ({ jsonrpc: '2.0', id, method: 'ping' });
  const request = JSON.stringify(call(live, { url }));
  const tokens = ['1e-400', '-1e-400', '0e0', '1E+0', '10e-1', '-0', '0.0', '1.0', '1.5',
    '1.0000000000000001', '9007199254740990.9', '9007199254740992', '-9007199254740992', '1e400'];
  const invalid = tokens.map(token => request.replace('"id":1', '"id":' + token));
  invalid.push(request.replace('"id":1', '"\\u0069d" \t: \r1e-400'));
  const malformed = ['01', '+1', '.5', '1.', '1e'].map(token => request.replace('"id":1', '"id":' + token));
  const valid = ['', '1e-400', '-0', '01', '界', -1, Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER];
  const { messages } = mcp([ping(0), ...invalid, ...malformed, ...valid.map(ping)]);
  assert.deepEqual(messages[0], { jsonrpc: '2.0', id: 0, result: {} });
  for (const [i, frame] of [...invalid, ...malformed].entries()) {
    const response = messages[i + 1];
    assert.equal(response.id, null, frame);
    assert.equal(response.error.code, i < invalid.length ? -32600 : -32700, frame);
  }
  assert.deepEqual(messages.slice(1 + invalid.length + malformed.length).map(m => [m.id, m.result]),
    valid.map(id => [id, {}]));
});

test('stdio rejects escaped lone surrogates before URL normalization or live dispatch', () => {
  const targets = [url + '\ud800', url + 'a\udc00b', url + '?q=\udfff', url + '#\udbff'];
  const { messages } = mcp(targets.flatMap((url, i) =>
    [call(live, { url }, 2 * i), call(offline, { url, html }, 2 * i + 1)]));
  assert.equal(messages.length, targets.length * 2);
  assert.ok(messages.every(m => m.result.isError));
  assert.equal(auditOffline({ url: url + '\ud83d\ude00', html }).url, url + '%F0%9F%98%80');
});

test('only the explicit MCP live tool with a public URL reaches both mocks', () => {
  const request = call(live, { url }, 0);
  request.params._meta = { id: 1.5, text: '"id":1e-400' };
  const frame = JSON.stringify(request).replace('"id":0', '"\\u0069d" :\t0 \r');
  const { calls, messages } = mcp([frame], { live: true });
  assertLive(calls);
  assert.equal(messages[0].id, 0);
  assert.equal(JSON.parse(messages[0].result.content[0].text).artifacts.title, 'Mock live');
});

test('CLI and MCP agree at the UTF-8 byte boundary for HTML', async (t) => {
  const cwd = await workspace(t);
  const atLimit = html + '<!--' + 'x'.repeat(MAX_BYTES - html.length - 7) + '-->';
  await fs.writeFile(path.join(cwd, 'input'), atLimit);
  const result = cli([url, '--html', 'input'], { cwd });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).artifacts.title, 'Synthetic');
  const { messages } = mcp([
    call(offline, { url, html: atLimit }),
    call(offline, { url, html: atLimit.slice(0, -1) + '界' }, 2)
  ]);
  assert.equal(JSON.parse(messages[0].result.content[0].text).artifacts.title, 'Synthetic');
  assert.equal(messages[1].result.isError, true);
});

test('published commands and tool descriptor agree with the two executable interfaces', async () => {
  const read = (name) => fs.readFile(new URL('../' + name, import.meta.url), 'utf8');
  const { interfaces } = JSON.parse(await read('public/ai-tool.json'));
  const { command, offline: local } = interfaces['local-cli'];
  assert.match(command, / --live$/);
  assert.match(local, / --html page\.html/);
  assert.doesNotMatch(local, /--live/);
  for (const filename of ['index.html', 'zh.html']) {
    const contents = await read(filename);
    assert.equal(contents.match(/<code id="command">([^<]+)<\/code>/)[1], command);
    assert.ok(contents.includes('--html page.html'));
  }
  for (const filename of ['README.md', 'public/guide.html', 'public/llms.txt']) {
    const contents = await read(filename);
    assert.ok(contents.includes(command));
    assert.ok(contents.includes(local.split(' --robots')[0]));
  }
  const { messages } = mcp([{ jsonrpc: '2.0', id: 1, method: 'tools/list' }]);
  const { tools } = messages[0].result;
  assert.equal(interfaces.mcp.maxRequestBytes, 8 * 1024 * 1024);
  assert.equal(interfaces.mcp.tools.find(t => t.name === offline).maxBytesPerArtifact, MAX_BYTES);
  for (const spec of interfaces.mcp.tools) {
    const { inputSchema } = tools.find((tool) => tool.name === spec.name);
    assert.deepEqual(Object.keys(inputSchema.properties), Object.keys(spec.input));
    assert.deepEqual(inputSchema.required, spec.required);
    assert.equal(inputSchema.additionalProperties, spec.additionalProperties);
  }
});

test('stdio keeps CR whitespace and nested live requests inside the offline frame', () => {
  const nested = JSON.stringify(call(live, { url }, 99));
  const outer = call(offline, { url, html }, 7);
  outer.params._meta = { nested: null };
  const frame = JSON.stringify(outer).replace('null', '\r' + nested + '\r');
  const notification = JSON.stringify({ ...outer, id: undefined }).replace('null', '\r' + nested + '\r');
  const { messages } = mcp(Buffer.from(frame + '\r\n' + notification + '\n'));
  assert.deepEqual(messages.map(m => m.id), [7]);
  assert.equal(JSON.parse(messages[0].result.content[0].text).artifacts.title, 'Synthetic');
});

test('stdio rejects malformed frames and never interprets partial data as a live request', () => {
  const request = JSON.stringify(call(live, { url }));
  const malformed = Buffer.from(request.replace('example.com/', 'example.com/x'));
  malformed[malformed.indexOf('/x') + 1] = 0xff;
  const { messages } = mcp(Buffer.concat([
    malformed, Buffer.from('\n' + request + '\r' + request + '\n'),
    Buffer.from('{\r' + request + '\r}\n' + request.slice(0, -1) + '\n'),
    Buffer.from(JSON.stringify(call(offline, { url, html }, 3)) + '\r\n'),
    Buffer.from(request)
  ]));
  assert.deepEqual(messages.map(m => m.id), [null, null, null, null, 3, null]);
  assert.ok(messages.filter(m => m.id === null).every(m => m.error.code === -32700));
  assert.equal(JSON.parse(messages[4].result.content[0].text).artifacts.title, 'Synthetic');
});

test('stdio rejects invalid UTF-8 and nested duplicate keys, then accepts valid Unicode', () => {
  const outer = call(offline, { url, html }, 'ok');
  const invalid = Buffer.from(JSON.stringify(outer));
  invalid[invalid.indexOf('Synthetic')] = 0xff;
  const liveCall = call(live, { url });
  liveCall.params._meta = { data: null };
  const raw = JSON.stringify(liveCall);
  const { messages } = mcp(Buffer.concat([
    invalid, Buffer.from('\n'),
    Buffer.from(raw.replace('null', '[{"a\\\"b":1,"a\\u0022b":2}]') + '\n'),
    Buffer.from(raw.replace('null', '['.repeat(129) + ']'.repeat(129)) + '\n'),
    Buffer.from(JSON.stringify(call(offline, { url, html: '<title>界�</title>' }, 'ok')) + '\r\n')
  ]));
  assert.deepEqual(messages.map(m => m.id), [null, null, null, 'ok']);
  assert.ok(messages.slice(0, 3).every(m => m.error.code === -32700));
  assert.equal(JSON.parse(messages[3].result.content[0].text).artifacts.title, '界�');
});

test('stdio bounds bytes across chunks, discards through LF and resumes on the next frame', () => {
  const limit = 8 * 1024 * 1024;
  const ping = JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'ping' });
  const liveRequest = JSON.stringify(call(live, { url }));
  const { messages } = mcp(Buffer.concat([
    Buffer.from(ping.padEnd(limit) + '\r\n'),
    Buffer.from(liveRequest.padEnd(limit + 1) + '\n'),
    Buffer.alloc(limit + 9, 32), Buffer.from('\r' + liveRequest + '\n' + ping + '\n')
  ]));
  assert.deepEqual(messages.map(m => m.id), [0, null, null, 0]);
  assert.ok(messages[1].error && messages[2].error);
});

test('invalid DNS labels and total length fail before CLI and MCP network calls', () => {
  const label = 'a'.repeat(63);
  const hosts = ['localhost..', 'example.com..', '.example.com', 'x..example.com',
    '-x.example.com', 'x-.example.com', label + 'x.example.com',
    [label, label, label, 'a'.repeat(62)].join('.'), 'x.internal.', '127.0.0.1.'];
  const urls = hosts.map(host => 'https://' + host + '/');
  for (const target of urls) {
    const result = cli([target, '--live']);
    assert.equal(result.status, 1, target);
    assert.equal(result.stdout, '');
  }
  const { messages } = mcp(urls.map((target, id) => call(live, { url: target }, id)));
  assert.equal(messages.length, urls.length);
  assert.ok(messages.every(m => m.result.isError));
});

test('CLI rejects duplicate observation fields, malformed citations and invalid dates before live I/O', async (t) => {
  const cwd = await workspace(t);
  const fields = '"model":"m","question":"q","date":"2026-12-29"';
  for (const entry of [
    '{"model":false,"m\\u006fdel":"m","question":"q","date":"2026-12-29"}',
    '{' + fields + ',"citations":false,"citations":[]}',
    '{' + fields + ',"citations":[{"url":false,"u\\u0072l":"' + url + '"}]}',
    ...[null, {}, [false], [{ url: [] }], ['bogus'], [url + '\ud800']]
      .map(citations => JSON.stringify({ ...observation, citations })),
    ...['2026-02-30', '2025-02-29', '2026-13-01', '2026-00-00', '2026-12-29Txyz',
      '2026-12-29T24:01', '2026-12-29T12:90:00Z', '2026-12-29T00:00:00+01:60']
      .map(date => JSON.stringify({ ...observation, date }))
  ]) {
    await fs.writeFile(path.join(cwd, 'notes'), '[' + JSON.stringify(observation) + ',' + entry + ']');
    const result = cli([url, '--live', '--observations', 'notes'], { cwd });
    assert.equal(result.status, 1, entry);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /observations/);
  }
});

test('offline page identity ignores fragments and keeps queries and original canonical evidence', async (t) => {
  const cwd = await workspace(t);
  const page = url + 'page?q=a%23b';
  const source = page + '#section';
  const markup = '<link rel="canonical" href="' + page + '">';
  await fs.writeFile(path.join(cwd, 'page'), markup);
  const cliResult = cli([source, '--html', 'page'], { cwd });
  assert.equal(cliResult.status, 0, cliResult.stderr);
  const { messages } = mcp([call(offline, { url: source, html: markup })]);
  const canonical = report => report.findings.find(f => f.id === 'canonical').state;
  for (const report of [JSON.parse(cliResult.stdout), JSON.parse(messages[0].result.content[0].text),
    auditOffline({ url: source, html: markup })]) {
    assert.equal(report.url, page);
    assert.equal(canonical(report), 'pass');
  }
  const target = page + '#other';
  const report = auditOffline({ url: source, html: '<link rel="canonical" href="' + target + '">' });
  assert.deepEqual(report.artifacts.canonical, [{ raw: target, resolved: target }]);
  assert.equal(canonical(report), 'pass');
  assert.equal(canonical(auditOffline({ url: url + 'page?q=c', html: markup })), 'warning');
});
