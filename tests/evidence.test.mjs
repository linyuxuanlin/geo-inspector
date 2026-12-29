import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { htmlExcerpts, artifact, reviewOrder, area } from '../src/evidence.mjs';
import { auditOffline } from '../src/offline.mjs';

test('source excerpts preserve real line numbers, ignore inert markup and surface the restrictive directive', () => {
  const directive = '<META name="robots" content="noindex">';
  const html = [
    '<!-- <title>fake</title> -->',
    '<script>"<link rel=canonical>"</script>',
    ...Array(4).fill('<meta name="robots" content="follow">'),
    directive,
    '<h1>&lt;Hello&gt;</h1>'
  ].join('\n');
  const found = htmlExcerpts(html);
  assert.equal(found.has('title'), false);
  assert.equal(found.has('canonical'), false);
  assert.equal(found.get('indexability').length, 3);
  assert.deepEqual(found.get('indexability')[0], {
    line: 7,
    offset: html.indexOf(directive),
    text: directive,
    truncated: false
  });
  assert.equal(found.get('h1')[0].text, '<h1>&lt;Hello&gt;</h1>');
  assert.equal(htmlExcerpts('<title>' + 'A'.repeat(600) + '</title>').get('title')[0].truncated, true);
});
test('demo review order surfaces actionable items, preserves report states and separates sources', () => {
  const demo = JSON.parse(readFileSync(new URL('../public/demonstration.json', import.meta.url)));
  const report = auditOffline(demo);
  const rows = report.findings.slice().sort(reviewOrder);
  assert.deepEqual(report.counts, { pass: 11, warning: 6, missing: 1, unknown: 1 });
  assert.equal(rows[0].id, 'indexability');
  assert.equal(rows[7].state, 'unknown');
  assert.ok(rows.slice(8).every((x) => x.state === 'pass'));
  assert.equal(artifact('search-crawlers'), 'robots');
  assert.equal(artifact('sitemap-page'), 'sitemap');
  assert.equal(area('canonical'), 'indexing');
  assert.equal(area('llms-content'), 'discovery');
});
