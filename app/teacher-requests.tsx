'use client';
import { classLabel } from './class-label';

import { useEffect, useState } from 'react';
import SearchBox from './search-box';
import { rankSearch, recordSearch } from '../lib/search';
import { newestTeacherRequests, canChangeSubstitute, isAwaitingAdmin, isAwaitingSubstitute, teacherRequestMenu, teacherRequestStatus } from '../lib/teacher-request-status';

export function SubstituteActions({id,busy,mutate}:{id:string;busy:boolean;mutate:(body:object)=>Promise<boolean>}) {
 return <div className="request-actions" aria-label="Konfirmasi pengajar pengganti">
  {['Terima','Tolak'].map(decision=><button type="button" key={decision} className={'btn '+(decision==='Terima'?'primary':'')} disabled={busy}
   onClick={()=>mutate({action:'teacher_request_response',id,decision})}>{decision}</button>)}
 </div>;
}

function SubstitutePicker({teachers,label,value,onPick,disabled=false,name}:{
  teachers:{id:string;name:string}[]; label:string; value:string; onPick:(id:string)=>void; disabled?:boolean; name?:string;
}) {
  const [search,setSearch]=useState<string|null>(null);
  const words=search?.trim().toLowerCase().split(/\s+/) || [];
  const matches=search?.trim()?teachers.filter(t=>words.every(word=>t.name.toLowerCase().includes(word))):[];
  function choose(id:string){onPick(id);setSearch(null);}
  return <div className={name?'field full':'field'} style={{minWidth:0}}>
    <label className="field">{label}
      <select name={name} required value={value} disabled={disabled} onChange={e=>choose(e.target.value)}>
        <option value="">{name?'Pilih pengajar pengganti':'Pilih pengajar'}</option>
        {teachers.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </label>
    <button type="button" className="btn" style={{alignSelf:'start'}} disabled={disabled||!teachers.length}
      aria-expanded={search!==null} onClick={()=>setSearch(search===null?'':null)}>
      {search===null?'Cari pengajar':'Tutup pencarian'}
    </button>
    {!disabled&&!teachers.length&&<small>Belum ada pengajar lain di data induk.</small>}
    {search!==null&&<>
      <input type="search" autoFocus aria-label="Cari nama pengajar" placeholder="Ketik nama pengajar…" value={search}
        onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{
          if(e.key==='Enter'){e.preventDefault();if(matches.length===1)choose(matches[0].id);}
          if(e.key==='Escape'){e.preventDefault();setSearch(null);}
        }}/>
      {search.trim()&&<div style={{display:'grid',gap:4,maxHeight:'13rem',overflowY:'auto'}}>
        {!matches.length&&<small role="status">Nama pengajar tidak ditemukan.</small>}
        {matches.map(t=><button type="button" className="btn" key={t.id} onClick={()=>choose(t.id)}
          style={{whiteSpace:'normal',overflowWrap:'anywhere',justifyContent:'start',minHeight:44}}>{t.name}</button>)}
      </div>}
    </>}
  </div>;
}

