'use client';

import { useState } from 'react';
import {
  reportCategories, type ReportIssueDates, type ReportSignature, type ReportSignatureForm, type ReportSignatures,
} from '../lib/report-signatures';

const fields = [
  ['dzuriyahRight', 'Dzuriyah sisi kanan'], ['dzuriyahLeft', 'Dzuriyah sisi kiri'],
  ['chair', 'Ketua Pondok'], ['place', 'Tempat cetak'],
] as const;

export default function ReportSignatureSettings({signatures,dates,years,term,save}: {
  signatures?: ReportSignatures;
  dates?: ReportIssueDates;
  years?: ReportIssueDates;
  term: string;
  save: (item: ReportSignatureForm) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  return <>
    <button type="button" className="btn" onClick={()=>setOpen(true)}>Tanda tangan dan tempat cetak</button>
    {open&&<div className="modal-backdrop">
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="report-signature-heading">
        <div className="modal-heading"><h2 id="report-signature-heading">Tanda tangan E-Rapor</h2></div>
        <form className="form-grid" onSubmit={async event=>{
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const read = (category: string, key: string) => String(values.get(category+'.'+key) || '');
          const item = Object.fromEntries(reportCategories.map(category=>[
            category,
            {...Object.fromEntries(fields.map(([key])=>[key,read(category,key)])) as ReportSignature,
              issueDate:read(category,'issueDate'),issueYear:read(category,'issueYear')},
          ])) as ReportSignatureForm;
          setSaving(true);
          try { if(await save(item))setOpen(false); }
          finally { setSaving(false); }
        }}>
          <p className="full">Untuk PDF Arab, isi nama penanda tangan dan tempat cetak sesuai ejaan pondok. Tempat bawaan adalah واتوچونغول (Watucongol). Tanggal di bawah berlaku untuk {term}.</p>
          {reportCategories.map(category=><fieldset key={category} className="full report-signature-fields">
            <legend>Rapor {category}</legend>
            {fields.map(([key,label])=><label key={key} className="field">{label} {category}
              <input name={category+'.'+key} defaultValue={signatures?.[category]?.[key]} maxLength={120} dir="auto"/>
            </label>)}
            <label className="field">Tanggal cetak {category}
              <input type="date" name={category+'.issueDate'} defaultValue={dates?.[category]}/>
            </label>
            <label className="field">Tahun cetak Arab {category}
              <input name={category+'.issueYear'} placeholder="٢٠٢٦" defaultValue={years?.[category]} maxLength={4} dir="rtl"/>
              <small>Kosongkan untuk mengikuti tahun dari tanggal cetak.</small>
            </label>
          </fieldset>)}
          <p className="full">Nama orang tua atau wali diambil dari Data Induk Santri. Jika tanggal kategori kosong, rapor memakai tanggal terbit pada pengaturan periode.</p>
          <div className="modal-actions full">
            <button type="button" className="btn" disabled={saving} onClick={()=>setOpen(false)}>Batal</button>
            <button className="btn primary" disabled={saving}>Simpan</button>
          </div>
        </form>
      </section>
    </div>}
  </>;
}
