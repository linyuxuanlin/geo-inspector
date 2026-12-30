import test from 'node:test';
import assert from 'node:assert/strict';
import { runInNewContext } from 'node:vm';
import { setImmediate } from 'node:timers/promises';
import { build } from 'vite';
import { MAX_BYTES } from '../src/offline.mjs';

// Exercise the actual form, file and export handlers in memory. Only stub the
// DOM operations used by the workspace, with no server, clipboard or downloads.
async function workspace() {
  const [{ output }] = await build({
    configFile: false, envFile: false, publicDir: false, logLevel: 'silent',
    build: { write: false, minify: false, lib: { entry: 'src/app.mjs', name: 'app', formats: ['iife'] } }
  });
  const elements = new Map();
  const exported = [];
  const element = () => ({
    value: '', dataset: {}, children: [],
    classList: { toggle() {}, contains() { return false; }, remove() {} },
    setAttribute() {}, addEventListener() {}, focus() {}, scrollIntoView() {},
    replaceChildren(...nodes) { this.children = nodes; },
    append(...nodes) { this.children.push(...nodes); },
    click() { exported.push(this.download); }
  });
  const get = id => {
    if (!elements.has(id)) elements.set(id, element());
    return elements.get(id);
  };
  const document = {
    documentElement: { lang: 'en' }, getElementById: get,
    querySelectorAll: () => [], createElement: element, createElementNS: element
  };
  runInNewContext(output.find(item => item.type === 'chunk').code, {
    document, innerWidth: 800, URL, Blob, TextEncoder, TextDecoder, setTimeout,
    navigator: { clipboard: { writeText() { exported.push('copy'); } } }
  });
  return { get, exported };
}

test('file replacement immediately retires input, report and exports even if reading fails', async () => {
  const { get, exported } = await workspace();
  const choose = file => get('file-html').onchange({ target: { files: [file] } });
  const run = () => get('audit-form').onsubmit({ preventDefault() {} });
  const valid = new File(['<title>Old</title>'], 'old.html');
  get('url').value = 'https://fixture.example.com/';
  const assertCleared = () => {
    assert.equal(get('html').value, '');
    assert.equal(get('name-html').textContent, '');
    assert.equal(get('report').hidden, true);
    assert.equal(get('report-actions').hidden, true);
    assert.equal(get('findings').children.length, 0);
    for (const id of ['export-json', 'export-md', 'copy-report']) get(id).onclick();
    assert.deepEqual(exported, []);
  };
  for (const bad of [{ size: MAX_BYTES + 1 }, new File([Uint8Array.of(0xff)], 'bad.html'),
    new File([' '], 'empty.html'), new File(['<'], 'broken.html'), new File(['\0'], 'nul.html')]) {
    choose(valid);
    await setImmediate();
    run();
    assert.equal(get('report').hidden, false, get('input-status').textContent);
    assert.equal(get('name-html').textContent, valid.name);
    choose(bad);
    assert.equal(get('run').disabled, true);
    assertCleared();
    await setImmediate();
    assert.equal(get('run').disabled, false);
    assertCleared();
    run();
    assertCleared();
  }

  // A rejected drop supersedes an older read that has yet to complete.
  const slow = Promise.withResolvers();
  choose({ size: 5, arrayBuffer: () => slow.promise });
  get('artifact-html').ondrop({ preventDefault() {}, dataTransfer: { files: [valid, valid] } });
  slow.resolve(await valid.arrayBuffer());
  await setImmediate();
  assertCleared();
  assert.equal(get('run').disabled, false);
});
