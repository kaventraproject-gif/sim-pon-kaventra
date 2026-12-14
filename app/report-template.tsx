'use client';
import {useEffect,useState,type FormEvent} from 'react';
import {pondokLayout as defaultLayout} from '../lib/report-data';
export default function ReportTemplate(){
 const [open,show]=useState(false),[message,status]=useState(''),[busy,setBusy]=useState(false),[configured,mark]=useState(false),[layout,setLayout]=useState(JSON.stringify(defaultLayout,null,2));
 useEffect(()=>{if(!open)return;let alive=true;fetch('/api/report-template',{cache:'no-store'}).then(async r=>{const j:any=await r.json();if(!r.ok)throw Error(j.error);if(alive){mark(j.configured);setLayout(JSON.stringify(j.layout||defaultLayout,null,2));}}).catch(e=>{if(alive)status(e.message);});return()=>{alive=false;};},[open]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const form=new FormData(event.currentTarget), reset=(event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')==='reset';
  setBusy(true);status('');
  try{
   const file=form.get('template');
   let payload;
   if(reset)payload={reset:true};
   else {
    if(!(file instanceof File)||!file.size||file.size>2000000)throw Error('Pilih PDF satu halaman, maksimal 2 MB.');
    const pdf=await new Promise<string>((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(file);});
    let fields;try{fields=JSON.parse(layout);}catch{throw Error('Format koordinat JSON belum valid.');}
    payload={pdf,layout:fields};
   }
   const response=await fetch('/api/report-template',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
   const j:any=await response.json();if(!response.ok)throw Error(j.error);
   mark(!reset);status(reset?'Template bawaan aktif.':'Template pondok aktif.');
  }catch(e){status((e as Error).message||'Gagal membaca PDF.');}
  finally{setBusy(false);}
 }
 return <><button type="button" className="btn" onClick={()=>{status('');show(!open);}}>Template PDF Arab</button>{open&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-label="Template E-Rapor">
 <form className="form-grid" onSubmit={submit}><h2 className="full">Template E-Rapor</h2><p className="full">Usahakan memakai PDF satu halaman dengan slot isian kosong. Kop, garis tabel, dan tanda tangan di PDF tetap di tempatnya. Untuk nama penanda tangan yang diisi otomatis, tentukan slot dzuriyahLeftSignature, dzuriyahRightSignature, chairSignature, dan guardianSignature. Gunakan issueDate untuk tempat dan tanggal. Halaman digandakan jika nilai melebihi kapasitas baris.</p>
 <label className="field full">PDF pondok<input name="template" accept="application/pdf,.pdf" type="file"/></label>
 <label className="field full">Koordinat isian (poin PDF dari kiri atas: x, y, lebar, tinggi)<textarea rows={13} value={layout} onChange={e=>setLayout(e.target.value)}/></label>
 <p className="full" role="status">{message|| (configured?'Template pondok aktif.':'Template Arab bawaan aktif.')}</p>
 <div className="modal-actions full"><button type="button" className="btn" onClick={()=>show(false)} disabled={busy}>Tutup</button>{configured&&<button type="submit" value="reset" className="btn" disabled={busy}>Pakai bawaan</button>}<button type="submit" className="btn primary" disabled={busy}>Simpan template</button></div></form>
 </section></div>}</>;
}
