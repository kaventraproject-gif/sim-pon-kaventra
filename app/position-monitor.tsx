'use client';
import { classLabel } from './class-label';
import { isActiveStudent } from '../lib/student-profile';
import { downloadWorkbook } from '../lib/workbook';

import SearchBox from './search-box';
import {rankSearch,recordSearch} from '../lib/search';
import { useState,useEffect,useRef,type ReactNode } from 'react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { movementHeaders, movementRows } from '../lib/csv';
import { jakartaDate, permissionFrequency, positionTrips } from '../lib/operations';

type Props = {
  data: any;
  students: any[];
  canRecord: boolean;
  showPermissionHistory: boolean;
  familyView?:boolean;
  showExitTotal?:boolean;
  permissionPanel?:ReactNode;
  addPermission?:()=>void;
  canManageTrips?:boolean;
  showFrequencyCharts?:boolean;
  busy: boolean;
  officer: string;
  reduceMotion: boolean;
  mutate: (body: object) => Promise<boolean>;
};

export default function PositionMonitor({ data, students, canRecord, showPermissionHistory, familyView=false, showExitTotal=true, permissionPanel, addPermission, canManageTrips=false, showFrequencyCharts=true, busy, officer, reduceMotion, mutate }: Props) {
  const [exportError,setExportError]=useState('');
  const [mode, setMode] = useState<'Keluar'|'Kembali'|null>(null);
  const [studentId, setStudentId] = useState('');
  const [pickerQuery,setPickerQuery]=useState('');
  const [historyKind,setHistoryKind]=useState<'movement'|'permissions'>('movement');
  const [editTrip,setEditTrip]=useState<ReturnType<typeof positionTrips>[number]|null>(null);
  const [archiveTrip,setArchiveTrip]=useState<ReturnType<typeof positionTrips>[number]|null>(null);
  const editArea=useRef<HTMLFormElement>(null),archiveArea=useRef<HTMLDivElement>(null);
  useEffect(()=>{
   if(editTrip)editArea.current?.scrollIntoView({block:'center'});
   if(archiveTrip)archiveArea.current?.scrollIntoView({block:'center'});
  },[editTrip,archiveTrip]);
  const [query, setQuery] = useState('');
  const [room, setRoom] = useState('');
  const [pic, setPic] = useState('');
  const [status, setStatus] = useState('');
  const [period, setPeriod] = useState('Mingguan');
  const [end, setEnd] = useState(jakartaDate(new Date()));
  const day = new Date(end + 'T12:00:00Z');
  if (period === 'Mingguan') day.setUTCDate(day.getUTCDate() - 6);
  if (period === 'Bulanan') day.setUTCDate(1);
  const start = day.toISOString().slice(0, 10);
  const inRange = (at: string) => {
    const date = jakartaDate(at);
    return date >= start && date <= end;
  };
  const ids = new Set(students.map(student => student.id));
  const trips = positionTrips((data.positionEvents || []).filter((event: any) => canRecord || ids.has(event.studentId)));
  const open = new Map(trips.filter(trip => !trip.returned).map(trip => [trip.studentId, trip]));
  const latestTrips = new Map([...trips].reverse().map(trip => [trip.studentId, trip]));
  const currentStatus = (student: any) => {
    const trip = latestTrips.get(student.id);
    const legacy = (data.positions || []).filter((entry: any) => entry.studentId === student.id)
      .reduce((latest: any, entry: any) => !latest || entry.date >= latest.date ? entry : latest, null);
    if(trip&&(!familyView||!legacy||jakartaDate(trip.returned?.at||trip.at)>=legacy.date))
      return trip.returned?'Di Pondok':'Di Luar Pondok';
    const status = legacy?.status || student.position || (familyView?'Belum tercatat':'Di pondok');
    if(status.toLowerCase()==='di pondok')return 'Di Pondok';
    if(familyView&&['izin keluar','pulang','izin lainnya','rumah sakit','di luar pondok','di luar'].includes(status.toLowerCase()))return 'Di Luar Pondok';
    return status;
  };
  const active = students.filter(student => isActiveStudent(student.status));
  const inside = active.filter(student => currentStatus(student) === 'Di Pondok');
  const exits = trips.filter(trip => inRange(trip.at)).length;
  const entries=students.map(student=>recordSearch(data,student));
  const matchingStudents=new Set(rankSearch(entries,query).map(entry=>entry.row.id));
  const matches=(name:string,id:string)=>matchingStudents.has(id)||rankSearch([{row:id,label:name,ids:[id]}],query).length>0;
  const history = rankSearch(trips.map(trip=>{
    const entry=recordSearch(data,{id:trip.id,studentId:trip.studentId,name:trip.studentName,detail:trip.reason,room:trip.room});
    if(familyView)return {row:trip,label:[trip.destination,trip.reason,trip.returned?.note].filter(Boolean).join(' ')};
    return {...entry,row:trip,terms:[...(entry.terms||[]),trip.destination,trip.returned?.note]};
  }),query).map(entry=>entry.row).filter(trip =>
    (!room || trip.room === room) && (!pic || trip.actor === pic || trip.returned?.actor === pic) &&
    (!status || (status === 'Di Pondok') === Boolean(trip.returned)) &&
    (inRange(trip.at) || (trip.returned && inRange(trip.returned.at)) || !trip.returned));
  const stats = permissionFrequency((data.positions || []).filter((row:any)=>ids.has(row.studentId)), start, end);
  const frequency = students.filter(student => familyView||matches(student.name, student.id)).map(student => ({
    ...student, ...(stats.counts.get(student.id) || { exits:0, home:0 }),
  })).sort((a,b) => (b.exits+b.home) - (a.exits+a.home) || a.name.localeCompare(b.name));
  const selected = students.find(student => student.id === studentId);
  const selectedTrip = open.get(studentId);
  const candidates = mode === 'Kembali' ? [...open.values()].map(trip => ({ id:trip.studentId, name:trip.studentName }))
    : active.filter(student => !open.has(student.id));
  const candidateIds=new Set(candidates.map(candidate=>candidate.id));
  const candidateEntries=entries.filter(entry=>candidateIds.has(entry.row.id));
  const rankedCandidates=rankSearch(candidateEntries,pickerQuery).map(entry=>entry.row);
  const selectable=selected&&candidateIds.has(selected.id)&&!rankedCandidates.some(row=>row.id===selected.id)?
   [selected,...rankedCandidates]:rankedCandidates;
  const asLocal=(value:string|undefined)=>value?new Date(Date.parse(value)+7*3600000).toISOString().slice(0,16):'';
  const localNow = new Date(Date.now() + 7 * 3600000).toISOString().slice(0,16);

  return <div className="stack">
    <section className="glass padding">
      <div className="section-heading"><div><h2>Posisi Santri</h2><p>Keberadaan saat ini dan aktivitas dalam periode yang dipilih.</p></div>
        {canRecord && <div className="toolbar">
          <button className="btn primary" onClick={() => { setStudentId('');setPickerQuery(''); setMode('Keluar'); }}>Santri Keluar</button>
          <button className="btn" onClick={() => { setStudentId('');setPickerQuery(''); setMode('Kembali'); }}>Santri Kembali</button>
          {addPermission&&<button type="button" className="btn" onClick={addPermission}>Tambah izin / lokasi</button>}
        </div>}
      </div>
      {familyView&&students[0]&&<div className="info-strip family-position-summary"><span>Posisi saat ini <strong>{currentStatus(students[0]).replace('Di Luar Pondok','Di Luar')}</strong></span><span>Transaksi keluar pada periode ini <strong>{exits}</strong></span></div>}
      {!familyView&&<div className={showExitTotal?"summary-row":"summary-row position-summary-pair"}>
        <div><small>Santri di Luar Pondok</small><b>{open.size}</b></div>
        <div><small>Santri di Pondok</small><b>{inside.length}</b></div>
        {showExitTotal&&<div><small>Transaksi Keluar · periode</small><b>{exits}</b></div>}
      </div>}
      {active.some(student => !['Di Pondok','Di Luar Pondok'].includes(currentStatus(student))) &&
        <p className="muted">Posisi lama yang belum dikonfirmasi melalui transaksi baru ditampilkan di tabel status terakhir.</p>}
      {canRecord && mode && <form key={mode} className="form-grid" onSubmit={async event => {
        event.preventDefault();
        const fields = Object.fromEntries(new FormData(event.currentTarget));
        if (await mutate({ action:mode === 'Keluar' ? 'position_exit':'position_return', item:{ ...fields, tripId:selectedTrip?.id } })) setMode(null);
      }}>
        {permissionPanel&&<div className="full"><SearchBox entries={candidateEntries} label="Cari nama, NIS, atau NICK"
         value={pickerQuery} onChange={value=>{setPickerQuery(value);setStudentId('');}}
         onSelect={entry=>{setPickerQuery(entry.label);setStudentId(entry.row.id);}}/></div>}
        <label className="field full">Santri<select value={studentId} name="studentId" required onChange={event => setStudentId(event.target.value)}>
          <option value="">{candidates.length ? 'Pilih santri' : 'Tidak ada santri yang dapat dipilih'}</option>
          {(permissionPanel?selectable:candidates).map(student => <option key={student.id} value={student.id}>{student.name} · {student.id}</option>)}
        </select></label>
        {selected && <p className="full">{selected.name} · {selected.id} · {selected.room || 'Kamar belum diatur'} · {classLabel(data.classes?.find((entry: any) => entry.id === selected.classId)?.name)}</p>}
        {selectedTrip && <p className="full">Keluar {new Date(selectedTrip.at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} WIB · {selectedTrip.destination}</p>}
        <label className="field">Waktu {mode.toLowerCase()} (WIB)<input name="at" type="datetime-local" defaultValue={localNow} required/></label>
        {mode === 'Keluar' ? <>
          <label className="field">Perkiraan kembali (WIB)<input name="expectedAt" type="datetime-local" required/></label>
          <label className="field">Tujuan<input name="destination" maxLength={200} required/></label>
          <label className="field">Alasan<input name="reason" maxLength={500} required/></label>
        </> : <label className="field">Keterangan kembali<input name="note" maxLength={500}/></label>}
        <p className="full">Petugas pencatat: <b>{officer}</b></p>
        <div className="toolbar full"><button className="btn primary" disabled={busy || !studentId}>Simpan {mode.toLowerCase()}</button>
          <button type="button" className="btn" onClick={() => setMode(null)}>Batal</button></div>
      </form>}
    </section>

    <section className="glass padding">
      {permissionPanel&&<div className="toolbar" aria-label="Jenis riwayat">
       <button type="button" className="btn" aria-pressed={historyKind==='movement'} onClick={()=>setHistoryKind('movement')}>Keluar &amp; kembali</button>
       <button type="button" className="btn" aria-pressed={historyKind==='permissions'} onClick={()=>setHistoryKind('permissions')}>Izin &amp; lokasi</button>
      </div>}
      {permissionPanel&&historyKind==='permissions'?permissionPanel:<>
      <div className="section-heading"><div><h2>Riwayat Keluar dan Kembali Santri</h2><p>Santri yang belum kembali tetap terlihat di luar periode.</p></div>
        {exportError&&<p role="alert">{exportError}</p>}<button className="btn" disabled={!history.length} onClick={() => downloadWorkbook('Riwayat Keluar dan Kembali Santri.xlsx',movementHeaders,movementRows(history)).catch(()=>setExportError('Unduh Excel gagal. Silakan coba lagi.'))}>Unduh Excel (.xlsx)</button>
      </div>
      <div className="toolbar">
        {familyView?<label className="field">Pencarian Keterangan<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Cari tujuan, alasan, atau catatan"/></label>:
        <SearchBox entries={entries} label={permissionPanel?"Cari nama, NIS, NICK, atau keterangan":"Cari nama atau NIM santri"} value={query} onChange={setQuery}/>}
        <input aria-label="Tanggal akhir riwayat" type="date" value={end} onChange={event => { if(event.target.value) setEnd(event.target.value); }}/>
        <select aria-label="Periode riwayat" value={period} onChange={event => setPeriod(event.target.value)}>{['Harian','Mingguan','Bulanan'].map(label => <option key={label}>{label}</option>)}</select>
        {!familyView&&        <select aria-label="Status posisi" value={status} onChange={event => setStatus(event.target.value)}><option value="">Semua status</option><option>Di Pondok</option><option>Di Luar Pondok</option></select>}
        {!familyView&&        <select aria-label="Kamar" value={room} onChange={event => setRoom(event.target.value)}><option value="">Semua kamar</option>{[...new Set<string>(trips.map(trip => trip.room).filter(Boolean))].sort().map(label => <option key={label}>{label}</option>)}</select>}
        {canRecord && <select aria-label="PIC Keamanan" value={pic} onChange={event => setPic(event.target.value)}><option value="">Semua PIC</option>{[...new Set<string>(trips.flatMap(trip => [trip.actor,trip.returned?.actor]).filter(Boolean))].sort().map(label => <option key={label}>{label}</option>)}</select>}
      </div>
      {canManageTrips&&editTrip&&<form ref={editArea} key={editTrip.id} className="form-grid" onSubmit={async e=>{
       e.preventDefault();
       if(await mutate({action:'position_trip_edit',item:{id:editTrip.id,...Object.fromEntries(new FormData(e.currentTarget))}}))setEditTrip(null);
      }}>
       <h3 className="full">Edit transaksi {editTrip.studentName}</h3>
       <label className="field">Keluar (WIB)<input name="at" type="datetime-local" defaultValue={asLocal(editTrip.at)} required/></label>
       <label className="field">Perkiraan kembali (WIB)<input name="expectedAt" type="datetime-local" defaultValue={asLocal(editTrip.expectedAt)} required/></label>
       <label className="field">Tujuan<input name="destination" maxLength={200} defaultValue={editTrip.destination} required/></label>
       <label className="field">Alasan<input name="reason" maxLength={500} defaultValue={editTrip.reason} required/></label>
       {editTrip.returned&&<>
        <label className="field">Kembali (WIB)<input name="returnedAt" type="datetime-local" defaultValue={asLocal(editTrip.returned.at)} required/></label>
        <label className="field">Keterangan kembali<input name="note" maxLength={500} defaultValue={editTrip.returned.note}/></label>
       </>}
       <div className="toolbar full"><button className="btn primary" disabled={busy}>Simpan perubahan</button>
        <button type="button" className="btn" onClick={()=>setEditTrip(null)}>Batal</button></div>
      </form>}
      {canManageTrips&&archiveTrip&&<div ref={archiveArea} className="info-strip" role="region" aria-label="Konfirmasi arsip transaksi">
       <p>Arsipkan transaksi {archiveTrip.studentName}? Catatan keluar dan kembali dipindahkan bersama. Admin dapat memulihkannya lewat Laporan.</p>
       <button type="button" className="btn danger" disabled={busy} onClick={async()=>{
        if(await mutate({action:'position_trip_archive',item:{id:archiveTrip.id}}))setArchiveTrip(null);
       }}>Ya, hapus ke arsip</button><button type="button" className="btn" onClick={()=>setArchiveTrip(null)}>Batal</button>
      </div>}
      <div className={canManageTrips?'discipline-history':undefined} tabIndex={canManageTrips?0:undefined}>
      <DataTable headers={canRecord ? movementHeaders : movementHeaders.filter((_,i) => i !== 9 && i !== 10)}
        rows={movementRows(history).map(row => canRecord ? row : row.filter((_,i) => i !== 9 && i !== 10))}
        actions={canManageTrips?history.map(trip=><div className="toolbar">
         <button type="button" className="btn" disabled={busy} onClick={()=>{setArchiveTrip(null);setEditTrip(trip);}}>Edit</button>
         <button type="button" className="btn danger" disabled={busy} onClick={()=>{setEditTrip(null);setArchiveTrip(trip);}}>Hapus</button>
        </div>):undefined}/>
      </div>
      {showPermissionHistory && !!data.positions?.length && <><h3 className="sub-heading">Riwayat izin sebelumnya</h3>
        <DataTable headers={['Tanggal','Nama Santri','ID Santri','Posisi','Batas Kembali','Keterangan']}
          rows={data.positions.filter((entry: any) => ids.has(entry.studentId)&&(!familyView||rankSearch([{row:entry,label:entry.detail||''}],query).length>0)).map((entry: any) =>
            [entry.date, students.find(student => student.id === entry.studentId)?.name, entry.studentId, entry.status, entry.returnDate, entry.detail])}/></>}
      </>}
    </section>

    <section className="glass padding">
      <div className="section-heading"><div><h2>Frekuensi Izin Keluar dan Izin Pulang</h2><p>{start} – {end}</p></div></div>
      {showFrequencyCharts&&!familyView&&<div className="position-charts">
        <MovementChart title="Izin per hari" records={stats.days} label="date" reduceMotion={reduceMotion}/>
        <MovementChart title="Santri dengan izin terbanyak" records={frequency.filter(student => student.exits || student.home).slice(0,8)} label="name" reduceMotion={reduceMotion}/>
      </div>}
      <DataTable headers={['No.','Nama Santri','ID Santri','Izin Keluar','Izin Pulang','Status Terakhir']}
        rows={frequency.map((student,i) => [i+1,student.name,student.id,student.exits,student.home,
          currentStatus(student)])}/>
    </section>
  </div>;
}

export function DataTable({headers, rows, actions}: {headers: string[]; rows: unknown[][];actions?:ReactNode[]}) {
  return <div className="table-scroll"><table>
    <thead><tr>{headers.map(header => <th key={header} scope="col">{header}</th>)}{actions&&<th scope="col">Tindakan</th>}</tr></thead>
    <tbody>{rows.map((row,i) => <tr key={i}>{row.map((cell,j) => <td key={j}>{String(cell ?? '—')}</td>)}{actions&&<td>{actions[i]}</td>}</tr>)}
      {!rows.length && <tr><td colSpan={headers.length+(actions?1:0)}>Belum ada data.</td></tr>}
    </tbody>
  </table></div>;
}

function MovementChart({title,records,label,reduceMotion}: {title:string;records:any[];label:string;reduceMotion:boolean}) {
  return <div><h3>{title}</h3>{records.length ?
    <div style={{height:230}}><ResponsiveContainer width="100%" height="100%"><BarChart data={records}>
      <CartesianGrid vertical={false} strokeDasharray="3 3"/><XAxis dataKey={label} tick={{fontSize:12,fontWeight:500}}/>
      <YAxis allowDecimals={false} width={28}/><Tooltip/><Legend/>
      <Bar dataKey="exits" name="Izin Keluar" fill="#21735b" isAnimationActive={!reduceMotion}/>
      <Bar dataKey="home" name="Izin Pulang" fill="#aa7733" isAnimationActive={!reduceMotion}/>
    </BarChart></ResponsiveContainer></div> : <p className="empty">Belum ada transaksi pada periode ini.</p>}</div>;
}
