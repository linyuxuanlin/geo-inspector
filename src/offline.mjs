import {analyze,markdown} from './core.mjs';
const MAX=2*1024*1024;
export function auditOffline({url,html,robots,sitemap,llms,observations=[]}){
 for(const [k,v] of Object.entries({html,robots,sitemap,llms}))if(v!==undefined&&(typeof v!=='string'||new TextEncoder().encode(v).byteLength>MAX))throw Error(k+' must be text up to 2 MB.');
 if(typeof html!=='string'||!html.trim())throw Error('HTML is required.');
 const u=new URL(url);if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('Enter an HTTP(S) source URL without credentials.');
 if(!Array.isArray(observations)||observations.length>30)throw Error('At most 30 user-supplied observations.');
 const wrap=s=>typeof s==='string'?{body:s}:undefined;
 return analyze({url:u.href,html,robots:wrap(robots),sitemap:wrap(sitemap),llms:wrap(llms),observations});
}
export async function readOfflineFile(file){if(!file||file.size>MAX)throw Error('File must be 2 MB or less.');return file.text()}
export {markdown};
