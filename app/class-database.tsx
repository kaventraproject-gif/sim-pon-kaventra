'use client';
import { classLabel } from './class-label';

import { useState } from 'react';
import AcademicFilters,{type AcademicFilterValue} from './academic-filters';
import { academicTerms } from '../lib/academic-scope';
import { classDirectory,planClassRollover,promotable,type Classroom,type DirectoryState } from '../lib/class-directory';
import { reportCategory } from '../lib/report-signatures';
import { termKey } from '../lib/report-data';

export default function ClassDatabase({data,busy,revision,edit,add,mutate}:{
 data:DirectoryState;busy:boolean;revision:number;edit:(room:Classroom)=>void;add:()=>void;
 mutate:(body:object)=>Promise<boolean>;
}) {
 const active={year:data.settings.year,semester:data.settings.semester,category:'',month:''};
 const terms=academicTerms(data.settings,[...data.grades,...Object.keys(data.classArchives||{}).map(key=>{
  const [year,semester]=JSON.parse(key);
  return {year,semester};
 })]);
 const [filters,setFilters]=useState<AcademicFilterValue|null>(null);
 const value=filters&&terms.some(term=>termKey(term)===termKey(filters))?filters:active;
 const [roomId,setRoom]=useState('');
 const [query,setQuery]=useState('');
 const [memberQuery,setMemberQuery]=useState('');
 const [mode,setMode]=useState<'add'|'move'|null>(null);
 const [selected,setSelected]=useState('');
 const [destination,setDestination]=useState('');
 const [rollover,setRollover]=useState(false);
 const [manage,setManage]=useState(false);
 const [periodDraft,setPeriodDraft]=useState({year:'',semester:'',start:'',end:''});
 const [targetKey,setTargetKey]=useState('');
 const [activateKey,setActivateKey]=useState('');
 const [destinations,setDestinations]=useState<Record<string,string>>({});
 const [reviewedRevision,setReviewedRevision]=useState<number|null>(null);
 const confirmed=reviewedRevision===revision;
 const {rows,current,fromGrades}=classDirectory(data,value,value.category);
 const matching=rows.filter(row=>row.name.toLowerCase().includes(query.trim().toLowerCase()));
 const room=matching.find(row=>row.id===roomId);
 const memberById=new Map(data.students.map(member=>[member.id,member]));
 const roomById=new Map(data.classes.map(entry=>[entry.id,entry]));
 const selectedMember=memberById.get(selected);
 const search=memberQuery.trim().toLowerCase();
 const candidates=mode==='add'&&room&&search?data.students.filter(member=>member.classId!==room.id&&member.status!=='Alumni'&&
  member.status!=='Boyong'&&(!value.category||reportCategory(member.gender)===value.category)&&
  (member.name.toLowerCase().includes(search)||member.id.toLowerCase().includes(search))).slice(0,30):[];
 const counts=new Map<string,number>();
 for(const member of data.students)if(promotable(member)&&roomById.has(member.classId))counts.set(member.classId,(counts.get(member.classId)||0)+1);
 const gradeTerms=new Set(data.grades.map(termKey));
 const available=terms.filter(term=>{
  const key=termKey(term);
  return key!==termKey(active)&&data.settings.reportPeriods?.[key]&&!data.classArchives?.[key]&&!gradeTerms.has(key);
 });
 const target=available.find(term=>termKey(term)===targetKey);
 const canRollover=current&&counts.size>0;
 const rolloverInput={source:{year:active.year,semester:active.semester},target,destinations};
 let plan:ReturnType<typeof planClassRollover>|undefined;
 let planError='';
 if(rollover&&target&&Object.keys(destinations).length===counts.size)try { plan=planClassRollover(data,rolloverInput); }
 catch(error) { planError=(error as Error).message; }
 const clearMember=()=>{setMode(null);setSelected('');setDestination('');setMemberQuery('');};
 const choose=(next:AcademicFilterValue)=>{setFilters(next);setRoom('');clearMember();setRollover(false);setReviewedRevision(null);};
 async function saveMember(){
  if(!room||!selectedMember)return;
  const ok=await mutate({action:'class_member',item:{studentId:selectedMember.id,
   sourceId:mode==='add'?selectedMember.classId:room.id,destinationId:mode==='add'?room.id:destination}});
  if(ok)clearMember();
 }
 return <div className="stack">
  <AcademicFilters classes value={value} terms={terms} settings={data.settings} onChange={choose} onReset={()=>choose(active)}/>
  <section className="glass padding class-db">
   <div className="section-heading"><div><h2>Periode akademik</h2><p>Aktif · {active.year} · {active.semester}</p></div>
    <button type="button" className="btn" aria-expanded={manage} onClick={()=>setManage(!manage)}>Kelola tahun ajaran &amp; semester</button>
   </div>
   {manage&&<div className="class-db-form">
    <label className="field">Muat periode untuk mengubah tanggal<select defaultValue="" onChange={e=>{
     const term=terms.find(term=>termKey(term)===e.target.value);
     const dates=term&&data.settings.reportPeriods?.[termKey(term)];
     setPeriodDraft(term?{...term,start:dates?.start||'',end:dates?.end||''}:{year:'',semester:'',start:'',end:''});
    }}><option value="">Periode baru</option>{terms.map(term=><option key={termKey(term)} value={termKey(term)}>{term.year} · {term.semester}</option>)}</select></label>
    <form className="form-grid" onSubmit={async e=>{
     e.preventDefault();
     await mutate({action:'academic_period_save',item:periodDraft});
    }}>
     <label className="field">Tahun ajaran<input required maxLength={32} value={periodDraft.year} onChange={e=>setPeriodDraft({...periodDraft,year:e.target.value})}/></label>
     <label className="field">Nama semester<input required maxLength={48} value={periodDraft.semester} onChange={e=>setPeriodDraft({...periodDraft,semester:e.target.value})}/></label>
     <label className="field">Tanggal awal<input type="date" value={periodDraft.start} onChange={e=>setPeriodDraft({...periodDraft,start:e.target.value})}/></label>
     <label className="field">Tanggal akhir<input type="date" min={periodDraft.start} value={periodDraft.end} onChange={e=>setPeriodDraft({...periodDraft,end:e.target.value})}/></label>
     <div className="full"><button className="btn primary" disabled={busy}>Simpan tahun ajaran &amp; semester</button></div>
    </form>
    <p>Nama atau tahun yang berbeda disimpan sebagai periode baru. Periode sebelumnya tetap bisa dibuka lewat filter.</p>
    <form className="form-grid" onSubmit={async e=>{
     e.preventDefault();
     const term=available.find(term=>termKey(term)===activateKey);
     if(term&&await mutate({action:'academic_period_activate',item:term})){
      setActivateKey('');setFilters(null);setRoom('');clearMember();setRollover(false);
     }
    }}>
     <label className="field">Ganti periode aktif<select required value={activateKey} onChange={e=>setActivateKey(e.target.value)}>
      <option value="">Pilih periode</option>{available.map(term=><option key={termKey(term)} value={termKey(term)}>{term.year} · {term.semester}</option>)}
     </select></label>
     <div className="full"><button className="btn" disabled={busy||!available.some(term=>termKey(term)===activateKey)}>Aktifkan periode tanpa memindahkan kelas</button></div>
    </form>
   </div>}
  </section>
  <section className="glass padding class-db">
   <div className="section-heading">
    <div><h2>Daftar kelas</h2><p>{value.year} · Semester {value.semester}</p></div>
    {current&&<div className="class-db-actions">
     <button className="btn" type="button" disabled={busy} onClick={add}>Tambah kelas</button>
     <button className="btn" type="button" disabled={!canRollover||busy} aria-expanded={rollover}
      onClick={()=>{setRollover(!rollover);setDestinations({});setReviewedRevision(null);}}>Naik kelas &amp; kelulusan</button>
    </div>}
   </div>
   {current&&!canRollover&&<p className="muted">Kenaikan kelas memerlukan santri aktif di setidaknya satu kelas.</p>}
   {fromGrades&&<p className="info-strip">Periode ini belum memiliki arsip kelas lengkap. Daftar diambil dari riwayat nilai yang memiliki kelas tercatat.</p>}
   {rollover&&canRollover&&<div className="class-db-form">
    <h3>Persiapan kenaikan kelas &amp; kelulusan</h3>
    <p>Sistem mengarsipkan daftar kelas sekarang dan mengaktifkan periode tujuan. Santri berstatus Aktif, Ketua Pondok, dan Pengurus disertakan.</p>
    <label className="field">Periode tujuan<select value={targetKey} onChange={e=>{setTargetKey(e.target.value);setReviewedRevision(null);}}>
     <option value="">Pilih periode tujuan</option>{available.map(term=><option key={termKey(term)} value={termKey(term)}>{term.year} · {term.semester}</option>)}
    </select></label>
    {!available.length&&<p>Tambahkan periode tujuan lewat Kelola tahun ajaran &amp; semester.</p>}
    <div className="academic-filter-grid">
     {data.classes.filter(entry=>counts.has(entry.id)).map(entry=><label className="field" key={entry.id}>
      {classLabel(entry.name)} · {counts.get(entry.id)} santri
      <select value={destinations[entry.id]||''} onChange={e=>{
       setDestinations(previous=>({...previous,[entry.id]:e.target.value}));setReviewedRevision(null);
      }}>
       <option value="">Pilih tujuan</option><option value="stay">Tetap di kelas</option><option value="graduate">Lulus sebagai alumni</option>
       {data.classes.filter(target=>target.id!==entry.id).map(target=><option key={target.id} value={'class:'+target.id}>Naik ke {classLabel(target.name)}</option>)}
      </select>
     </label>)}
    </div>
    {planError&&<p role="status">{planError}</p>}
    {plan&&<><p role="status">{plan.promoted} naik kelas · {plan.graduated} lulus · {plan.staying} tetap.</p>
     <label className="class-db-confirm"><input type="checkbox" checked={confirmed} onChange={e=>setReviewedRevision(e.target.checked?revision:null)}/> Saya sudah memeriksa semua tujuan dan periode baru.</label>
     <button type="button" className="btn primary" disabled={!confirmed||busy} onClick={async()=>{
      if(await mutate({action:'class_rollover',item:rolloverInput})){
       setFilters(null);setRoom('');clearMember();setRollover(false);setDestinations({});setReviewedRevision(null);
      }
     }}>Simpan kenaikan &amp; kelulusan</button>
    </>}
   </div>}
   <label className="field class-db-search">Cari kelas<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Contoh: 1 Tsanawiyah"/></label>
   <ul className="class-db-list">{matching.map(entry=><li key={entry.id}>
    <button className="btn class-db-row" type="button" aria-expanded={room?.id===entry.id}
     onClick={()=>{setRoom(room?.id===entry.id?'':entry.id);clearMember();}}><strong>{classLabel(entry.name)}</strong><span>{entry.members.length} santri</span></button>
   </li>)}</ul>
   {!matching.length&&<p className="muted">Belum ada kelas yang sesuai.</p>}
   {room&&<section className="class-db-detail" aria-label={'Detail '+classLabel(room.name)}>
    <div className="section-heading"><div><h3>{classLabel(room.name)}</h3><p>Wali kelas · {room.guardian||'Belum tercatat'}<br/>Ketua kelas · {room.leader||'Belum tercatat'}</p></div>
     {current&&<div className="class-db-actions">
      <button type="button" className="btn" disabled={busy} onClick={()=>{const entry=roomById.get(room.id);if(entry)edit(entry);}}>Edit kelas, wali &amp; ketua</button>
      <button type="button" className="btn primary" disabled={busy} onClick={()=>{clearMember();setMode('add');}}>Tambah anggota</button>
     </div>}
    </div>
    {mode&&current&&<div className="class-db-form">
     <h4>{mode==='add'?'Tambah anggota':'Kelola anggota'}</h4>
     {mode==='add'?<>
      <label className="field">Cari nama atau NIS<input value={memberQuery} onChange={e=>{setMemberQuery(e.target.value);setSelected('');}}/></label>
      {search&&<label className="field">Hasil pencarian<select value={selected} onChange={e=>setSelected(e.target.value)}>
       <option value="">{candidates.length?'Pilih santri':'Santri tidak ditemukan'}</option>
       {candidates.map(member=><option key={member.id} value={member.id}>{member.name} · {member.id} · {classLabel(roomById.get(member.classId)?.name)||'Tanpa kelas'}</option>)}
      </select></label>}
      {selectedMember?.classId&&<p className="muted">Santri dipindahkan dari {classLabel(roomById.get(selectedMember.classId)?.name)||selectedMember.classId}.</p>}
     </>:<>
      <p>{selectedMember?.name} · {selected}</p>
      <label className="field">Kelas tujuan<select value={destination} onChange={e=>setDestination(e.target.value)}>
       <option value="">Lepas dari kelas</option>
       {data.classes.filter(entry=>entry.id!==room.id).map(entry=><option key={entry.id} value={entry.id}>{classLabel(entry.name)}</option>)}
      </select></label>
     </>}
     <div className="class-db-actions">
      <button type="button" className="btn" onClick={clearMember}>Batal</button>
      <button type="button" className="btn primary" disabled={!selected||busy} onClick={saveMember}>
       {mode==='add'?'Simpan anggota':destination?'Pindahkan anggota':'Lepas anggota'}</button>
     </div>
    </div>}
    <div className="class-db-scroll" tabIndex={0} aria-label="Anggota kelas">
     <table><thead><tr><th>No. absen</th><th>Nama santri</th><th>NIS</th>{current&&<th>Tindakan</th>}</tr></thead>
      <tbody>{[...room.members].sort((a,b)=>Number(a.rollNumber||Infinity)-Number(b.rollNumber||Infinity)||a.name.localeCompare(b.name,'id')).map(member=>
       <tr key={member.id}><td>{current?<form className="class-roll-edit" onSubmit={async event=>{
         event.preventDefault();
         const form=event.currentTarget;
         const rollNumber=new FormData(form).get('rollNumber');
         await mutate({action:'class_roll_number',item:{studentId:member.id,classId:room.id,rollNumber}});
        }}>
         <input key={member.rollNumber||'new'} name="rollNumber" defaultValue={member.rollNumber||''} inputMode="numeric"
          pattern="[0-9]{1,12}" maxLength={12} required aria-label={'Nomor absen '+member.name}/>
         <button type="submit" className="btn" disabled={busy}>Simpan</button>
        </form>:member.rollNumber||'—'}</td><td>{member.name}</td><td>{member.id}</td>{current&&<td>
        <button type="button" className="btn" disabled={busy} aria-label={'Kelola '+member.name} onClick={()=>{clearMember();setSelected(member.id);setMode('move');}}>Kelola</button>
       </td>}</tr>)}</tbody>
     </table>
     {!room.members.length&&<p className="muted">Belum ada anggota kelas.</p>}
    </div>
   </section>}
  </section>
 </div>;
}

