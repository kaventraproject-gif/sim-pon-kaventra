'use client';
import {useState} from 'react';
import type {SecurityStaff} from '../lib/security-directory';

const fields=[['name','Nama lengkap',120],['nik','NIK / Nomor induk keamanan',100],['nick','NICK (username)',100],['email','Email kontak',100],['phone','Nomor telepon',40],['address','Alamat',300],['responsibility','Jabatan atau tanggung jawab',120]] as const;

export default function SecurityDirectory({rows,accounts,busy,save,openAccount}:{
 rows:SecurityStaff[];accounts:{role:string;nik?:string;username:string;active:boolean}[];
 busy:boolean;save:(body:object)=>Promise<boolean>;openAccount:(id:string)=>void;
}) {
 const [draft,setDraft]=useState<Partial<SecurityStaff>|null>(null);
 const [query,setQuery]=useState('');
 const linked=(nik:string)=>accounts.find(account=>account.role==='PIC Keamanan'&&account.nik?.toLowerCase()===nik.toLowerCase());
 const previous=rows.find(row=>row.id===draft?.id);
 const visible=rows.filter(row=>[row.name,row.nik,row.nick,row.responsibility].some(value=>value.toLowerCase().includes(query.trim().toLowerCase())));
 return <section className="glass padding stack">
  <div className="section-heading"><div><h2>Data petugas keamanan</h2><p>Identitas dan akun petugas berdasarkan NIK dan NICK.</p></div>
   <button className="btn primary" type="button" disabled={busy} onClick={()=>setDraft({id:crypto.randomUUID()})}>Tambah petugas</button></div>
  {draft&&<form className="form-grid" onSubmit={async e=>{
   e.preventDefault();
   if(await save({action:'security_save',item:draft}))setDraft(null);
  }}>
   {fields.map(([key,label,maxLength])=><label className="field" key={key}>{label}
    <input type={key==='email'?'email':key==='phone'?'tel':'text'} maxLength={maxLength}
     required={['name','nik','nick'].includes(key)} readOnly={Boolean(previous&&linked(previous.nik)&&['nik','nick'].includes(key))}
     value={draft[key]||''} onChange={e=>setDraft({...draft,[key]:e.target.value})}/>
   </label>)}
   <div className="toolbar full"><button className="btn primary" disabled={busy}>Simpan petugas</button>
    <button className="btn" type="button" onClick={()=>setDraft(null)}>Batal</button></div>
  </form>}
  <label className="field">Cari petugas<input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Nama, NIK, NICK, atau jabatan"/></label>
  <div className="table-scroll"><table>
   <thead><tr><th>Nama / NIK</th><th>NICK</th><th>Kontak dan alamat</th><th>Tanggung jawab</th><th>Akun</th><th>Tindakan</th></tr></thead>
   <tbody>{visible.map(row=>{
    const account=linked(row.nik);
    return <tr key={row.id}><td>{row.name}<br/><small>{row.nik}</small></td><td>{row.nick}</td>
     <td>{[row.phone,row.email,row.address].filter(Boolean).join(' · ')||'—'}</td><td>{row.responsibility||'—'}</td>
     <td>{account?<>{account.active?'Aktif':'Nonaktif'}<br/><small>{account.username.startsWith('user-')?account.nik:account.username}</small></>:'Belum ada akun'}</td>
     <td><div className="toolbar"><button className="btn" type="button" onClick={()=>setDraft(row)}>Edit petugas</button>
      <button className="btn" type="button" onClick={()=>openAccount(row.id)}>Kelola akun</button></div></td></tr>;
   })}{!visible.length&&<tr><td colSpan={6}>Belum ada petugas yang sesuai.</td></tr>}</tbody>
  </table></div>
 </section>;
}
