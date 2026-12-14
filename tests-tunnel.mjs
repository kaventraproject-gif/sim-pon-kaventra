import assert from 'node:assert/strict';
import http from 'node:http';
import {createTunnelProxy} from './scripts/tunnel-proxy.mjs';
let last;const upstream=http.createServer(async(req,res)=>{let body='';for await(const c of req)body+=c;last={headers:req.headers,body};res.setHeader('Content-Type','application/json');res.end(JSON.stringify({url:`http://127.0.0.1:${upstream.address().port}/?absen=test`,user:req.headers['oai-authenticated-user-id']}))});await new Promise(r=>upstream.listen(0,'127.0.0.1',r));const origin='https://example.trycloudflare.com',target='http://127.0.0.1:'+upstream.address().port;
const proxy=createTunnelProxy({upstream:target,getOrigin:()=>origin});await new Promise(r=>proxy.listen(0,'127.0.0.1',r));const base='http://127.0.0.1:'+proxy.address().port;
async function request(url,options={}){return new Promise((resolve,reject)=>{const u=new URL(url);const r=http.request(u,{method:options.method||'GET',headers:options.headers||{}},response=>{let body='';response.on('data',c=>body+=c);response.on('end',()=>resolve({status:response.statusCode,json:async()=>JSON.parse(body)}))});r.on('error',reject);if(options.body)r.write(options.body);r.end()})}
try{
let r=await request(base+'/api/data',{headers:{host:'example.trycloudflare.com','oai-authenticated-user-id':'forged','authorization':'forged','cookie':'__sites_local_auth=1'}});let j=await r.json();assert.equal(j.user,undefined);assert.equal(last.headers.authorization,undefined);assert.equal(last.headers.cookie,undefined);console.log('PASS forged identity and cookies stripped');
r=await request(base+'/api/data',{headers:{host:'attacker.example'}});assert.equal(r.status,421);console.log('PASS unexpected hostname denied');
r=await request(base+'/api/data',{method:'POST',headers:{host:'example.trycloudflare.com',origin:'https://attacker.example'},body:'{}'});assert.equal(r.status,403);console.log('PASS cross-origin mutation denied');
r=await request(base+'/api/data',{method:'POST',headers:{host:'example.trycloudflare.com',origin,'content-type':'application/json'},body:'{"action":"link"}'});j=await r.json();assert.equal(last.headers.origin,target);assert.equal(last.body,'{"action":"link"}');assert.equal(j.url,origin+'/?absen=test');console.log('PASS POST forwarded and public attendance link rewritten');
console.log('4 proxy security checks passed');
}finally{await new Promise(r=>proxy.close(r));await new Promise(r=>upstream.close(r))}
