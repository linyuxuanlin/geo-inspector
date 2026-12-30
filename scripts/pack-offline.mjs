// Run with npm run pack:offline. Only npm's offline builder may use a warm cache.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { verifyInstall } from './verify-install.mjs';

const root = join(import.meta.dirname, '..');
const hash = data => createHash('sha256').update(data).digest('hex');
const json = value => JSON.stringify(value, null, 2) + '\n';
const read = file => {
  assert.equal(realpathSync(file), file, 'Unexpected symlink: ' + file);
  assert.ok(lstatSync(file).isFile(), file);
  return readFileSync(file);
};
const manifest = read(join(root, 'package.json'));
const pkg = JSON.parse(manifest);
const lock = read(join(root, 'package-lock.json'));
const { packages } = JSON.parse(lock);
const { name, version, dependencies } = pkg;
assert.equal(name, 'geo-inspector');
assert.match(version, /^\d+\.\d+\.\d+$/);
for (const key of ['name', 'version', 'dependencies', 'bundleDependencies', 'bin'])
  assert.deepEqual(pkg[key], packages[''][key]);
assert.deepEqual(pkg.bundleDependencies, Object.keys(dependencies));

const runtime = Object.entries(packages).filter(([path, entry]) => path && !entry.dev);
const moduleName = path => path.slice('node_modules/'.length);
const names = runtime.map(([path]) => moduleName(path));
function pinned(deps) {
  return Object.fromEntries(Object.keys(deps).map(dep => {
    assert.ok(names.includes(dep), dep);
    return [dep, packages['node_modules/' + dep].version];
  }));
}
assert.deepEqual(pinned(dependencies), dependencies);
const notices = read(join(root, 'THIRD_PARTY_NOTICES.md')).toString();
for (const [path, entry] of runtime) {
  // This release supports a flat, registry-only JS graph. Review any new layout.
  assert.match(path, /^node_modules\/(?:@[\w-]+\/)?[\w-][\w.-]*$/);
  assert.ok(entry.inBundle && !entry.link && !entry.hasInstallScript && !entry.optional);
  assert.match(entry.integrity, /^sha512-[A-Za-z0-9+/]{86}==$/);
  assert.ok(entry.resolved.startsWith('https://registry.npmjs.org/'));
  assert.ok(['MIT', 'BSD-2-Clause'].includes(entry.license));
  assert.ok(notices.includes(`| ${moduleName(path)} | ${entry.version} | ${entry.license} |`), path);
}

const temp = realpathSync(mkdtempSync(join(tmpdir(), 'geo-pack-')));
const preload = new URL('../tests/fixtures/intercept.mjs', import.meta.url).href;
function run(cwd, command, args, { input, status = 0, processes = 1, cache } = {}) {
  const { error, stdout, stderr, status: actual } = spawnSync(command, args, {
    cwd, input, encoding: 'utf8', timeout: 60000, env: {
      HOME: temp, PATH: dirname(process.execPath), TMPDIR: temp,
      NODE_OPTIONS: '--import=' + preload,
      npm_config_userconfig: join(temp, 'no-user-config'),
      npm_config_globalconfig: join(temp, 'no-global-config'),
      npm_config_cache: cache, npm_config_update_notifier: 'false'
    }
  });
  assert.ifError(error);
  assert.equal(actual, status, stderr);
  const traces = [...stderr.matchAll(/^TRACE (.*)$/gm)].map(m => JSON.parse(m[1]));
  assert.equal(traces.length, processes, stderr);
  for (const { dns, https, unexpected } of traces)
    assert.deepEqual({ dns, https, unexpected }, { dns: [], https: [], unexpected: 0 });
  return stdout;
}

function npm(cwd, args, cache = process.env.npm_config_cache) {
  assert.ok(process.env.npm_execpath && cache, 'Use npm run pack:offline');
  return run(cwd, process.execPath, [process.env.npm_execpath, ...args,
    '--offline', '--ignore-scripts', '--no-audit', '--no-fund', '--logs-max=0'], { cache });
}

