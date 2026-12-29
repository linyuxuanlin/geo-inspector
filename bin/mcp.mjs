#!/usr/bin/env node
import readline from 'node:readline';
import {auditURL} from '../src/network.mjs';
import {analyze} from '../src/core.mjs';
const toolList=[{name:'audit_public_https',description:'Fetch only public HTTPS metadata and report deterministic SEO/GEO readiness checks; not rankings or AI visibility. No private targets.',inputSchema:{type:'object',properties:{url:{type:'string'}},required:['url'],additionalProperties:false}},{name:'audit_offline_artifacts',description:'Analyze supplied HTML/robots/sitemap/llms content locally with no fetching.',inputSchema:{type:'object',properties:{url:{type:'string'},html:{type:'string'},robots:{type:'string'},sitemap:{type:'string'},llms:{type:'string'}},required:['url','html'],additionalProperties:false}}];
const reply=(id,result,error)=>{if(id!==undefined)process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...(error?{error}:{result})})+'\n')};
for await(const line of readline.createInterface({input:process.stdin,crlfDelay:Infinity})){
 let m;try{if(line.length>8*1024*1024)throw Error('Request too large');m=JSON.parse(line);if(m.method==='initialize')reply(m.id,{protocolVersion:m.params?.protocolVersion||'2025-06-18',capabilities:{tools:{}},serverInfo:{name:'geo-inspector',version:'0.1.0'}});
 else if(m.method==='ping')reply(m.id,{});
 else if(m.method==='tools/list')reply(m.id,{tools:toolList});
 else if(m.method==='tools/call'){
 try{const a=m.params.arguments||{},name=m.params.name;let r;
 if(name==='audit_public_https')r=await auditURL(a.url);
 else if(name==='audit_offline_artifacts'){for(const k of ['html','robots','sitemap','llms'])if(a[k]!=null&&(typeof a[k]!=='string'||a[k].length>2*1024*1024))throw Error(k+' invalid or too large');const res=k=>typeof a[k]==='string'?{body:a[k]}:undefined;r=analyze({url:a.url,html:a.html,robots:res('robots'),sitemap:res('sitemap'),llms:res('llms')})}
 else throw Error('Unknown tool');reply(m.id,{content:[{type:'text',text:JSON.stringify(r,null,2)}]})}catch(e){reply(m.id,{isError:true,content:[{type:'text',text:e.message}]})}
 }else if(m.id!==undefined)reply(m.id,null,{code:-32601,message:'Method not found'});
 }catch(e){reply(m?.id??null,null,{code:-32700,message:'Invalid request'})}
}
