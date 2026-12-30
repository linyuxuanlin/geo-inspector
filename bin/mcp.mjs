#!/usr/bin/env node
import { version } from '../src/version.mjs';
import { parseStrictJSON } from '../src/strict-json.mjs';
import { htmlContent } from '../src/input.mjs';
import { auditURL } from '../src/network.mjs';
import { artifactKeys, auditOffline, MAX_BYTES, validateSourceURL } from '../src/offline.mjs';

const MAX_FRAME_BYTES = 8 * 1024 * 1024;
const frameLimit = `The complete JSON-RPC request must fit in ${MAX_FRAME_BYTES} UTF-8 bytes (8 MiB), excluding LF or CRLF.`;
const tools = [
  {
    name: 'audit_public_https',
    description: 'Sends live requests to a public HTTPS site. Use only for an explicitly authorized live audit.',
    inputSchema: {
      type: 'object',
      description: frameLimit,
      properties: { url: { type: 'string', pattern: '^[Hh][Tt][Tt][Pp][Ss]://' } },
      required: ['url'],
      additionalProperties: false
    }
  },
  {
    name: 'audit_offline_artifacts',
    description: 'Analyze supplied text locally without fetching. Each artifact is limited to 2 MiB of UTF-8.',
    inputSchema: {
      type: 'object',
      description: frameLimit,
      properties: {
        url: { type: 'string', description: 'Absolute HTTP(S) source URL without credentials', minLength: 1 },
        ...Object.fromEntries(artifactKeys.map((key) => [key, {
          type: 'string', maxLength: MAX_BYTES,
          description: `Up to ${MAX_BYTES} UTF-8 bytes (2 MiB) after JSON decoding. maxLength counts characters.`,
          ...(key === 'html' ? { minLength: 1, pattern: htmlContent.source } : {})
        }]))
      },
      required: ['url', 'html'],
      additionalProperties: false
    }
  }
];

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

async function callTool(params) {
  if (!isObject(params) || Object.keys(params).some((k) => !['name', 'arguments', '_meta'].includes(k)) ||
      (Object.hasOwn(params, '_meta') && !isObject(params._meta)))
    throw Error('Invalid tool parameters.');
  const tool = tools.find((t) => t.name === params.name);
  if (!tool) throw Error('Unknown tool.');
  const args = params.arguments;
  const { properties, required } = tool.inputSchema;
  if (!isObject(args) || Object.keys(args).some((k) => !Object.hasOwn(properties, k)))
    throw Error('Expected an object with only the listed tool arguments.');
  for (const key of required) {
    if (!Object.hasOwn(args, key)) throw Error('Missing required argument: ' + key);
  }
  for (const key of Object.keys(args)) {
    if (typeof args[key] !== properties[key].type) throw Error(key + ' must be text.');
  }

  if (tool.name === 'audit_offline_artifacts') return auditOffline(args);
  if (tool.name === 'audit_public_https') return auditURL(validateSourceURL(args.url).href);
  throw Error('Unknown tool.');
}

// CR is JSON whitespace, never a frame boundary. Keep one extra byte for
// CRLF and discard oversized frames through the next LF, including any suffix.
async function* frames(input) {
  const buffer = Buffer.allocUnsafe(MAX_FRAME_BYTES + 1);
  let size = 0;
  for await (const chunk of input) {
    let start = 0;
    while (start < chunk.length) {
      const lf = chunk.indexOf(0x0a, start);
      const end = lf < 0 ? chunk.length : lf;
      const length = end - start;
      if (size + length <= buffer.length) chunk.copy(buffer, size, start, end);
      size = Math.min(size + length, buffer.length + 1);
      if (lf < 0) break;
      if (size && size <= buffer.length && buffer[size - 1] === 0x0d) size--;
      yield size <= MAX_FRAME_BYTES ? buffer.subarray(0, size) : null;
      size = 0;
      start = lf + 1;
    }
  }
  if (size) yield null; // EOF before LF
}

function reply(id, result, error) {
  if (id !== undefined)
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, ...(error ? { error } : { result }) }) + '\n');
}

const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
for await (const frame of frames(process.stdin)) {
  let m, idToken;
  try {
    if (!frame) throw Error('Invalid frame');
    const text = decoder.decode(frame);
    m = parseStrictJSON(text, (key, offset) => {
      // A safe parsed value alone can conceal rounding (e.g. 1e-400 becomes 0).
      if (key === 'id') idToken = /^\s*(-?\d[^\s,}]*)/.exec(text.slice(offset))?.[1];
    });
  } catch {
    reply(null, null, { code: -32700, message: 'Invalid request' });
    continue;
  }
  if (!isObject(m) || m.jsonrpc !== '2.0' || typeof m.method !== 'string' ||
      Object.keys(m).some((k) => !['jsonrpc', 'method', 'id', 'params'].includes(k)) ||
      (Object.hasOwn(m, 'params') && !isObject(m.params)) ||
      (Object.hasOwn(m, 'id') && typeof m.id !== 'string' &&
        (!Number.isSafeInteger(m.id) || idToken !== String(m.id)))) {
    reply(null, null, { code: -32600, message: 'Invalid request' });
    continue;
  }
  // Notifications never authorize a tool call or receive a response.
  if (!Object.hasOwn(m, 'id')) continue;
  if (m.method === 'initialize') {
    reply(m.id, {
      protocolVersion: m.params?.protocolVersion || '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'geo-inspector', version }
    });
  } else if (m.method === 'ping') reply(m.id, {});
  else if (m.method === 'tools/list') reply(m.id, { tools });
  else if (m.method === 'tools/call') {
    try {
      const report = await callTool(m.params);
      reply(m.id, { content: [{ type: 'text', text: JSON.stringify(report, null, 2) }] });
    } catch (error) {
      reply(m.id, { isError: true, content: [{ type: 'text', text: error.message }] });
    }
  } else reply(m.id, null, { code: -32601, message: 'Method not found' });
}