function build(stage) {
  mkdirSync(stage);
  const sources = {};
  for (const path of pkg.files) {
    assert.match(path, /^(?:[\w-]+\/)*[\w-]+(?:\.[\w-]+)*$/);
    const data = read(join(root, path));
    sources[path] = hash(data);
    mkdirSync(dirname(join(stage, path)), { recursive: true });
    writeFileSync(join(stage, path), data, { mode: path.startsWith('bin/') ? 0o755 : 0o644 });
  }
  writeFileSync(join(stage, 'package.json'), manifest);
  writeFileSync(join(stage, 'package-lock.json'), lock);
  npm(stage, ['ci', '--omit=dev', '--no-bin-links']);

  const archives = {};
  for (const [path, entry] of runtime) {
    const file = join(stage, path, 'package.json');
    const meta = JSON.parse(read(file));
    assert.equal('node_modules/' + meta.name, path);
    for (const key of ['version', 'license', 'dependencies']) assert.deepEqual(meta[key], entry[key]);
    for (const hook of ['preinstall', 'install', 'postinstall', 'prepare'])
      assert.ok(!Object.hasOwn(meta.scripts ?? {}, hook), path);
    if (meta.name === '@nodable/entities') {
      assert.match(meta.author, /^Amit Gupta /);
      assert.match(read(join(stage, path, 'README.md')).toString(), /## License\s+MIT/);
    } else {
      const license = read(join(stage, path, 'LICENSE')).toString();
      assert.match(license, /copyright/i);
      assert.ok(license.includes(meta.license === 'MIT' ? 'Permission is hereby granted' : 'Redistribution and use'));
    }
    delete meta.devDependencies;
    delete meta.scripts;
    delete meta.bin;
    if (meta.dependencies) meta.dependencies = pinned(meta.dependencies);
    archives[path] = {
      version: entry.version, license: entry.license, resolved: entry.resolved,
      integrity: entry.integrity, dependencies: meta.dependencies
    };
    writeFileSync(file, json(meta));
  }
  const { devDependencies, scripts, ...dist } = pkg;
  dist.files = [...pkg.files, 'runtime-lock.json'];
  writeFileSync(join(stage, 'package.json'), json(dist));
  writeFileSync(join(stage, 'runtime-lock.json'), json({
    name, version, repository: pkg.repository.url, lockfileSha256: hash(lock),
    sourceManifestSha256: hash(manifest), sources, dependencies, packages: archives
  }));

  const [pack] = JSON.parse(npm(stage, ['pack', '--json']));
  assert.equal(pack.filename, name + '-' + version + '.tgz');
  assert.deepEqual(pack.bundled.sort(), [...names].sort());
  const files = pack.files.map(f => f.path);
  assert.deepEqual(files.filter(path => !path.startsWith('node_modules/')).sort(),
    [...dist.files, 'package.json'].sort());
  for (const path of files) {
    if (path.startsWith('node_modules/')) {
      assert.ok(runtime.some(([dep]) => path.startsWith(dep + '/')), path);
      assert.match(moduleName(path), /^(?:@?[\w.-]+\/)+(?:LICENSE|[\w.-]+\.(?:js|cjs|json|md|ts|cts|map))$/);
      assert.ok(!path.includes('/node_modules/') && !path.includes('/.'), path);
    }
    const body = read(join(stage, path)).toString();
    assert.ok(!body.includes(root) && !body.includes(temp), path);
    const sensitive = /\/Users\/|\/home\/|\/private\/|_authToken|BEGIN [A-Z ]*PRIVATE KEY|(?:ghp_|github_pat_|npm_)[a-zA-Z0-9]{20,}/;
    assert.ok(!sensitive.test(body), 'Check for private data in ' + path);
  }
  return { files, filename: pack.filename, bytes: read(join(stage, pack.filename)) };
}

try {
  const stage = join(temp, 'first');
  const { bytes, filename, files } = build(stage);
  assert.equal(hash(build(join(temp, 'second')).bytes), hash(bytes), 'Builds differ');
  verifyInstall({ temp, stage, files, filename, npm, run, pkg });
  const out = join(root, 'release');
  mkdirSync(out, { recursive: true });
  assert.equal(realpathSync(out), out);
  const checksum = hash(bytes) + '  ' + filename + '\n';
  for (const [file, data] of [[filename, bytes], [filename + '.sha256', checksum]]) {
    const target = join(out, file);
    rmSync(target, { force: true });
    writeFileSync(target, data, { flag: 'wx' });
  }
  console.log(`Two identical builds, ${files.length} files, ${names.length} dependencies. Cold installation passed.`);
  console.log(checksum.trimEnd());
} finally {
  rmSync(temp, { recursive: true, force: true });
}
