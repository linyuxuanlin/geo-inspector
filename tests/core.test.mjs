import test from 'node:test';import assert from 'node:assert/strict';import {parseRobots,robotsDecision,parseSitemap,analyze,markdown,importObservation} from '../src/core.mjs';
const url='https://fixture.example.com/';
const html='<!doctype html><html lang="en"><head><title>Fixture tool</title><meta name="description" content="A synthetic page"><link rel="canonical" href="'+url+'"><meta property="og:title" content="Fixture"><meta property="og:description" content="Demo"><meta property="og:url" content="'+url+'"><script type="application/ld+json">{"@context":"https://schema.org","@type":"SoftwareApplication"}</script></head><body><h1>Fixture tool</h1><h2>How to use it</h2><a href="/guide">Guide</a><a href="https://elsewhere.com/">External</a></body></html>';
test('robots exact matching, wildcard, allow ties, user-agent precedence and anchor',()=>{
 const r='User-agent: *\nDisallow: /private\nAllow: /private\nDisallow: /*.pdf$\nSitemap: https://fixture.example.com/sitemap.xml\nUser-agent: OAI-SearchBot\nDisallow: /secret';
 assert.equal(parseRobots(r).sitemaps.length,1);assert.equal(robotsDecision(r,'Googlebot',url+'private').allowed,true);assert.equal(robotsDecision(r,'Googlebot',url+'file.pdf').allowed,false);assert.equal(robotsDecision(r,'Googlebot',url+'file.pdf?download').allowed,true);assert.equal(robotsDecision(r,'OAI-SearchBot',url+'secret').allowed,false);assert.equal(robotsDecision(r,'OAI-SearchBot',url+'file.pdf').allowed,true);
});
test('sitemap parses URLs, namespace, index, malformed XML and invalid loc',()=>{
 assert.equal(parseSitemap('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>'+url+'</loc></url></urlset>',url).valid,true);
 assert.equal(parseSitemap('<s:sitemapindex xmlns:s="https://schema.com"><s:sitemap><s:loc>https://fixture.example.com/a.xml</s:loc></s:sitemap></s:sitemapindex>',url).type,'sitemapindex');
 assert.equal(parseSitemap('<urlset><url></urlset>',url).valid,false);assert.equal(parseSitemap('<urlset><url><loc>/relative</loc></url></urlset>',url).malformed.length,1);
});
test('evidence-based full audit and markdown, no fabricated rating',()=>{
 const r=analyze({url,html,status:200,headers:{'content-type':'text/html'},robots:{status:200,body:'User-agent: *\nAllow: /'},sitemap:{status:200,body:'<urlset><url><loc>'+url+'</loc></url></urlset>'},llms:{status:404,body:''}});
 assert.equal(r.findings.find(x=>x.id==='canonical').state,'pass');assert.equal(r.findings.find(x=>x.id==='llms').state,'missing');assert.equal(r.artifacts.jsonld[0].types[0],'SoftwareApplication');assert.equal(r.artifacts.links.internalCount,1);assert.ok(markdown(r).includes('Actual AI citations cannot be inferred'));assert.equal('score' in r,false);
});
test('offline evidence unknown, duplicate canonical and invalid schema are detected',()=>{
 const r=analyze({url,html:html.replace('</head>','<link rel="canonical" href="/other"><meta name="robots" content="noindex,nofollow"><script type="application/ld+json">{broken</script></head>')});
 assert.equal(r.findings.find(x=>x.id==='http-status').state,'unknown');assert.equal(r.findings.find(x=>x.id==='indexability').priority,'critical');assert.equal(r.findings.find(x=>x.id==='canonical').state,'warning');assert.equal(r.findings.find(x=>x.id==='schema').state,'warning');assert.equal(r.findings.find(x=>x.id==='robots').state,'unknown');
});
test('observations preserve explicit evidence only',()=>{
 const o=importObservation({model:'example model',question:'example question',date:'2026-12-29',response:'Found https://fixture.example.com/guide.',citations:['https://fixture.example.com/','bogus']});
 assert.deepEqual(o.literalResponseURLs,['https://fixture.example.com/guide']);assert.deepEqual(o.userReportedCitations,[url]);assert.match(o.provenance,/not independently verified/);
 assert.throws(()=>importObservation({model:'x'}),/requires/);
});
