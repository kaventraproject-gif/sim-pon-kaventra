'use client';

import { useState } from 'react';
import { downloadWorkbook } from '../lib/workbook';

const publicPath = '/?akun=daftar-wali';
const headers = ['NIS', 'Email Wali'];
type Row = { nis: string; email: string };
type Review = { fingerprint: string; removed: number; relations: number; students: number; guardians: number };

function rowsFromText(text: string): Row[] {
  const lines = text.trim().split(/\r?\n/).filter(line => line.trim());
  if (/^nis[\t,]/i.test(lines[0] || '')) lines.shift();
  return lines.map(line => {
    const [nis = '', email = ''] = line.split(line.includes('\t') ? '\t' : ',');
    return { nis: nis.trim(), email: email.trim() };
  });
}

export default function GuardianRegistrationManager({ready, count, busy, mutate}: {
  ready: boolean; count: number; busy: boolean;
  mutate: (body: object, onResult?: (result: any) => void) => Promise<boolean>;
}) {
  const [text, setText] = useState('');
  const [review, setReview] = useState<Review|null>(null);
  const [notice, setNotice] = useState('');
  const [reading, setReading] = useState(false);

  function updateText(value: string) {
    setText(value);
    setReview(null);
    setNotice('');
  }

  async function readExcel(file: File | undefined) {
    if (!file) return;
    setReading(true);
    setReview(null);
    setNotice('');
    try {
      if (file.size > 5_000_000) throw Error('Ukuran Excel maksimal 5 MB.');
      const {default: ExcelJS} = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(await file.arrayBuffer());
      const sheet = workbook.worksheets[0];
      if (!sheet || sheet.getCell('A1').text.trim().toLowerCase() !== 'nis' ||
          sheet.getCell('B1').text.trim().toLowerCase() !== 'email wali') throw Error('Gunakan kolom NIS dan Email Wali pada sheet pertama.');
      if (sheet.rowCount > 5001) throw Error('Maksimal 5.000 baris per impor.');
      const lines: string[] = [];
      sheet.eachRow((row, index) => {
        if (index > 1) lines.push(row.getCell(1).text.trim() + '\t' + row.getCell(2).text.trim());
      });
      updateText(lines.join('\n'));
    } catch (error) {
      setNotice((error as Error).message || 'Excel gagal dibaca.');
    } finally { setReading(false); }
  }

  async function copyLink() {
    const url = new URL(publicPath, location.origin).href;
    try { await navigator.clipboard.writeText(url); setNotice('Tautan disalin. Tempel dan kirim sekali ke grup wali.'); }
    catch { setNotice('Salin alamat dari tombol Buka halaman wali: ' + url); }
  }

  return <details className="account-pending">
    <summary>Pendaftaran Wali lewat Tautan Grup</summary>
    <p>{count} email wali tercatat. Bagikan satu tautan ke grup tanpa menyertakan kode pribadi.</p>
    {!ready&&<p className="warning">Layanan email belum siap. Siapkan email verifikasi sebelum membagikan tautan.</p>}
    <div className="toolbar">
      <button type="button" className="btn primary" onClick={copyLink}>Salin tautan pendaftaran wali</button>
      <a className="btn" target="_blank" rel="noopener noreferrer" href={publicPath}>Buka halaman wali</a>
      <button type="button" className="btn" onClick={()=>downloadWorkbook('Template-wali-santri.xlsx',headers,[]).catch(()=>setNotice('Template gagal diunduh.'))}>Unduh template Excel</button>
    </div>
    <p>Untuk satu wali dengan beberapa anak, isi satu baris per NIS dengan email yang sama. Impor mengganti relasi pendaftaran untuk NIS yang tercantum di file. Akses akun yang sudah dibuat dikelola melalui Edit akun.</p>
    <div className="form-grid">
      <label className="field">Unggah Excel (.xlsx)<input type="file" accept=".xlsx" disabled={busy||reading}
        onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';readExcel(file)}}/></label>
      <label className="field full">Atau tempel dua kolom dari Excel / Google Sheets
        <textarea rows={5} value={text} onChange={event=>updateText(event.target.value)} placeholder="NIS dan Email Wali"/>
      </label>
    </div>
    <div className="toolbar">
      <button type="button" className="btn" disabled={!text.trim()||busy||reading}
        onClick={()=>{setReview(null);mutate({action:'guardian_roster_preview',rows:rowsFromText(text)},setReview)}}>Periksa daftar</button>
      {review&&<button type="button" className="btn primary" disabled={busy||reading}
        onClick={async()=>{if(await mutate({action:'guardian_roster_save',rows:rowsFromText(text),fingerprint:review.fingerprint}))updateText('')}}>Simpan relasi</button>}
    </div>
    {review&&<p role="status">{review.relations} relasi untuk {review.students} santri siap disimpan. {review.removed} relasi lama akan diganti. Total email wali setelah impor: {review.guardians}.</p>}
    {notice&&<p role="status">{notice}</p>}
  </details>;
}
