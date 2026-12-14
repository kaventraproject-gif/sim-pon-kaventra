'use client';
import { classLabel } from './class-label';
import {academicWindow} from '../lib/academic-scope';
import {useState,type ReactNode} from 'react';
import {ChevronDown,Download,Printer,Settings2} from 'lucide-react';
import {hasArabic,reportTerms,termKey} from '../lib/report-data';
import {downloadReport} from '../lib/report';
import ReportSignatureSettings from './report-signature-settings';
import ReportTemplate from './report-template';
import {reportCategory,type ReportSignatureForm} from '../lib/report-signatures';

export default function ReportControls({data,student,studentPicker,admin,notify,save,saveSignatures}:{
 data:any;student:any;admin:boolean;notify:(message:string)=>void;save:(settings:any)=>Promise<boolean>;
 studentPicker: ReactNode;
 saveSignatures: (item: ReportSignatureForm) => Promise<boolean>;
}){
 const [classId,setClassId]=useState('');
 const [editing,setEditing]=useState(false);
 const [printing,setPrinting]=useState(false);
 const key=termKey(data.settings);
 const period=data.settings.reportPeriods?.[key]||{};
 const classmates=data.students.filter((s:any)=>s.classId===classId);
 async function exportPdf(students:any[],print:boolean){
  if(admin&&students.some(s=>!reportCategory(s.gender))&&!window.confirm('Jenis kelamin sebagian santri belum tersedia. Rapor mereka dicetak tanpa nama penanda tangan pondok. Lanjutkan?'))return;
  const missing=students.filter(s=>!hasArabic(s.nameArabic));
  if(admin&&missing.length&&!window.confirm(
    'Nama Arab belum tersedia untuk '+missing.slice(0,8).map(s=>s.name).join(', ')+
    (missing.length>8?' dan '+(missing.length-8)+' santri lain':'')+
    '. Lanjut memakai nama Latin untuk mereka?'))return;
  if(admin&&!academicWindow(data.settings,data.settings)&&!window.confirm('Tanggal periode absensi belum diatur. Kolom absensi akan kosong. Lanjutkan?'))return;
  setPrinting(true);
  try{await downloadReport(data,admin?students:students[0],print,!admin);}
  catch(error){notify((error as Error).message||'PDF gagal dibuat.');}
  finally{setPrinting(false);}
 }
 return <div className="report-tools no-print">
  <div className={'report-output-grid'+(admin?' report-output-admin':'')}>
   <section className="report-output-card" aria-label="Rapor per santri">
    {admin&&<h3>Per santri</h3>}
    {studentPicker}
    <div className="report-output-buttons">
     <button type="button" className="btn primary" disabled={!student||printing} onClick={()=>student&&exportPdf([student],false)}>
      <Download size={16} aria-hidden="true"/>{admin?'Unduh PDF Arab':'Unduh PDF Latin'}
     </button>
     {admin&&<button type="button" className="btn" disabled={!student||printing} onClick={()=>student&&exportPdf([student],true)}>
      <Printer size={16} aria-hidden="true"/>Cetak PDF Arab
     </button>}
    </div>
   </section>
   {admin&&<section className="report-output-card" aria-label="Rapor satu kelas">
    <h3>Satu kelas</h3>
    <select aria-label="Kelas untuk dicetak" value={classId} onChange={e=>setClassId(e.target.value)}>
     <option value="">Pilih kelas</option>
     {data.classes.map((c:any)=> <option key={c.id} value={c.id}>{classLabel(c.name)}</option>)}
    </select>
    <div className="report-output-buttons">
     <button type="button" className="btn" disabled={!classmates.length||printing} onClick={()=>exportPdf(classmates,false)}>
      <Download size={16} aria-hidden="true"/>Unduh satu kelas
     </button>
     <button type="button" className="btn" disabled={!classmates.length||printing} onClick={()=>exportPdf(classmates,true)}>
      <Printer size={16} aria-hidden="true"/>Cetak satu kelas
     </button>
    </div>
   </section>}
  </div>
  {admin&&<>
   <details className="report-print-settings">
    <summary><Settings2 size={16} aria-hidden="true"/><span>Pengaturan cetak</span><ChevronDown size={16} aria-hidden="true"/></summary>
    <div className="report-settings-buttons">
     <button type="button" className="btn" onClick={()=>setEditing(true)}>Periode dan istilah Arab</button>
     <ReportSignatureSettings signatures={data.settings.reportSignatures} dates={period?.signatureDates} years={period?.signatureYears}
      term={data.settings.year+' · '+data.settings.semester} save={saveSignatures}/>
     <ReportTemplate/>
    </div>
   </details>
   {editing&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-label="Periode dan istilah Arab">
    <form className="form-grid" onSubmit={async e=>{
     e.preventDefault();
     const form=new FormData(e.currentTarget);
     const termEntries:[string,string][]=[];
     for(const line of String(form.get('terms')||'').split(/\r?\n/)){
      if(!line.trim())continue;
      const split=line.indexOf('=');
      const latin=line.slice(0,split).trim(), arabic=line.slice(split+1).trim();
      if(split<1||!latin||!hasArabic(arabic)){notify('Gunakan format Istilah Indonesia = tulisan Arab pada setiap baris.');return;}
      termEntries.push([latin,arabic]);
     }
     const start=String(form.get('start')),end=String(form.get('end')),issueDate=String(form.get('issueDate'));
     if(Boolean(start)!==Boolean(end)||start>end){notify('Isi tanggal awal dan akhir absensi secara berurutan.');return;}
     if(await save({reportTerms:Object.fromEntries(termEntries),period:{start,end,issueDate}}))setEditing(false);
    }}>
     <h2 className="full">Rapor {data.settings.year} · {data.settings.semester}</h2>
     <label className="field">Awal absensi<input type="date" name="start" defaultValue={period.start}/></label>
     <label className="field">Akhir absensi<input type="date" name="end" defaultValue={period.end}/></label>
     <label className="field">Tanggal terbit<input type="date" name="issueDate" defaultValue={period.issueDate}/></label>
     <label className="field full">Padanan Indonesia = Arab<textarea name="terms" rows={12} defaultValue={Object.entries({...reportTerms,...data.settings.reportTerms}).map(([a,b])=>a+' = '+b).join('\n')}/></label>
     <div className="modal-actions full"><button type="button" className="btn" onClick={()=>setEditing(false)}>Tutup</button><button className="btn primary">Simpan</button></div>
    </form>
   </section></div>}
  </>}
 </div>;
}
