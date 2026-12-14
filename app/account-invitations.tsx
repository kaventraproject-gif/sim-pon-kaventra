'use client';

import { useState, type FormEvent } from 'react';
import { accountRequest } from './account-auth';
import { preapprovedInvitationRoles } from '../lib/roles';

type Option = {id:string;name:string};
type Invitation = {id:string;email:string;role:string;expires:number};
export default function AccountInvitations({teachers,students,invitations,refresh,delegatedRole}:{
 teachers:Option[];students:Option[];invitations:Invitation[];refresh:()=>Promise<void>;delegatedRole?:string;
}){
 const [open,setOpen]=useState(false);
 const [role,setRole]=useState(delegatedRole||'Pengajar');
 const [busy,setBusy]=useState(false);
 const [message,setMessage]=useState('');
 const [code,setCode]=useState('');
 const [share,setShare]=useState<{url:string; message:string; phone:string}|null>(null);
 async function request(body:Record<string,unknown>,phone=''){
  setBusy(true);setMessage('');setCode('');setShare(null);
  try{
   const result=await accountRequest(body);
   setCode(result.code||'');
   if(result.code&&body.role!=='Admin'){
    const url=new URL('/?akun=daftar&undangan=email',location.origin);
    url.hash=new URLSearchParams({kode:result.code,peran:String(body.role)}).toString();
    const expires=new Intl.DateTimeFormat('id-ID',{dateStyle:'long',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(result.expires));
    const message=[
      'Assalamu’alaikum. Anda diundang mendaftar akun Si PESAT sebagai '+body.role+'.',
      'Buka tautan pribadi ini: '+url.href,
      'Gunakan email '+body.email+', buat password, lalu verifikasi email sebelum masuk.',
      'Undangan berlaku sampai '+expires+' WIB dan dapat dipakai satu kali.',
    ].join('\n');
    setShare({url:url.href,message,phone});
   }
   setMessage(result.code?'Undangan berlaku 72 jam. Bagikan kode secara pribadi kepada pemilik email terdaftar.':'Undangan dicabut.');
   await refresh();
  }catch(error){setMessage((error as Error).message);}
  finally{setBusy(false);}
 }
 function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const fields=Object.fromEntries(new FormData(event.currentTarget));
  const entered=String(fields.phone||'').replace(/[^0-9]/g,'');
  const phone=entered.startsWith('0')?'62'+entered.slice(1):entered;
  if(phone&&!/^[1-9][0-9]{7,14}$/.test(phone)){setMessage('Nomor WhatsApp tidak valid.');return;}
  request({action:'invite_registration',role,email:fields.email,teacherId:fields.teacherId,studentId:fields.studentId,preapproved:role!=='Admin'},phone);
 }
 return <>
  <button className="btn" onClick={()=>{setOpen(true);setCode('');setShare(null);setMessage('');}}>Undang registrasi</button>
  {open&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-label="Undang registrasi akun">
   <h2>Undang registrasi akun</h2>
   <form className="form-grid" onSubmit={submit}>
    <label className="field">Email penerima<input name="email" required type="email" maxLength={100}/></label>
    {role!=='Admin'&&<label className="field">Nomor WhatsApp (opsional)<input name="phone" type="tel" autoComplete="off" placeholder="08… atau +62…" maxLength={24}/></label>}
    <label className="field">Peran<select value={role} disabled={Boolean(delegatedRole)} onChange={e=>setRole(e.target.value)}>
     {(delegatedRole?[delegatedRole]:[...preapprovedInvitationRoles,'Admin']).map(option=><option key={option}>{option}</option>)}
    </select></label>
    {role==='Pengajar'&&<label className="field">Data pengajar<select name="teacherId" required defaultValue=""><option value="">Pilih pengajar</option>
     {teachers.map(t=><option key={t.id} value={t.id}>{t.name} · {t.id}</option>)}</select></label>}
    {(role==='Orang Tua'||role==='Santri')&&<label className="field">Data santri<select name="studentId" required defaultValue=""><option value="">Pilih santri</option>
     {students.map(s=><option key={s.id} value={s.id}>{s.name} · {s.id}</option>)}</select></label>}
    <div className="modal-actions full"><button type="button" className="btn" disabled={busy} onClick={()=>{setOpen(false);setCode('');setShare(null)}}>Tutup</button><button className="btn primary" disabled={busy}>Buat kode</button></div>
   </form>
   {message&&<p role="status">{message}</p>}
   {share&&<div className="toolbar">
    {share.phone&&<a className="btn primary" target="_blank" rel="noreferrer" href={'https://wa.me/'+share.phone+'?text='+encodeURIComponent(share.message)}>Bagikan via WhatsApp</a>}
    <button type="button" className="btn" onClick={()=>navigator.clipboard.writeText(share.message).then(()=>setMessage('Pesan undangan disalin.')).catch(()=>setMessage('Salin tautan undangan secara manual.'))}>Salin pesan</button>
    <label className="field">Tautan undangan<input readOnly value={share.url} onFocus={e=>e.currentTarget.select()}/></label>
   </div>}
   {code&&!share&&<label className="field">Kode undangan<input value={code} readOnly onFocus={e=>e.currentTarget.select()}/></label>}
   <h3>Undangan aktif</h3>
   {invitations.length===0&&<p>Belum ada undangan aktif.</p>}
   {invitations.map(invite=><div key={invite.id} className="toolbar">
    <span>{invite.email} · {invite.role} · {new Date(invite.expires).toLocaleDateString('id-ID')}</span>
    <button className="btn" disabled={busy} onClick={()=>request({action:'revoke_registration',id:invite.id})}>Cabut</button>
   </div>)}
  </section></div>}
 </>;
}
