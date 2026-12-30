#!/usr/bin/env node
import { version } from '../src/version.mjs';
import fs from 'node:fs/promises';
import { dirname } from 'node:path';
import { auditURL, validateURL } from '../src/network.mjs';
import { importObservation } from '../src/core.mjs';
import { parseStrictJSON } from '../src/strict-json.mjs';
import { artifactKeys, auditOffline, markdown, MAX_BYTES, validateSourceURL } from '../src/offline.mjs';

const usage = `geo-inspector URL --html FILE [--robots FILE] [--sitemap FILE] [--llms FILE]
geo-inspector URL --live
geo-inspector --help | --version
Both modes accept [--observations FILE] [--format json|md] [--output FILE].
Use space-separated arguments. Offline mode reads local files and never fetches the URL.
Only use --live with explicit authorization to request a public HTTPS site.`;

function parseArgs([raw, ...args]) {
  if (!raw || raw.startsWith('-')) throw Error(usage);
  const options = Object.create(null);
  const allowed = [...artifactKeys, 'live', 'observations', 'format', 'output'];
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    const key = token.slice(2);
    if (!token.startsWith('--') || !allowed.includes(key))
      throw Error('Unexpected argument. Use --help for supported options.');
    if (Object.hasOwn(options, key)) throw Error('Duplicate option --' + key);
    if (key === 'live') {
      options.live = true;
      continue;
    }
    const value = args[++i];
    if (!value?.trim() || value.trimStart().startsWith('-') || /[\x00-\x1f\x7f]/.test(value))
      throw Error('--' + key + ' requires a value.');
    if (key !== 'format' && value.endsWith('/')) throw Error('--' + key + ' requires a file path.');
    options[key] = value;
  }
  options.format ??= 'json';
  if (!['json', 'md'].includes(options.format)) throw Error('Use --format json or --format md.');
  if (options.live && artifactKeys.some((key) => Object.hasOwn(options, key)))
    throw Error('--live cannot be combined with local source files.');
  if (!options.live && !options.html) throw Error('Supply --html FILE for offline use or --live for public HTTPS.');
  const source = validateSourceURL(raw);
  options.url = options.live ? validateURL(source.href).href : source.href;
  return options;
}

async function read(file) {
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = fs.constants;
  let handle;
  try {
    handle = await fs.open(file, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
    const stat = await handle.stat();
    if (!stat.isFile() || stat.size > MAX_BYTES) throw Error();
    // Bound the read even if the file grows after stat. The end offset is inclusive.
    const chunks = [];
    for await (const chunk of handle.createReadStream({ end: MAX_BYTES, autoClose: false }))
      chunks.push(chunk);
    const data = Buffer.concat(chunks);
    if (data.length > MAX_BYTES) throw Error();
    return new TextDecoder('utf-8', { fatal: true }).decode(data);
  } catch {
    throw Error('Use a readable regular UTF-8 file up to 2 MB, without symlinks.');
  } finally {
    await handle?.close();
  }
}

async function readObservations(file) {
  const text = await read(file);
  try {
    const items = parseStrictJSON(text);
    if (!Array.isArray(items) || items.length > 30) throw Error();
    // analyze() imports these at report time. Check every entry before live I/O.
    for (const item of items) {
      if (typeof item?.model !== 'string' || typeof item.question !== 'string' ||
          typeof item.date !== 'string' || (item.response !== undefined && typeof item.response !== 'string'))
        throw Error();
      if (item.citations !== undefined) {
        if (!Array.isArray(item.citations)) throw Error();
        for (const citation of item.citations)
          validateSourceURL(typeof citation === 'string' ? citation : citation?.url);
      }
      importObservation(item);
    }
    return items;
  } catch {
    throw Error('Expected a JSON array of up to 30 valid observations.');
  }
}

async function checkOutput(file) {
  try {
    await fs.lstat(file);
  } catch (error) {
    if (error.code === 'ENOENT') {
      try {
        await fs.access(dirname(file), fs.constants.W_OK | fs.constants.X_OK);
        return;
      } catch {}
    }
  }
  throw Error('Choose a new output file in a writable directory.');
}

async function main(args) {
  if (args.length === 1 && args[0] === '--help') return console.log(usage);
  if (args.length === 1 && args[0] === '--version') return console.log(version);
  const options = parseArgs(args);
  const { url, live, output, format } = options;
  if (output) await checkOutput(output);
  const observations = options.observations ? await readObservations(options.observations) : [];
  let report;
  if (live) {
    report = await auditURL(url, { observations });
  } else {
    const input = { url, observations };
    for (const key of artifactKeys) if (options[key]) input[key] = await read(options[key]);
    report = auditOffline(input);
  }
  const result = format === 'md' ? markdown(report) : JSON.stringify(report, null, 2);
  if (!output) return console.log(result);
  try {
    await fs.writeFile(output, result + '\n', { flag: 'wx', mode: 0o600 });
  } catch {
    throw Error('Could not create output file. Existing files are never overwritten.');
  }
}

try {
  await main(process.argv.slice(2));
} catch (error) {
  console.error('GEO Inspector:', error.message);
  process.exitCode = 1;
}
