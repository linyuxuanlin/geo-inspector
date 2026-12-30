import test from 'node:test';import assert from 'node:assert/strict';import {validateURL,isPublicAddress,resolvePublic,makeFetcher,auditURL} from '../src/network.mjs';
test('URL policy rejects protocol, credentials, unusual port, literals and local hosts',()=>{
 for(const raw of ['http://openai.com','https://user:pass@openai.com','https://openai.com:8443','https://127.0.0.1','https://0x7f000001','https://[::1]','https://localhost','https://device.local','https://metadata.google.internal','file:///etc/passwd'])assert.throws(()=>validateURL(raw));
 assert.equal(validateURL('https://openai.com/a#b').href,'https://openai.com/a');
});
test('IP policy blocks loopback, private, link-local, CGNAT, documentation/multicast and mapped variants',()=>{
 for(const ip of ['127.0.0.1','10.1.2.3','172.16.0.1','192.168.1.1','169.254.169.254','100.64.1.1','0.0.0.0','255.255.255.255','192.0.2.1','198.18.0.1','224.0.0.1','::1','::','fe80::1','fc00::1','ff00::1','::ffff:127.0.0.1','::ffff:169.254.169.254','2001:db8::1'])assert.equal(isPublicAddress(ip),false,ip);
 assert.equal(isPublicAddress('1.1.1.1'),true);assert.equal(isPublicAddress('2606:4700:4700::1111'),true);
});
test('DNS rebinding protection rejects mixed public and private resolution',async()=>{
 await assert.rejects(resolvePublic(new URL('https://openai.com'),async()=>[{address:'1.1.1.1',family:4},{address:'127.0.0.1',family:4}]),/non-public/);
});
test('redirects are revalidated and new DNS resolution pinned, private redirects refused',async()=>{
 let requested=[],resolved=[];
 let resolver=async h=>{resolved.push(h);return [{address:h==='b.example.com'?'8.8.8.8':'1.1.1.1',family:4}]};
 let f=makeFetcher({resolver,delay:async()=>{},request:async(u,a)=>{requested.push([u.href,a[0].address]);return u.hostname==='a.example.com'?{status:302,headers:{location:'https://b.example.com/ok'},body:''}:{status:200,headers:{},body:'ok'}}});
 assert.equal((await f('https://a.example.com')).body,'ok');assert.deepEqual(resolved,['a.example.com','b.example.com']);assert.equal(requested[1][1],'8.8.8.8');
 f=makeFetcher({resolver,delay:async()=>{},request:async()=>({status:302,headers:{location:'https://169.254.169.254/'},body:''})});
 await assert.rejects(f('https://a.example.com'),/IP-literal/);
});
test('audit only follows same-origin sitemap hints, resource errors are unknown',async()=>{
 const urls=[];let f=async u=>{urls.push(u);if(u.endsWith('robots.txt'))return {url:u,status:200,body:'User-agent: *\nSitemap: https://outside.example.com/map.xml\nSitemap: https://a.example.com/my.xml'};if(u.endsWith('my.xml'))throw Error('timeout');if(u.endsWith('llms.txt'))return {url:u,status:404,body:''};return {url:u,status:200,headers:{'content-type':'text/html'},body:'<title>Test</title>'}};
 const r=await auditURL('https://a.example.com/',{fetcher:f});assert.deepEqual(urls,['https://a.example.com/','https://a.example.com/robots.txt','https://a.example.com/my.xml','https://a.example.com/llms.txt']);assert.equal(r.findings.find(x=>x.id==='sitemap').state,'unknown');
});
test('DNS validation allows valid ASCII and IDN names with one optional terminal dot', () => {
 const label = 'a'.repeat(63);
 const longest = [label, label, label, 'b'.repeat(61)].join('.');
 for (const host of [longest, longest + '.', 'a.b-c.example.com.', '1.example.com'])
  assert.equal(validateURL('https://' + host + '/').hostname, host);
 assert.equal(validateURL('https://bücher.example.com/').hostname, 'xn--bcher-kva.example.com');
 assert.throws(() => validateURL('https://' + longest + 'x./'));
});

test('invalid redirect labels stop before a second resolution', async () => {
 const hosts = [];
 const fetcher = makeFetcher({
  resolver: async host => { hosts.push(host); return [{ address: '1.1.1.1', family: 4 }]; },
  request: async () => ({ status: 302, headers: { location: 'https://localhost../' } })
 });
 await assert.rejects(fetcher('https://fixture.example.com/'), /hostname/);
 assert.deepEqual(hosts, ['fixture.example.com']);
});

test('lone surrogates are rejected before resolving a URL or redirect target', async () => {
 const hosts = [];
 const url = 'https://fixture.example.com/';
 const fetcher = makeFetcher({
  resolver: async host => { hosts.push(host); return [{ address: '1.1.1.1', family: 4 }]; },
  request: async () => ({ status: 302, headers: { location: '/\udfff' } })
 });
 await assert.rejects(auditURL(url + '\ud800', { fetcher }), /URL/);
 assert.deepEqual(hosts, []);
 await assert.rejects(fetcher(url), /redirect URL/);
 assert.deepEqual(hosts, ['fixture.example.com']);
 assert.equal(validateURL(url + '\ud83d\ude00').href, url + '%F0%9F%98%80');
});
