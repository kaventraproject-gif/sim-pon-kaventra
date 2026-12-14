import http from 'node:http';
import {Readable} from 'node:stream';
export function createTunnelProxy({upstream='http://127.0.0.1:8787',adminId='local_seedy',getOrigin=()=>'',publicMode=false,getAttendanceOrigin=getOrigin}={}){
 const target=new URL(upstream);
 return http.createServer(async(req,res)=>{
  try{
   const host=String(req.headers.host||'');const origin=getOrigin();
   if(!['127.0.0.1:8790','localhost:8790','127.0.0.1:8791','localhost:8791',origin?new URL(origin).host:''].includes(host)){res.writeHead(421);res.end('Hostname tidak diizinkan.');return}
   if(!['GET','HEAD','OPTIONS'].includes(req.method||'GET')&&req.headers.origin!==origin&&req.headers.origin!=='http://127.0.0.1:8790'&&req.headers.origin!=='http://localhost:8790'&&req.headers.origin!=='http://127.0.0.1:8791'){res.writeHead(403);res.end('Origin tidak diizinkan.');return}
   const url=new URL(req.url||'/',target);
   if(url.origin!==target.origin){res.writeHead(400);res.end('Invalid URL');return}
   if(url.pathname==='/signin-with-chatgpt'){res.writeHead(303,{Location:'/'});res.end();return}
   if(url.pathname==='/signout-with-chatgpt'){res.writeHead(303,{Location:'/'});res.end();return}
   // This loopback listener must only be exposed by the protected cloudflared launcher.
   // Quick Tunnel validates the OTP email against its allowlist before forwarding here.
   // Each visitor must also hold their own application session.
   const headers=new Headers();
   for(const k of ['accept','content-type','range','if-none-match'])if(req.headers[k])headers.set(k,String(req.headers[k]));
   const sessions=String(req.headers.cookie||'').split(';').map(x=>x.trim()).filter(x=>/^simpon_session=[a-f0-9-]{72}$/.test(x));if(sessions.length===1)headers.set('cookie',sessions[0]);
   // Identity is resolved from the secure application session, never a shared admin.
   if(publicMode)headers.set('x-simpon-public','1');
   if(!['GET','HEAD'].includes(req.method||'GET'))headers.set('origin',target.origin);
   const init={method:req.method,headers,redirect:'manual'};
   if(!['GET','HEAD'].includes(req.method||'GET')){init.body=Readable.toWeb(req);init.duplex='half'}
   const result=await fetch(url,init);const out={};
   result.headers.forEach((value,key)=>{if(!['content-encoding','content-length','transfer-encoding','connection'].includes(key))out[key]=value});
   out['cache-control']='private, no-store';out['referrer-policy']='same-origin';out['x-content-type-options']='nosniff';
   if(out.location?.startsWith(target.origin))out.location=out.location.replace(target.origin,origin||'');
   // The application creates attendance links using the origin server's address.
   // Return the public tunnel origin instead, so links work on other devices.
   if(req.method==='POST'&&url.pathname==='/api/data'&&result.headers.get('content-type')?.includes('application/json')){
    const data=await result.json();if(typeof data.url==='string'&&data.url.startsWith(target.origin))data.url=data.url.replace(target.origin,data.username?(origin||'http://127.0.0.1:8790'):(getAttendanceOrigin()||origin||'http://127.0.0.1:8790'));
    res.writeHead(result.status,out);res.end(JSON.stringify(data));return
   }
   res.writeHead(result.status,out);if(result.body)Readable.fromWeb(result.body).pipe(res);else res.end();
  }catch{if(!res.headersSent)res.writeHead(502,{'Content-Type':'text/plain; charset=utf-8'});res.end('Server SIM-PON belum siap. Silakan coba kembali.');}
 });
}
