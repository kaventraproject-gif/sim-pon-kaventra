import { env, hostingerRequest, isHostingerOrigin } from '../../../lib/hostinger-runtime';
import { readPondokState } from '../../../db/pondok-state';
import { PDFDocument } from 'pdf-lib';
import { identity } from '../../../lib/access';
import { getAccount, accountCanSignIn } from '../../../lib/roles';
import { validateLayout } from '../../../lib/report-layout';

export const dynamic = 'force-dynamic';
const key='reports/template-v1.json';
const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers});
async function context(req:Request){
 req=hostingerRequest(req);const row=await readPondokState();
 if(!row)return null;
 const s=JSON.parse(row.payload),uid=await identity(req,s);
 if(!uid||!accountCanSignIn(s,uid))return null;
 const role=getAccount(s,uid)?.role;
 if(req.headers.get('x-simpon-public')==='1'&&role==='Admin')return null;
 return role;
}
export async function GET(req:Request){
 try{
 const role=await context(req);
 if(role!=='Admin')return reply({error:'Akses template ditolak.'},403);
 const file=await env.BUCKET?.get(key);
 return file?new Response(file.body,{headers:{...headers,'Content-Type':'application/json'}}):reply({configured:false});
 }catch{return reply({error:'Template gagal dibaca.'},503);}
}
export async function POST(req:Request){
 try{
 if(await context(req)!=='Admin'||!isHostingerOrigin(req))return reply({error:'Akses admin diperlukan.'},403);
 if(!env.BUCKET)return reply({error:'Penyimpanan template belum tersedia.'},503);
 const reader=req.body?.getReader(); if(!reader)return reply({error:'Data template diperlukan.'},400);
 const chunks=[];let size=0;
 while(true){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;if(size>2800000){await reader.cancel();return reply({error:'PDF maksimal 2 MB.'},413);}chunks.push(value);}
 const body=await new Blob(chunks as BlobPart[]).text();
 let data;
 try{data=JSON.parse(body);}catch{return reply({error:'Data template tidak valid.'},400);}
 if(data?.reset===true){await env.BUCKET.delete(key);return reply({ok:true});}
 if(typeof data?.pdf!=='string'||!/^JVBERi0[A-Za-z0-9+/=]+$/.test(data.pdf))return reply({error:'Unggah berkas PDF yang valid.'},400);
 let layout;
 try{
 const pdf=await PDFDocument.load(data.pdf);
 if(pdf.getPageCount()!==1)throw Error('Gunakan PDF template satu halaman.');
 if(pdf.getPage(0).getRotation().angle!==0)throw Error('Gunakan halaman PDF tanpa rotasi.');
 const {width,height}=pdf.getPage(0).getSize();
 if(width<100||height<100||width>1800||height>1800)throw Error('Ukuran halaman PDF di luar batas (100–1800 poin).');
 layout=validateLayout(data.layout,width,height);
 }catch(error){return reply({error:(error as Error).message.slice(0,180)},400);}
 await env.BUCKET.put(key,JSON.stringify({configured:true,pdf:data.pdf,layout}));
 return reply({ok:true});
 }catch{return reply({error:'Template gagal disimpan.'},500);}
}
