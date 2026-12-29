import { parse } from 'parse5';

const groups = {
  indexing: ['indexability', 'http-status', 'canonical', 'nofollow'],
  crawlers: ['robots', 'robots-format', 'search-crawlers'],
  discovery: ['sitemap', 'sitemap-xml', 'sitemap-page', 'llms', 'llms-content']
};
export function area(id) {
  return Object.keys(groups).find((key) => groups[key].includes(id)) || 'content';
}
export function artifact(id) {
  if (area(id) === 'crawlers') return 'robots';
  if (area(id) === 'discovery') return id.startsWith('llms') ? 'llms' : 'sitemap';
  return id === 'http-status' ? 'http' : 'html';
}
const rank = { critical: 0, high: 1, medium: 2, info: 3 };
const queue = { warning: 0, missing: 0, unknown: 1, pass: 2 };
export function reviewOrder(a, b) {
  return queue[a.state] - queue[b.state] || rank[a.priority] - rank[b.priority];
}

const robotsNames = ['robots', 'googlebot', 'bingbot', 'oai-searchbot', 'perplexitybot'];
function checks(node) {
  const attrs = Object.fromEntries(node.attrs.map((a) => [a.name, a.value.trim().toLowerCase()]));
  const name = attrs.name || attrs.property || attrs['http-equiv'];
  switch (node.tagName) {
    case 'html':
      return attrs.lang ? ['language'] : [];
    case 'title':
      return ['title'];
    case 'meta':
      if (robotsNames.includes(name)) return ['indexability', 'nofollow'];
      if (name === 'description') return ['description'];
      if (['og:title', 'og:description', 'og:url'].includes(name)) return ['social'];
      break;
    case 'link':
      if (attrs.rel?.split(/[\s,]+/).includes('canonical')) return ['canonical'];
      break;
    case 'script':
      if (attrs.type === 'application/ld+json') return ['schema'];
      break;
    case 'h1':
      return ['headings', 'h1'];
    case 'a':
      if (attrs.href) return ['crawl-links'];
      break;
    default:
      if (/^h[2-6]$/.test(node.tagName)) return ['headings'];
  }
  return [];
}

// Collect short, exact excerpts separately from the stable audit/export schema.
// Use parser locations so commented-out markup and script text never become tags.
export function htmlExcerpts(html) {
  const snippets = new Map();
  function visit(node) {
    if (node.tagName && node.sourceCodeLocation?.startTag) {
      const loc = node.sourceCodeLocation;
      const end = ['html', 'a'].includes(node.tagName) ? loc.startTag.endOffset : loc.endOffset;
      for (const id of checks(node)) {
        const list = snippets.get(id) || [];
        const text = html.slice(loc.startOffset, Math.min(end, loc.startOffset + 480));
        const item = {
          line: loc.startLine,
          offset: loc.startOffset,
          text,
          truncated: end - loc.startOffset > 480
        };
        const directive = node.attrs.find((a) => a.name === 'content')?.value || '';
        const relevant =
          (id === 'indexability' && /(?:^|[\s,])(noindex|none)(?:[\s,]|$)/i.test(directive)) ||
          (id === 'nofollow' && /(?:^|[\s,])(nofollow|none)(?:[\s,]|$)/i.test(directive));
        if (relevant) list.unshift(item);
        else if (list.length < 3) list.push(item);
        snippets.set(id, list.slice(0, 3));
      }
    }
    for (const child of node.childNodes || []) visit(child);
  }
  visit(parse(html, { sourceCodeLocationInfo: true }));
  return snippets;
}
