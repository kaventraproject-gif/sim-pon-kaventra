'use client';
import {useState} from 'react';
import {Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis} from 'recharts';
import {rankSearch} from '../lib/search';
import {permissionTrend,securitySummary,type SecurityPeriod} from '../lib/security-dashboard';

const shortDate=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'short',timeZone:'UTC'});
const showDate=(date:string)=>shortDate.format(new Date(date+'T12:00:00Z'));

export function SecurityPeriodPicker({period,setPeriod}:{period:SecurityPeriod;setPeriod:(period:SecurityPeriod)=>void}) {
 return <div className="academic-filter-grid security-period">
  <label className="field">Periode<select value={period.mode} onChange={e=>setPeriod({...period,mode:e.target.value==='month'?'month':'date'})}>
   <option value="date">Tanggal tertentu</option><option value="month">Bulan tanggal terpilih</option>
  </select></label>
  <label className="field">{period.mode==='month'?'Sampai tanggal':'Tanggal'}<input type="date" value={period.date}
   onChange={e=>{if(e.target.value)setPeriod({...period,date:e.target.value});}}/></label>
 </div>;
}

type Summary=ReturnType<typeof securitySummary>;
const cards=[['boyong','Santri Boyong','Status saat ini'],['home','Santri Izin Pulang','Sesuai periode'],['outside','Belum Kembali','Masih di luar pondok']] as const;
type Card=(typeof cards)[number][0];

export default function SecurityDashboard({summary,period,setPeriod,open}:{summary:Summary;period:SecurityPeriod;
 setPeriod:(period:SecurityPeriod)=>void;open:(view:'history'|'points')=>void}) {
 const [group,setGroup]=useState<Card|null>(null);
 const [query,setQuery]=useState('');
 const selected=cards.find(([key])=>key===group);
 const entries=group?summary[group].map(row=>({row,label:row.name,ids:[row.id],detail:row.detail,terms:[row.detail]})):[];
 const rows=rankSearch(entries,query).map(entry=>entry.row);
 return <div className="stack">
  <section className="glass padding stack">
   <div className="section-heading"><div><h2>Ringkasan Keamanan</h2><p>Pilih kartu untuk membuka daftar santri terkait.</p></div></div>
   <SecurityPeriodPicker period={period} setPeriod={setPeriod}/>
   <div className="security-dashboard-cards">{cards.map(([key,label,caption],i)=><button className={'stat glass stat-'+i} type="button"
    key={key} aria-expanded={group===key} aria-controls={group===key?'security-card-details':undefined}
    onClick={()=>{setGroup(group===key?null:key);setQuery('');}}>
    <span>{label}</span><strong>{summary[key].length}</strong><small>{caption}</small>
   </button>)}</div>
   {selected&&<section id="security-card-details" className="stack" aria-label={selected[1]}>
    <h3>{selected[1]}</h3><label className="field">Cari nama, NIS, atau keterangan<input value={query} onChange={e=>setQuery(e.target.value)}/></label>
    <div className="discipline-history" role="region" aria-label={'Rincian '+selected[1]} tabIndex={0}><table>
     <thead><tr><th>Nama santri</th><th>NIS</th><th>Tanggal</th><th>Keterangan</th></tr></thead>
     <tbody>{rows.map(row=><tr key={row.id}><td>{row.name}</td><td>{row.id}</td><td>{row.date||'—'}</td><td>{row.detail||'—'}</td></tr>)}
      {!rows.length&&<tr><td colSpan={4}>Belum ada santri yang sesuai.</td></tr>}</tbody>
    </table></div>
   </section>}
  </section>
  <section className="glass padding stack">
   <div className="section-heading"><div><h2>Pelanggaran per kategori</h2><p>Jumlah catatan pelanggaran pada periode terpilih.</p></div></div>
   <div className="table-scroll"><table><thead><tr><th>Ringan</th><th>Sedang</th><th>Berat</th></tr></thead>
    <tbody><tr><td>{summary.violations.Ringan}</td><td>{summary.violations.Sedang}</td><td>{summary.violations.Berat}</td></tr></tbody></table></div>
   <div className="toolbar"><button type="button" className="btn" onClick={()=>open('history')}>Riwayat Pelanggaran</button>
    <button type="button" className="btn" onClick={()=>open('points')}>Rekap Poin</button></div>
  </section>
 </div>;
}

export function SecurityDisciplineSummary({summary,period,setPeriod,reduceMotion}:{
 summary:Summary;period:SecurityPeriod;setPeriod:(period:SecurityPeriod)=>void;reduceMotion:boolean;
}) {
 const trend=permissionTrend(summary.daily,period);
 const delta=trend.today-trend.yesterday;
 return <section className="glass padding stack">
  <div className="section-heading"><div><h2>Tren Izin Santri</h2><p>Grafik menghitung catatan izin per hari. {period.mode==='date'?'Rentang grafik mencakup tujuh hari hingga tanggal terpilih.':''}</p></div></div>
  <SecurityPeriodPicker period={period} setPeriod={setPeriod}/>
  <div className="security-trend-chart" aria-label="Grafik tren harian izin">
   <ResponsiveContainer width="100%" height="100%"><AreaChart data={trend.days}>
    <CartesianGrid strokeDasharray="4 4" vertical={false}/><XAxis dataKey="date" tickFormatter={showDate} minTickGap={24}/>
    <YAxis width={32} allowDecimals={false}/><Tooltip labelFormatter={value=>showDate(String(value))}/>
    <Area name="Izin" dataKey="izin" stroke="#16785d" fill="#d5eadb" strokeWidth={2} isAnimationActive={!reduceMotion}/>
   </AreaChart></ResponsiveContainer>
  </div>
  <p><strong>{showDate(period.date)}</strong> · {trend.today} izin | <strong>{showDate(trend.previousDate)}</strong> · {trend.yesterday} izin · {delta===0?'Sama dengan hari sebelumnya':delta>0?'Naik '+delta:'Turun '+Math.abs(delta)}</p>
  <p>{trend.max?<>Tertinggi · <strong>{trend.max} izin</strong> pada {trend.peak.map(showDate).join(', ')}.</>:'Belum ada catatan izin pada rentang grafik.'}</p>
 </section>;
}
