import dns from 'node:dns/promises';
import https from 'node:https';
import ipaddr from 'ipaddr.js';
import {analyze,parseRobots} from './core.mjs';
import {loneSurrogate} from './input.mjs';
export const LIMITS={maxBytes:2*1024*1024,timeoutMs:10000,dnsTimeoutMs:3000,maxRedirects:3,maxRequests:12,minDelayMs:250,maxRunMs:45000};
export function validateURL(raw){
 if(typeof raw==='string'&&loneSurrogate.test(raw))throw Error('Invalid absolute URL');
 let u;try{u=new URL(raw)}catch{throw Error('Invalid absolute URL')}
 if(u.protocol!=='https:')throw Error('Only HTTPS URLs are allowed');
 if(u.username||u.password)throw Error('Credentials in URLs are not allowed');
 if(u.port&&u.port!=='443')throw Error('Only HTTPS default port is allowed');
 const host=u.hostname.toLowerCase().replace(/\.$/,'').replace(/^\[|\]$/g,'');
 // URL has already converted IDNs to ASCII. Exclude one optional root dot.
 if(host.length>253)throw Error('Invalid public hostname');
 if(ipaddr.isValid(host))throw Error('IP-literal hostnames are not supported');
 if(host.split('.').some(label=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)))throw Error('Invalid public hostname');
 if(!host.includes('.')||/(?:^|\.)(?:localhost|local|internal|invalid|test|example|onion|lan|home\.arpa)$/.test(host))throw Error('Only public DNS hostnames are allowed');
 u.hash='';return u;
}
export function isPublicAddress(address){
 try{const ip=ipaddr.process(address);
 if(ip.kind()==='ipv4'){if(ip.range()!=='unicast')return false;const parts=ip.octets; // reject less-common IANA special purpose blocks conservatively
 if(parts[0]===192&&parts[1]===0||parts[0]===192&&parts[1]===88&&parts[2]===99||parts[0]===198&&(parts[1]===18||parts[1]===19)||parts[0]===0||parts[0]>=224)return false;return true}
 return ip.range()==='unicast'&&ip.match(ipaddr.parse('2000::'),3)&&!ip.match(ipaddr.parse('2001:db8::'),32);
 }catch{return false}
}
async function timed(p,ms,error){let timer;try{return await Promise.race([p,new Promise((_,rej)=>timer=setTimeout(()=>rej(Error(error)),ms))])}finally{clearTimeout(timer)}}
export async function resolvePublic(u,resolver=dns.lookup){
 const rows=await timed(resolver(u.hostname,{all:true,verbatim:true}),LIMITS.dnsTimeoutMs,'DNS resolution timed out');
 if(!rows?.length||rows.some(r=>!isPublicAddress(r.address)))throw Error('DNS resolves to a non-public or invalid address; request refused');
 return rows.map(r=>({address:r.address,family:r.family}));
}
function requestPinned(u,addresses,{maxBytes=LIMITS.maxBytes,timeoutMs=LIMITS.timeoutMs}={}){
 return new Promise((resolve,reject)=>{
  let settled=false,timer;
  const finish=(err,result)=>{if(settled)return;settled=true;clearTimeout(timer);if(err)reject(err);else resolve(result)};
  const req=https.request(u,{method:'GET',agent:false,servername:u.hostname,headers:{'User-Agent':'GeoInspector/0.1 (local public metadata audit)','Accept':'text/html, text/plain, application/xml, text/xml, application/xhtml+xml, */*;q=0.1','Accept-Encoding':'identity'},lookup(_host,opts,cb){const picked=addresses.find(r=>r.family===opts.family)||addresses[0];if(opts.all)cb(null,addresses);else cb(null,picked.address,picked.family)}},res=>{
   const status=res.statusCode||0,headers=res.headers;
   if([301,302,303,307,308].includes(status)){res.resume();return finish(null,{status,headers,body:''})}
   if(headers['content-encoding']&&headers['content-encoding']!=='identity'){res.destroy();return finish(Error('Unsupported compressed response; supply local content instead'))}
   if(Number(headers['content-length'])>maxBytes){res.destroy();return finish(Error('Response exceeds size limit'))}
   const chunks=[];let size=0;
   res.on('data',c=>{size+=c.length;if(size>maxBytes){res.destroy();finish(Error('Response exceeds size limit'))}else chunks.push(c)});
   res.on('end',()=>finish(null,{status,headers,body:Buffer.concat(chunks).toString('utf8')}));
   res.on('error',e=>finish(e));
   res.on('aborted',()=>finish(Error('Response aborted')));
  });
  req.on('socket',s=>s.on('secureConnect',()=>{if(!isPublicAddress(s.remoteAddress)||!addresses.some(x=>ipaddr.process(x.address).toString()===ipaddr.process(s.remoteAddress).toString())){req.destroy(Error('Unexpected or non-public remote address'))}}));
  req.on('error',e=>finish(e));timer=setTimeout(()=>{req.destroy();finish(Error('Request timed out'))},timeoutMs);req.end();
 });
}
export function makeFetcher({resolver=dns.lookup,request=requestPinned,now=Date.now,delay=ms=>new Promise(r=>setTimeout(r,ms))}={}){
 let count=0,last=0,start=now();
 return async function fetchPublic(raw){
  let u=validateURL(raw),redirects=[],seen=new Set();
  for(let i=0;i<=LIMITS.maxRedirects;i++){
   if(count>=LIMITS.maxRequests||now()-start>=LIMITS.maxRunMs)throw Error('Audit request or time budget exhausted');
   if(seen.has(u.href))throw Error('Redirect loop');seen.add(u.href);
   if(last&&now()-last<LIMITS.minDelayMs)await delay(LIMITS.minDelayMs-(now()-last));
   const addresses=await resolvePublic(u,resolver);count++;last=now();
   const remaining=LIMITS.maxRunMs-(now()-start);if(remaining<=0)throw Error('Audit time budget exhausted');
   const response=await request(u,addresses,{maxBytes:LIMITS.maxBytes,timeoutMs:Math.min(LIMITS.timeoutMs,remaining)});
   if([301,302,303,307,308].includes(response.status)){
    const location=response.headers.location;if(typeof location!=='string')throw Error('Redirect missing location');
    if(loneSurrogate.test(location))throw Error('Invalid redirect URL');
    if(i===LIMITS.maxRedirects)throw Error('Too many redirects');
    const next=validateURL(new URL(location,u).href);redirects.push({from:u.href,to:next.href,status:response.status});u=next;continue;
   }
   return {...response,url:u.href,redirects};
  }
  throw Error('Redirect limit reached');
 };
}
export async function auditURL(raw,{observations=[],fetcher=makeFetcher()}={}){
 const requested=validateURL(raw).href;
 const page=await fetcher(requested);
 const type=String(page.headers?.['content-type']||'');
 if(type&&!/html|xhtml|text\/plain/i.test(type))throw Error('Page response is not HTML');
 const base=page.url;
 async function optional(url){try{return await fetcher(url)}catch(e){return {url,error:e.message}}}
 const robots=await optional(new URL('/robots.txt',base).href);
 let sitemapUrl=new URL('/sitemap.xml',base).href;
 if(robots.status>=200&&robots.status<300){for(const s of parseRobots(robots.body).sitemaps){try{let x=validateURL(s);if(x.origin===new URL(base).origin){sitemapUrl=x.href;break}}catch{}}}
 const sitemap=await optional(sitemapUrl),llms=await optional(new URL('/llms.txt',base).href);
 const report=analyze({url:base,html:page.body,headers:page.headers,status:page.status,robots,sitemap,llms,observations});
 report.requestedUrl=requested;report.fetchEvidence={page:{url:page.url,status:page.status,redirects:page.redirects},robots:{url:robots.url,status:robots.status,error:robots.error},sitemap:{url:sitemap.url,status:sitemap.status,error:sitemap.error},llms:{url:llms.url,status:llms.status,error:llms.error}};
 return report;
}
