import { analyze, markdown } from './core.mjs';
import { htmlContent, loneSurrogate } from './input.mjs';

export const MAX_BYTES = 2 * 1024 * 1024;
export const artifactKeys = Object.freeze(['html', 'robots', 'sitemap', 'llms']);

// Validate the source identity before the CLI opens any files. URL() alone
// coerces arrays and repairs inputs such as "https:example.com".
export function validateSourceURL(raw) {
  const error = 'Enter an absolute HTTP(S) source URL without credentials.';
  if (typeof raw !== 'string' || loneSurrogate.test(raw) ||
      !/^https?:\/\/[^/?#]/i.test(raw) || /[\\\s\x00-\x1f\x7f]/.test(raw))
    throw Error(error);
  let url;
  try {
    url = new URL(raw);
  } catch {
    throw Error(error);
  }
  if (url.username || url.password) throw Error(error);
  url.hash = '';
  return url;
}

export function auditOffline({ url, html, robots, sitemap, llms, observations = [] }) {
  const source = validateSourceURL(url);
  if (typeof html !== 'string' || !htmlContent.test(html))
    throw Error('Supply HTML without NUL characters and with content beyond whitespace and "<".');
  for (const [key, value] of Object.entries({ html, robots, sitemap, llms })) {
    if (value !== undefined && (typeof value !== 'string' || new TextEncoder().encode(value).length > MAX_BYTES))
      throw Error(key + ' must be text up to 2 MB.');
  }
  if (!Array.isArray(observations) || observations.length > 30)
    throw Error('At most 30 user-supplied observations.');
  const wrap = (body) => body?.trim() ? { body } : undefined;
  return analyze({
    url: source.href, html, robots: wrap(robots), sitemap: wrap(sitemap), llms: wrap(llms), observations
  });
}

export async function readOfflineFile(file) {
  if (!file || file.size > MAX_BYTES) throw Error('File must be 2 MB or less.');
  return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
}

export { markdown };
