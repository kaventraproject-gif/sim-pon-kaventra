'use client';

import {useId,useState} from 'react';
import {ChevronDown} from 'lucide-react';
import {academicMonths,academicWindow} from '../lib/academic-scope';

export type AcademicFilterValue = {year:string;semester:string;category:string;month:string};
const monthLabel=new Intl.DateTimeFormat('id-ID',{month:'long',year:'numeric',timeZone:'UTC'});

export default function AcademicFilters({value,terms,settings,onChange,onReset,classes=false}: {
 classes?:boolean;
 value:AcademicFilterValue;
 terms:{year:string;semester:string}[];
 settings:Parameters<typeof academicWindow>[0];
 onChange:(value:AcademicFilterValue)=>void;
 onReset:()=>void;
}) {
 const [expanded,setExpanded]=useState(false);
 const contentId=useId();
 const years=[...new Set(terms.map(term=>term.year))];
 const semesters=terms.filter(term=>term.year===value.year).map(term=>term.semester);
 const window=academicWindow(settings,value);
 const periodLabel=value.month?monthLabel.format(new Date(value.month+'-01T12:00:00Z')):'Satu semester';
 return <section className={'glass padding academic-filter-panel'+(classes?'':' academic-filter-compact')}
  data-expanded={expanded} aria-labelledby={contentId+'-title'}>
  <div className="section-heading"><div><h2 id={contentId+'-title'}>{classes?'Filter Database Kelas':'Filter Akademik'}</h2>
   {!classes&&<p className="academic-filter-help">Periode bulanan menyaring jadwal pengganti dan hari libur.</p>}</div>
   <button type="button" className="btn academic-filter-reset" onClick={onReset}>Reset filter</button>
   {!classes&&<button type="button" className="btn academic-filter-toggle" aria-expanded={expanded} aria-controls={contentId}
    onClick={()=>setExpanded(value=>!value)}>{expanded?'Tutup':'Ubah filter'}<ChevronDown size={16} aria-hidden="true"/></button>}
  </div>
  {!classes&&<p className="academic-filter-selection">{[value.category||'Semua santri',value.year,value.semester,periodLabel].join(' · ')}</p>}
  <div id={contentId} className="academic-filter-controls">
  <div className="academic-filter-grid">
   <label className="field">{classes?'PA / PI (Putra / Putri)':'Putra / Putri'}<select value={value.category} onChange={e=>onChange({...value,category:e.target.value})}>
    <option value="">Semua santri</option><option>Putra</option><option>Putri</option>
   </select></label>
   <label className="field">{classes?'Tahun ajaran / periode':'Tahun pelajaran'}<select value={value.year} onChange={e=>{
    const year=e.target.value;
    const available=terms.filter(term=>term.year===year);
    const semester=available.some(term=>term.semester===value.semester)?value.semester:available[0].semester;
    onChange({...value,year,semester,month:''});
   }}>{years.map(year=><option key={year}>{year}</option>)}</select></label>
   <label className="field">Semester<select value={value.semester} onChange={e=>onChange({...value,semester:e.target.value,month:''})}>
    {semesters.map(semester=><option key={semester}>{semester}</option>)}
   </select></label>
   {!classes&&<label className="field">Periode<select value={value.month} onChange={e=>onChange({...value,month:e.target.value})}>
    <option value="">Satu semester</option>
    {academicMonths(window).map(month=><option key={month} value={month}>{monthLabel.format(new Date(month+'-01T12:00:00Z'))}</option>)}
   </select></label>}
  </div>
  {!classes&&!window&&<p className="academic-filter-note">Rentang tanggal semester ini belum tersedia. Agenda bertanggal tidak ditampilkan.</p>}
  {!classes&&<button type="button" className="btn academic-filter-mobile-reset" onClick={onReset}>Reset filter</button>}
  </div>
 </section>;
}
