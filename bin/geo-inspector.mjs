#!/usr/bin/env node
import fs from 'node:fs/promises';
import {auditURL,validateURL,LIMITS} from '../src/network.mjs';
import {analyze,markdown} from '../src/core.mjs';
const args=process.argv.slice(2),opt=k=>{const i=args.indexOf(k);return i<0?undefined:args[i+1]};
const usage='geo-inspector URL [--html FILE --robots FILE --sitemap FILE --llms FILE] [--observations FILE] [--format json|md] [--output FILE]';
async function read(file){if(!file)return undefined;const st=await fs.stat(file);if(st.size>LIMITS.maxBytes||!st.isFile())throw Error('Input file exceeds 2 MB or is not a regular file');return fs.readFile(file,'utf8')}
try{
 if(!args.length||args.includes('--help')){console.log(usage);process.exit(0)}
 const url=validateURL(args[0]).href,observations=opt('--observations')?JSON.parse(await read(opt('--observations'))):[];
 if(!Array.isArray(observations)||observations.length>30)throw Error('Observations must be an array of at most 30 items');
 let r;
 if(opt('--html')){
  const resource=async k=>opt(k)?{body:await read(opt(k))}:undefined;
  r=analyze({url,html:await read(opt('--html')),robots:await resource('--robots'),sitemap:await resource('--sitemap'),llms:await resource('--llms'),observations});
 }else r=await auditURL(url,{observations});
 const format=opt('--format')||'json';if(!['json','md'].includes(format))throw Error('Unknown output format');
 const result=format==='md'?markdown(r):JSON.stringify(r,null,2);
 if(opt('--output'))await fs.writeFile(opt('--output'),result+'\n',{flag:'wx'});else console.log(result);
}catch(e){console.error('GEO Inspector:',e.message);process.exitCode=1}
