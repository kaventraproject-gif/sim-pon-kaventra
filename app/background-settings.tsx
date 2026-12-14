'use client';

import {useState} from 'react';

export default function BackgroundSettings({current,busy,save}:{
 current?:string;busy:boolean;save:(background:string)=>Promise<boolean>;
}){
 const [uploading,setUploading]=useState(false);
 const [message,setMessage]=useState('');
 async function upload(file:File){
  setUploading(true);setMessage('');
  try{
   if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>15000000)
    throw Error('Pilih JPG, PNG, atau WebP maksimal 15 MB.');
   const bitmap=await createImageBitmap(file);
   const ratio=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));
   const canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
   canvas.getContext('2d')!.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
   let blob:Blob|null=null;
   for(const quality of [.8,.65,.5,.35,.2]){
    blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',quality));
    if(blob&&blob.size<=200000)break;
   }
   if(!blob||blob.size>200000)throw Error('Gambar terlalu kompleks. Pilih gambar yang lebih kecil.');
   const form=new FormData();form.set('file',blob,'background.webp');
   const response=await fetch('/api/photo',{method:'POST',body:form});
   const data:any=await response.json();if(!response.ok)throw Error(data.error);
   if(await save(data.url))setMessage('Background tersimpan untuk seluruh dashboard.');
  }catch(error){setMessage((error as Error).message||'Unggah background gagal.');}
  finally{setUploading(false);}
 }
 return <section className="glass padding">
  <div className="section-heading"><div><h2>Background dashboard</h2><p>Gambar berlaku untuk seluruh pengguna.</p></div></div>
  <img src={current||'/pondok-courtyard.webp'} alt="Pratinjau background dashboard" style={{width:'100%',maxWidth:480,height:180,objectFit:'cover',borderRadius:14}}/>
  <div className="toolbar">
   <label className="btn">Ganti gambar<input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy||uploading} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)upload(file)}}/></label>
   <button className="btn" disabled={busy||uploading||!current} onClick={async()=>{if(await save(''))setMessage('Background pondok bawaan aktif.')}}>Gunakan bawaan</button>
  </div>
  {uploading&&<p role="status">Mengoptimalkan dan menyimpan gambar…</p>}
  {message&&<p role="status">{message}</p>}
 </section>;
}
