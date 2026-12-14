'use client';

import type {ReactNode} from 'react';
import {leaveStatuses} from '../lib/operations';
import {emptyLocationFilters,type LocationHistoryFilters} from '../lib/location-history';

export default function LocationFilters({filters,options,search,onChange,onReset}: {
  filters:LocationHistoryFilters;
  options:string[];
  search:ReactNode;
  onChange:(filters:LocationHistoryFilters)=>void;
  onReset:()=>void;
}) {
  const update=(key:keyof LocationHistoryFilters,value:string)=>onChange({...filters,[key]:value});
  const reversed=filters.period==='custom'&&filters.start&&filters.end&&filters.start>filters.end;
  return <>
    <div className="location-filters">
      <div className="location-search">{search}</div>
      <label className="field">Jenis izin
        <select value={filters.kind} onChange={e=>update('kind',e.target.value)}>
          <option value="">Semua jenis</option>
          {leaveStatuses.map(status=><option key={status}>{status}</option>)}
          <option value="Lokasi">Catatan lokasi</option>
        </select>
      </label>
      <label className="field">Status saat dicatat
        <select value={filters.status} onChange={e=>update('status',e.target.value)}>
          <option value="">Semua status</option>
          {options.map(status=><option key={status}>{status}</option>)}
        </select>
      </label>
      <label className="field">Periode riwayat
        <select value={filters.period} onChange={e=>update('period',e.target.value)}>
          <option value="">Semua tanggal</option><option value="today">Hari ini</option>
          <option value="week">7 hari terakhir</option><option value="month">Bulan ini</option>
          <option value="custom">Rentang tanggal</option>
        </select>
      </label>
      {filters.period==='custom'&&<>
        <label className="field">Tanggal mulai<input type="date" value={filters.start} onChange={e=>update('start',e.target.value)}/></label>
        <label className="field">Tanggal akhir<input type="date" value={filters.end} onChange={e=>update('end',e.target.value)}/></label>
      </>}
      <button type="button" className="btn" onClick={()=>{onChange(emptyLocationFilters);onReset();}}>Reset filter</button>
    </div>
    {reversed&&<p className="warning" role="status">Tanggal mulai harus sama dengan atau sebelum tanggal akhir.</p>}
  </>;
}