export default function TeacherRequests({ data, admin, readOnly, busy, mutate, focusId }: {
  focusId?:string; data:any; admin: boolean; readOnly: boolean; busy: boolean; mutate: (body: object) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [assignmentId,setAssignmentId]=useState('');
  const [substituteId,setSubstituteId]=useState('');
  const [query,setQuery]=useState('');
  const [changeId,setChangeId]=useState('');
  const [changeTo,setChangeTo]=useState('');
  useEffect(()=>{
    if(!focusId)return;
    setQuery('');
    const frame=requestAnimationFrame(()=>document.getElementById('teacher-request-'+focusId)?.scrollIntoView({block:'center'}));
    return()=>cancelAnimationFrame(frame);
  },[focusId]);
  const entries=newestTeacherRequests<any>(data.teacherRequests||[]).map((row:any)=>recordSearch(data,{...row,status:teacherRequestStatus(row)}));
  const ownAssignments=admin?data.assignments:data.assignments.filter((row:any)=>row.teacherId===data.teacherId);
  const assignment=ownAssignments.find((row:any)=>row.id===assignmentId);
  const substitutes=(data.substitutes||[]).filter((teacher:any)=>teacher.id!==assignment?.teacherId);
  const requests=newestTeacherRequests(rankSearch<any>(entries,query).map(entry=>entry.row).reverse());
  const canRespond=(r:typeof requests[number])=>!admin&&!readOnly&&Boolean(data.teacherId)&&r.substituteId===data.teacherId&&isAwaitingSubstitute(r);
  return <section className="glass padding substitution-panel">
    <div className="section-heading"><div><h2>{teacherRequestMenu}</h2><p>Pilih pengajar pengganti untuk setiap pengajuan izin.</p></div>
      {!readOnly&&<button className="btn primary" type="button" aria-expanded={open} onClick={()=>{setOpen(!open);setAssignmentId('');setSubstituteId('');}}>Buat pengajuan</button>}
    </div>
    {!readOnly&&open&&<form className="form-grid" onSubmit={async e=>{
      e.preventDefault();
      const item=Object.fromEntries(new FormData(e.currentTarget));
      if(await mutate({action:'teacher_request',item:{...item,type:'Guru pengganti'}}))setOpen(false);
    }}>
      <label className="field">Jadwal<select name="assignmentId" value={assignmentId} onChange={e=>{setAssignmentId(e.target.value);setSubstituteId('');}} required>
        <option value="">Pilih penugasan</option>{ownAssignments.map((a:any)=> <option key={a.id} value={a.id}>{data.teachers.find((t:any)=>t.id===a.teacherId)?.name} · {data.subjects.find((s:any)=>s.id===a.subjectId)?.name} · {classLabel(data.classes.find((c:any)=>c.id===a.classId)?.name)} · {['Ahad','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'][a.day]} {a.time}–{a.end}</option>)}
      </select></label>
      <label className="field">Tanggal<input name="date" type="date" required/></label>
      <SubstitutePicker key={assignmentId} label="Pengajar pengganti" name="substituteId" teachers={substitutes}
        disabled={!assignmentId} value={substituteId} onPick={setSubstituteId}/>
      <label className="field full">Alasan<input name="note" maxLength={500} required/></label>
      <label className="field full">Keterangan tambahan<textarea name="detail" maxLength={1000}/></label>
      <div className="toolbar full"><button className="btn primary" disabled={busy||!assignmentId||!substitutes.some((teacher:{id:string})=>teacher.id===substituteId)}>Kirim pengajuan</button><button className="btn" type="button" onClick={()=>setOpen(false)}>Batal</button></div>
    </form>}
    <h3 className="sub-heading">Riwayat izin dan pengganti</h3>
    <SearchBox entries={entries} value={query} onChange={setQuery} label="Cari riwayat pengajuan"/>
    <div className="table-scroll substitution-log"><table><thead><tr><th>Tanggal</th><th>Pengajuan</th><th>Status</th>{!readOnly&&<th>Tindakan</th>}</tr></thead><tbody>
      {requests.map(r=><tr key={r.id} id={'teacher-request-'+r.id} className={focusId===r.id?'teacher-request-focused':undefined}>
        <td>{r.date}{r.submittedAt&&<><br/><small>Diajukan {new Date(r.submittedAt).toLocaleString('id-ID')}</small></>}</td>
        <td className="teacher-request-description"><b>{r.type}{r.substituteName?' · '+r.substituteName:''}</b><br/>
          {r.teacherName&&<>{r.teacherName}<br/></>}{[r.subjectName,classLabel(r.className),r.time&&r.time+'–'+r.end].filter(Boolean).join(' · ')}<br/>{r.note}{r.detail&&<><br/>{r.detail}</>}
        </td>
        <td><span className="pill">{r.status}</span>{r.substituteResponse==='Terima'&&<><br/><small>Diterima pengganti</small></>}</td>
        {!readOnly&&<td><div className="request-actions">
          {canRespond(r)&&<SubstituteActions id={r.id} busy={busy} mutate={mutate}/>}
          {(admin||r.teacherId===data.teacherId)&&canChangeSubstitute(r)&&<button type="button" className="btn" disabled={busy}
           onClick={()=>{setChangeId(r.id);setChangeTo('');}}>Ganti pengganti</button>}
          {changeId===r.id&&(admin||r.teacherId===data.teacherId)&&canChangeSubstitute(r)&&<form className="stack" onSubmit={async e=>{
           e.preventDefault();
           if(await mutate({action:'teacher_request_change_substitute',id:r.id,item:{substituteId:changeTo}}))setChangeId('');
          }}>
           <SubstitutePicker label="Calon pengganti baru" value={changeTo} onPick={setChangeTo}
            teachers={(data.substitutes||[]).filter((t:{id:string})=>t.id!==r.teacherId&&t.id!==r.substituteId)}/>
           <div className="toolbar"><button className="btn primary" disabled={busy||!changeTo}>Simpan pengganti</button>
            <button className="btn" type="button" onClick={()=>setChangeId('')}>Batal</button></div>
          </form>}
          {admin&&isAwaitingAdmin(r)&&<button type="button" className="btn primary" disabled={busy} onClick={()=>mutate({action:'teacher_request_review',id:r.id,status:'Disetujui'})}>Terima</button>}
          {admin&&(isAwaitingAdmin(r)||isAwaitingSubstitute(r))&&<button type="button" className="btn" disabled={busy} onClick={()=>mutate({action:'teacher_request_review',id:r.id,status:'Ditolak'})}>Tolak</button>}
        </div></td>}
      </tr>)}
      {!requests.length&&<tr><td colSpan={readOnly?3:4}>Belum ada pengajuan.</td></tr>}
    </tbody></table></div>
  </section>;
}
