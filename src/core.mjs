import {parse} from 'parse5';
import {version} from './version.mjs';
import {XMLParser,XMLValidator} from 'fast-xml-parser';

export const AGENTS=['Googlebot','bingbot','OAI-SearchBot','ChatGPT-User','PerplexityBot','GPTBot','ClaudeBot','Claude-SearchBot'];
const trim=s=>String(s??'').trim();
const isHTML=s=>/^\s*(?:<!doctype\s+html|<html\b)/i.test(String(s||''));
const decodeXML=s=>String(s).replace(/&(?:amp|lt|gt|quot|apos);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"}[x]));
const lower=s=>trim(s).toLowerCase();
const pageURL=href=>href.split('#',1)[0];
const absolute=(s,base)=>{try{return new URL(s,base).href}catch{return null}};
const text=n=>n?.nodeName==='#text'?n.value:(n?.childNodes||[]).map(text).join('');
const attrs=n=>Object.fromEntries((n?.attrs||[]).map(a=>[a.name,a.value]));
const flatten=(n,l=[])=>{if(n?.tagName)l.push(n);for(const c of n?.childNodes||[])flatten(c,l);return l};
const tokens=x=>lower(x).split(/[\s,]+/).filter(Boolean);
const source=(kind,url,detail)=>({kind,url,detail});
const check=(id,title,state,priority,evidence,fix)=>({id,title,state,priority,evidence,fix});
const P=['critical','high','medium','info'];
const directiveTokens=s=>tokens(s);
const normPath=u=>{try{let x=new URL(u);return x.pathname+x.search}catch{return '/'}};
const robotRegexp=pattern=>new RegExp('^'+pattern.split('*').map((part,i,a)=>part.replace(/[.+?^{}()|[\]\\]/g,'\\$&').replace(/\$/g,i===a.length-1&&part.endsWith('$')?'$':'\\$')).join('.*'));
export function parseRobots(raw=''){
 let groups=[],group=null,sitemaps=[];
 for(const row of String(raw).split(/\r?\n/)){
  const line=row.split('#',1)[0].trim(),idx=line.indexOf(':');if(idx<0)continue;
  const key=lower(line.slice(0,idx)),value=trim(line.slice(idx+1));
  if(key==='sitemap'){if(value)sitemaps.push(value);continue}
  if(key==='user-agent'){if(!group||group.rules.length){group={agents:[],rules:[]};groups.push(group)}if(value)group.agents.push(lower(value));}
  else if(group&&(key==='allow'||key==='disallow')&&value&&value.startsWith('/'))group.rules.push({type:key,path:value});
 }
 return {groups,sitemaps};
}
export function robotsDecision(raw,agent,url){
 const {groups}=parseRobots(raw),a=lower(agent);
 let matches=groups.flatMap(g=>g.agents.map(s=>({s,g}))).filter(x=>x.s==='*'||a===x.s);
 if(!matches.length)return {agent,allowed:true,rule:null,matchedAgent:null};
 const specificity=Math.max(...matches.map(x=>x.s==='*'?0:x.s.length));matches=matches.filter(x=>(x.s==='*'?0:x.s.length)===specificity);
 const path=normPath(url);let rules=matches.flatMap(x=>x.g.rules).filter(r=>{try{return robotRegexp(r.path).test(path)}catch{return false}});
 rules.sort((a,b)=>b.path.replace(/[*$]/g,'').length-a.path.replace(/[*$]/g,'').length||(b.type==='allow'?1:0)-(a.type==='allow'?1:0));
 return {agent,allowed:rules[0]?.type!=='disallow',rule:rules[0]||null,matchedAgent:matches[0].s};
}
export function parseSitemap(raw,base){
 if(!trim(raw))return {valid:false,type:null,urls:[],error:'Empty XML'};
 if(/<!DOCTYPE|<!ENTITY/i.test(raw))return {valid:false,type:null,urls:[],error:'DTD and entity definitions are not supported'};
 if(XMLValidator.validate(raw)!==true)return {valid:false,type:null,urls:[],error:'XML is not well formed'};
 try{const obj=new XMLParser({removeNSPrefix:true,ignoreAttributes:true,processEntities:false}).parse(raw);
 const asArray=x=>x==null?[]:Array.isArray(x)?x:[x];
 const root=obj.urlset?'urlset':obj.sitemapindex?'sitemapindex':null;
 if(!root)return {valid:false,type:null,urls:[],error:'No urlset or sitemapindex root'};
 const entries=asArray(obj[root][root==='urlset'?'url':'sitemap']);
 const urls=entries.map(x=>decodeXML(trim(x?.loc))).filter(Boolean);return {valid:true,type:root,urls,entryCount:entries.length,malformed:urls.filter(u=>{try{return !['https:','http:'].includes(new URL(u).protocol)}catch{return true}}),sameOrigin:urls.filter(u=>{try{return new URL(u).origin===new URL(base).origin}catch{return false}}).length};
 }catch(e){return {valid:false,type:null,urls:[],error:e.message}}
}
function resourceKnown(r){return r&&Number.isInteger(r.status)}
function usable(r){return r&&((r.status>=200&&r.status<300)||(!resourceKnown(r)&&typeof r.body==='string'))}
const resourceURL=(r,base,name)=>r?.url||absolute('/'+name,base);
function resourceCheck(id,title,r,base,name,fix,priority='medium'){
 if(!r)return check(id,title,'unknown',priority,[source('input',absolute('/'+name,base),'Not supplied or fetched')],fix);
 if(!resourceKnown(r)&&!r.body)return check(id,title,'unknown',priority,[source('input',resourceURL(r,base,name),r.error||'Unavailable')],fix);
 return check(id,title,usable(r)?'pass':r.status===404?'missing':'warning',priority,[source('resource',resourceURL(r,base,name),resourceKnown(r)?'HTTP '+r.status:'User-provided content')],fix);
}
export function analyze({url,html,headers={},status,robots,sitemap,llms,observations=[]}){
 const base=pageURL(new URL(url).href);if(!/^https?:/.test(base))throw Error('An HTTP(S) source URL is required.');for(const input of [html,robots?.body,sitemap?.body,llms?.body])if(input!=null&&(typeof input!=='string'||new TextEncoder().encode(input).byteLength>2*1024*1024))throw Error('Text artifact must be at most 2 MB.');const parsed=parse(String(html||'')),nodes=flatten(parsed),by=t=>nodes.filter(n=>n.tagName===t);
 const meta=by('meta').map(attrs),links=by('link').map(attrs),getMeta=k=>meta.filter(m=>lower(m.name||m.property||m['http-equiv'])===k).map(m=>m.content||'');
 const title=trim(text(by('title')[0]));const descriptions=getMeta('description');const canon=links.filter(l=>tokens(l.rel).includes('canonical')).map(l=>({raw:l.href||'',resolved:absolute(l.href,base)}));
 const directives=[...getMeta('robots'),...getMeta('googlebot'),...getMeta('bingbot'),...getMeta('oai-searchbot'),...getMeta('perplexitybot')];
 const xrobots=Object.entries(headers).filter(([k])=>lower(k)==='x-robots-tag').map(([,v])=>Array.isArray(v)?v.join(', '):String(v));
 const noindex=[...directives,...xrobots].some(v=>directiveTokens(v).some(d=>['noindex','none'].includes(d)));
 const nofollow=[...directives,...xrobots].some(v=>directiveTokens(v).some(d=>['nofollow','none'].includes(d)));
 const headings=nodes.filter(n=>/^h[1-6]$/.test(n.tagName)).map(n=>({level:Number(n.tagName[1]),text:trim(text(n)).slice(0,240)}));
 const jsonld=by('script').filter(n=>lower(attrs(n).type)==='application/ld+json').map((n,index)=>{try{const v=JSON.parse(text(n));let types=[];function collect(x){if(!x||typeof x!=='object')return;if(Array.isArray(x)){x.forEach(collect);return}if(x['@type'])types.push(...(Array.isArray(x['@type'])?x['@type']:[x['@type']]).filter(t=>typeof t==='string'));if(x['@graph'])collect(x['@graph']);}collect(v);return {index,valid:true,types:[...new Set(types)]}}catch(e){return {index,valid:false,error:e.message}}});
 const baseTag=by('base')[0],linkBase=baseTag?absolute(attrs(baseTag).href,base)||base:base;
 const anchors=by('a').map(n=>({href:attrs(n).href,rel:attrs(n).rel||'',label:trim(text(n)).slice(0,120)})).filter(x=>x.href).map(a=>({...a,resolved:absolute(a.href,linkBase)})).filter(a=>a.resolved&&/^https?:/.test(a.resolved));
 const internal=anchors.filter(a=>new URL(a.resolved).origin===new URL(base).origin),external=anchors.filter(a=>new URL(a.resolved).origin!==new URL(base).origin);
 const issues=[];const add=(id,title,state,priority,detail,fix,kind='html',u=base)=>issues.push(check(id,title,state,priority,[source(kind,u,detail)],fix));
 add('http-status','Page HTTP status',status==null?'unknown':status>=200&&status<300?'pass':'warning','high',status==null?'HTML supplied offline; no HTTP response evidence':'HTTP '+status,'Check request status and redirects with the CLI.','http');
 add('title','Document title',title?'pass':'missing','high',title||'No nonempty <title> found','Write a unique, descriptive title matching page intent.');
 add('description','Meta description',descriptions.some(trim)?'pass':'missing','medium',descriptions.join(' | ')||'No meta description','Add a useful page-specific summary; output snippets remain search-engine decisions.');
 let canonState=!canon.length?'missing':canon.length!==1||!canon[0].raw||!canon[0].resolved||!/^https?:/.test(canon[0].resolved)?'warning':pageURL(canon[0].resolved)!==base?'warning':'pass';
 add('canonical','Canonical URL',canonState,'high',canon.length?canon.map(c=>c.raw+' → '+c.resolved).join(' | '):'No canonical link','Use one absolute canonical URL that matches the intended indexable page. Cross-page canonical may be deliberate.');
 add('indexability','Indexing directives',noindex?'warning':status==null?'unknown':'pass',noindex?'critical':'high',[...directives,...xrobots].join(' | ')||'No noindex observed in supplied HTML/headers','Review robots meta and X-Robots-Tag. Remove noindex only if the page should be discoverable. This is not proof of indexing.','directive');
 add('nofollow','Link following directives',nofollow?'warning':'pass','medium',[...directives,...xrobots].join(' | ')||'No global nofollow observed','Review whether global nofollow is intended.','directive');
 add('h1','Main heading',headings.filter(h=>h.level===1&&h.text).length===1?'pass':'warning','medium',JSON.stringify(headings.filter(h=>h.level===1)),'Use a clear main heading that describes the page.');
 const skips=headings.slice(1).filter((h,i)=>h.level>headings[i].level+1);
 add('headings','Heading organization',headings.length?skips.length?'warning':'pass':'missing','medium',JSON.stringify(headings.slice(0,30)),'Use headings that describe sections, without relying on visual styling alone.');
 add('schema','JSON-LD parseability',jsonld.length?jsonld.every(x=>x.valid)?'pass':'warning':'missing','medium',JSON.stringify(jsonld),'Add accurate structured data for the page type if useful; valid JSON is not schema validation or rich-result eligibility.');
 const og=['og:title','og:description','og:url'].map(k=>({name:k,values:getMeta(k)}));
 add('social','Open Graph essentials',og.every(x=>x.values.some(trim))?'pass':'warning','info',JSON.stringify(og),'Use accurate Open Graph title, description and URL for shared links.');
 add('crawl-links','Internal crawlable links',internal.length?'pass':'warning','medium',internal.length+' same-origin HTTP(S) anchors; '+external.length+' external anchors (not fetched)','Expose important pages through descriptive ordinary links. No target availability is asserted.');
 const lang=attrs(by('html')[0]).lang||'';
 add('language','HTML language',lang?'pass':'missing','info',lang||'No declared language','Declare the content language on the html element.');
 issues.push(resourceCheck('robots','robots.txt availability',robots,base,'robots.txt','Provide crawl directives appropriate for public pages.','high'));
 if(usable(robots)&&isHTML(robots.body))add('robots-format','robots.txt format','warning','high','HTML document returned for robots.txt','Serve plain text crawl directives. No crawler access is inferred.','robots',resourceURL(robots,base,'robots.txt'));
 const robotRules=usable(robots)&&!isHTML(robots.body)?AGENTS.map(a=>robotsDecision(robots.body,a,base)):[];
 if(robotRules.length){
 const discovery=robotRules.filter(x=>['Googlebot','bingbot','OAI-SearchBot','PerplexityBot','Claude-SearchBot'].includes(x.agent));
 add('search-crawlers','Search and AI-search crawler access',discovery.every(r=>r.allowed)?'pass':'warning','high',JSON.stringify(discovery),'Review intentional crawler restrictions. Training and user-triggered assistants are separate.','robots',resourceURL(robots,base,'robots.txt'));
 }
 issues.push(resourceCheck('sitemap','Sitemap availability',sitemap,base,'sitemap.xml','Supply a sitemap with canonical URLs.'));
 const map=usable(sitemap)?parseSitemap(sitemap.body,base):null;
 if(map){
 add('sitemap-xml','Sitemap structure',map.valid&&!map.malformed.length?'pass':'warning','high',map.valid?map.type+' with '+map.urls.length+' loc elements; '+map.malformed.length+' malformed':map.error,'Use well-formed sitemap XML and absolute URLs. Sitemap indexes are not recursively fetched by this audit.','sitemap',resourceURL(sitemap,base,'sitemap.xml'));
 add('sitemap-page','Page listed in sitemap',map.type==='sitemapindex'?'unknown':map.valid?(map.urls.includes(base)?'pass':'warning'):'unknown','medium',map.valid?map.type==='sitemapindex'?'Sitemap index; child maps not fetched':map.urls.includes(base)?'Exact page URL present':'Exact page URL not found':'Sitemap invalid','List canonical public pages in relevant sitemaps; absence is not proof of no indexing.','sitemap',resourceURL(sitemap,base,'sitemap.xml'));
 }
 issues.push(resourceCheck('llms','llms.txt availability',llms,base,'llms.txt','Optional: provide concise source links and tool/documentation descriptions; llms.txt is not a ranking or indexing requirement.','info'));
 if(usable(llms)){
 const content=trim(llms.body);add('llms-content','llms.txt usefulness',/^#\s+\S/m.test(content)&&/https?:\/\//.test(content)&&!isHTML(content)?'pass':'warning','info',content.slice(0,350),'Use a plain Markdown-style document with a title and accurate links; this is advisory, not an official indexing signal.','llms',resourceURL(llms,base,'llms.txt'));
 }
 const counts=Object.fromEntries(['pass','warning','missing','unknown'].map(s=>[s,issues.filter(i=>i.state===s).length]));
 return {version,auditedAt:new Date().toISOString(),url:base,method:'Deterministic checks of supplied or retrieved artifacts, not ranking or AI visibility',counts,findings:issues.sort((a,b)=>P.indexOf(a.priority)-P.indexOf(b.priority)),artifacts:{title,descriptions,canonical:canon,headings,jsonld,robotsRules:robotRules,declaredSitemaps:usable(robots)?parseRobots(robots.body).sitemaps:[],sitemap:map,links:{internal:[...new Set(internal.map(a=>a.resolved))].slice(0,100),external:[...new Set(external.map(a=>a.resolved))].slice(0,100),internalCount:internal.length,externalCount:external.length}},observations:observations.map(importObservation),limitations:['Checks are based only on observed artifacts, not actual search indexing, traffic, engagement, rankings, or model citations.','Robots rules estimate access for named agents, not firewall or bot-management behavior.','HTML is parsed without executing JavaScript; client-rendered content may require user-supplied rendered HTML.','JSON-LD is parsed for syntax and top-level types, not fully validated against schema.org or rich results policies.','No crawling of link targets, sitemap descendants or external APIs.']};
}
function validObservationDate(value) {
 const iso = /^(\d{4}-\d{2}-\d{2})(?:T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-](?:[01]\d|2[0-3]):?[0-5]\d)?)?$/;
 const match = iso.exec(value);
 if (!match) return false;
 // Compare just the calendar part in UTC. Date.parse alone rolls Feb 30 into March.
 const day = new Date(match[1]);
 return Number.isFinite(day.getTime()) && day.toISOString().slice(0, 10) === match[1];
}
export function importObservation({model,question,date,response='',citations=[]}={}){
 if(!trim(model)||!trim(question)||!validObservationDate(trim(date)))throw Error('Observation requires model, question and ISO date.');
 const raw=new Set([...String(response).matchAll(/https?:\/\/[^\s<>"'\])]+/g)].map(x=>x[0].replace(/[.,;!?]+$/,'')));
 const explicit=citations.map(x=>typeof x==='string'?x:x?.url).filter(x=>{try{return ['https:','http:'].includes(new URL(x).protocol)}catch{return false}});
 return {model:trim(model),question:trim(question),date:trim(date),response:String(response),literalResponseURLs:[...raw],userReportedCitations:[...new Set(explicit)],provenance:'User-supplied model observation; citation URLs not independently verified; no inferred ranking or citation.'};
}
export function markdown(report){
 const clean=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\r?\n/g,' ').replace(/\|/g,'\\|');
 return ['# GEO Inspector audit',report.url,'Observed: '+report.auditedAt,'',report.method,'','Counts: '+Object.entries(report.counts).map(([k,v])=>k+' '+v).join(' · '),'','| Check | State | Priority | Evidence | Next step |','|---|---|---|---|---|',...report.findings.map(f=>'| '+[f.title,f.state,f.priority,f.evidence.map(e=>e.detail).join('; '),f.fix].map(clean).join(' | ')+' |'),'','## Limitations',...report.limitations.map(x=>'- '+x),'','## User-supplied observations',...(report.observations.length?report.observations.map(o=>'- '+clean(o.model)+' · '+clean(o.date)+' · '+clean(o.question)+' · literal URLs: '+o.literalResponseURLs.map(clean).join(', ')+' · user-reported citations: '+o.userReportedCitations.map(clean).join(', ')+' · '+o.provenance):['None. Actual AI citations cannot be inferred from technical readiness.'])].join('\n');
}
