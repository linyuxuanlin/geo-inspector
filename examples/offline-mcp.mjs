// Local example for this package root and its fixed synthetic fixture only.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseStrictJSON } from '../src/strict-json.mjs';

const protocolVersion = '2025-06-18';
const offline = 'audit_offline_artifacts';
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const read = path => parseStrictJSON(decoder.decode(readFileSync(new URL(path, import.meta.url))));

// Pin the complete discovery schemas of this reviewed local server version.
// Do not derive expected values from the response being verified.
const frame = 'The complete JSON-RPC request must fit in 8388608 UTF-8 bytes (8 MiB), excluding LF or CRLF.';
const artifact = { type: 'string', maxLength: 2097152,
  description: 'Up to 2097152 UTF-8 bytes (2 MiB) after JSON decoding. maxLength counts characters.' };
const expectedSchemas = {
  audit_public_https: {
    type: 'object', description: frame,
    properties: { url: { type: 'string', pattern: '^[Hh][Tt][Tt][Pp][Ss]://' } },
    required: ['url'], additionalProperties: false
  },
  [offline]: {
    type: 'object', description: frame,
    properties: {
      url: { type: 'string', description: 'Absolute HTTP(S) source URL without credentials', minLength: 1 },
      html: { ...artifact, minLength: 1, pattern: String.raw`^(?![\s\S]*\u0000)[\s\S]*[^\s<]` },
      robots: artifact, sitemap: artifact, llms: artifact
    },
    required: ['url', 'html'], additionalProperties: false
  }
};
function verifyTools(result) {
  const { tools } = result;
  assert.deepEqual(result, { tools });
  assert.deepEqual(tools.map(t => t.name).sort(), [offline, 'audit_public_https']);
  for (const { name, inputSchema } of tools) assert.deepEqual(inputSchema, expectedSchemas[name]);
}

// Expect exactly one LF-terminated reply per request, with no pending data.
async function* replies(stream) {
  let frame = Buffer.alloc(0);
  for await (const chunk of stream) {
    frame = Buffer.concat([frame, chunk]);
    assert.ok(frame.length <= 1024 * 1024); // Only the small demo report is expected.
    const lf = frame.indexOf(10);
    if (lf < 0) continue;
    assert.equal(lf, frame.length - 1);
    yield parseStrictJSON(decoder.decode(frame));
    frame = Buffer.alloc(0);
  }
  assert.equal(frame.length, 0);
}

async function main() {
  assert.equal(process.argv.length, 2);
  const { name, version } = read('../package.json');
  assert.equal(name, 'geo-inspector');
  const { url, html, robots, sitemap, llms } = read('../public/demonstration.json');
  const server = fileURLToPath(new URL('../bin/mcp.mjs', import.meta.url));
  const child = spawn(process.execPath, [server], { stdio: ['pipe', 'pipe', 'inherit'], timeout: 10000 });
  const closed = once(child, 'close').catch(() => null);
  child.stdin.on('error', () => child.kill());
  const frames = replies(child.stdout);
  const send = message => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...message }) + '\n');
  async function request(id, method, params) {
    send({ id, method, params });
    const { value: reply, done } = await frames.next();
    assert.ok(!done);
    assert.deepEqual(reply, { jsonrpc: '2.0', id, result: reply.result });
    assert.ok(reply.result && typeof reply.result === 'object' && !Array.isArray(reply.result));
    return reply.result;
  }

  try {
    const init = await request('init', 'initialize', {
      protocolVersion, capabilities: {}, clientInfo: { name: 'geo-inspector-demo', version }
    });
    assert.deepEqual(init, { protocolVersion, capabilities: { tools: {} }, serverInfo: { name, version } });
    send({ method: 'notifications/initialized' });
    verifyTools(await request('list', 'tools/list', {}));
    const result = await request('audit', 'tools/call', {
      name: offline, arguments: { url, html, robots, sitemap, llms }
    });
    child.stdin.end();
    assert.equal((await frames.next()).done, true);
    assert.deepEqual(await closed, [0, null]);
    const [{ text }] = result.content;
    assert.equal(typeof text, 'string');
    assert.deepEqual(result, { content: [{ type: 'text', text }] });
    const report = parseStrictJSON(text);
    assert.equal(report.url, url);
    assert.equal(report.version, version);
    assert.equal(report.findings.length, 19);
    assert.equal(report.artifacts.title, 'Fixture Workshop');
    assert.ok(report.findings.some(f => f.id === 'indexability' && f.state === 'warning'));
    assert.ok(report.findings.some(f => f.id === 'http-status' && f.state === 'unknown'));
    console.log(text);
  } finally {
    if (!child.stdin.writableEnded) child.stdin.end();
    await closed;
  }
}

main().catch(() => {
  console.error('Offline MCP demonstration failed. Check the package root, server identity and tools.');
  process.exitCode = 1;
});
