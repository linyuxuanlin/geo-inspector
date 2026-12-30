import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const preload = new URL('./intercept.mjs', import.meta.url).href;
const bin = new URL('../../bin/', import.meta.url);

export function run(program, args, { input, cwd, live = false } = {}) {
  const executable = fileURLToPath(new URL(program + '.mjs', bin));
  const child = spawnSync(process.execPath, ['--import', preload, executable, ...args], {
    cwd, input, env: {}, encoding: 'utf8', timeout: 15000
  });
  assert.ifError(child.error);
  const trace = child.stderr.match(/^TRACE (.*)$/m);
  assert.ok(trace, child.stderr);
  const calls = JSON.parse(trace[1]);
  assert.equal(calls.unexpected, 0);
  if (!live) {
    assert.deepEqual(calls.dns, [], 'Unexpected DNS for ' + JSON.stringify(args));
    assert.deepEqual(calls.https, [], 'Unexpected HTTPS for ' + JSON.stringify(args));
  }
  return { ...child, calls, stderr: child.stderr.replace(trace[0], '').trim() };
}

export const cli = (args, options) => run('geo-inspector', args, options);

export function mcp(requests, options) {
  const input = Buffer.isBuffer(requests) ? requests :
    requests.map((r) => typeof r === 'string' ? r : JSON.stringify(r)).join('\n') + '\n';
  const result = run('mcp', [], { ...options, input });
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(result.calls.files, []);
  const messages = result.stdout.trim().split('\n').filter(Boolean).map(JSON.parse);
  return { ...result, messages };
}
