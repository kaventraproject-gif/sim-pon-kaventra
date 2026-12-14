'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';

export function PasswordField({ label='Password', name='password', fresh=false }:{
 label?:string; name?:string; fresh?:boolean;
}){
 const [visible,setVisible]=useState(false);
 return <label className="field">{label}<span className="password-input">
   <input name={name} type={visible?'text':'password'} required minLength={fresh?10:undefined}
     autoComplete={fresh?'new-password':'current-password'}/>
   <button type="button" aria-label={visible?'Sembunyikan '+label:'Tampilkan '+label} onClick={()=>setVisible(!visible)}>
    {visible?<EyeOff size={17}/>:<Eye size={17}/>}
   </button>
 </span></label>;
}

export async function accountRequest(body:Record<string,unknown>){
 const response=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const result:any=await response.json();
 if(!response.ok)throw Error(result.error||'Permintaan belum berhasil.');
 return result;
}

const titles:Record<string,string>={daftar:'Daftar akun Si PESAT',verifikasi:'Verifikasi email',lupa:'Lupa password',reset:'Reset password'};
export default function AccountAuth({view}:{view:string}){
 const [registrationRole,setRegistrationRole]=useState('');
 const [message,setMessage]=useState('');
 const [failure,setFailure]=useState(false);
 const [busy,setBusy]=useState(false);
 const [initialToken,setInitialToken]=useState('');
 const [invited,setInvited]=useState(false);
 useEffect(()=>{
  const fragment=new URLSearchParams(location.hash.slice(1));
  const token=fragment.get('kode');
  const invitation=new URLSearchParams(location.search).get('undangan');
  const invited=invitation==='wa'||invitation==='email';
  setInvited(invited);
  if(invited&&fragment.get('peran'))setRegistrationRole(fragment.get('peran')||'');
  if(token){setInitialToken(token);history.replaceState(null,'',location.pathname+location.search);}
 },[]);
 async function submit(event:FormEvent<HTMLFormElement>,action:string){
  event.preventDefault();
  const body=Object.fromEntries(new FormData(event.currentTarget));
  setBusy(true);setMessage('');
  try{
   const result=await accountRequest({action,...body});
   setFailure(false);setMessage(result.message);
  }catch(error){setFailure(true);setMessage((error as Error).message);}
  finally{setBusy(false);}
 }
 return <div className="loading login-page account-auth">
  <h2>{titles[view]}</h2>
  {view==='daftar'&&<form className="login-form" onSubmit={e=>submit(e,'register')}>
   <label className="field">Nama lengkap<input name="name" required maxLength={120} autoComplete="name"/></label>
   <label className="field">Email<input name="email" type="email" required maxLength={100} autoComplete="email"/></label>
   {!invited&&<label className="field">Username<input name="username" required minLength={3} maxLength={100} autoComplete="username"/></label>}
   <PasswordField fresh/>
   <label className="field">Peran<select name="role" required value={registrationRole} onChange={e=>setRegistrationRole(e.target.value)}>
    <option value="" disabled>Pilih peran akun</option><option>Pengajar</option><option value="Orang Tua">Orang Tua / Wali</option><option value="PIC Keamanan">Keamanan</option>{invited?<option>Santri</option>:<option>Admin</option>}
   </select></label>
   {invited ? <label className="field">Kode undangan<input key={initialToken} name="code" required maxLength={64} defaultValue={initialToken} autoComplete="off"/></label> : registrationRole==='Admin' ? (
    <label className="field">Kode undangan Admin<input name="code" required maxLength={64} autoComplete="off"/></label>
   ) : registrationRole&&(
    <details><summary>Punya kode undangan?</summary>
     <label className="field">Kode undangan (opsional)<input name="code" maxLength={64} autoComplete="off"/></label>
    </details>
   )}
   <button className="btn primary" disabled={busy}>Daftar dan kirim verifikasi</button>
  </form>}
  {view==='verifikasi'&&<>
   <form className="login-form" onSubmit={e=>submit(e,'verify_email')}>
    <label className="field">Kode dari email<input key={initialToken} name="token" required maxLength={64} defaultValue={initialToken} autoComplete="one-time-code"/></label>
    <button className="btn primary" disabled={busy}>Verifikasi email</button>
   </form>
   <form className="login-form" onSubmit={e=>submit(e,'resend_verification')}>
    <label className="field">Email akun<input name="email" type="email" required autoComplete="email"/></label>
    <button className="btn" disabled={busy}>Kirim ulang verifikasi</button>
   </form>
  </>}
  {['lupa','reset'].includes(view)&&<p className="login-form">Silakan hubungi pihak pondok untuk bantuan pemulihan akun.</p>}
  {message&&<p role={failure?'alert':'status'}>{message}</p>}
  {view==='daftar'&&<a className="btn" href="/?akun=verifikasi">Sudah punya kode? Verifikasi email</a>}
  <a className="btn" href="/">Kembali ke login</a>
 </div>;
}


export function GuardianRegistration() {
 const [email,setEmail]=useState('');
 const [step,setStep]=useState(false);
 const [token,setToken]=useState('');
 const [message,setMessage]=useState('');
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const [finished,setFinished]=useState(false);
 useEffect(()=>{
  const invite=new URLSearchParams(location.hash.slice(1)).get('kode');
  if(invite){
   setToken(invite);
   setStep(true);
   history.replaceState(null,'',location.pathname+location.search);
  }
 },[]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  const fields=Object.fromEntries(new FormData(event.currentTarget));
  setBusy(true);setError(false);setMessage('');
  try{
   const result=await accountRequest({action:step?'finish_guardian_registration':'request_guardian_registration',...fields});
   setMessage(result.message);
   if(step)setFinished(true);
   else {setToken('');setStep(true);}
  }catch(e){setMessage((e as Error).message);setError(true);}
  finally{setBusy(false);}
 }
 return <div className="loading login-page account-auth">
  <h2>Pendaftaran Wali Santri</h2>
  {!finished&&<form className="login-form" onSubmit={submit}>
   {!step&&<p>Masukkan NIS anak dan email yang tercatat di pondok.</p>}
   <label className="field">Email wali<input name="email" type="email" autoComplete="email" required maxLength={100}
    value={email} onChange={event=>setEmail(event.target.value)}/></label>
   {step?<>
    <label className="field">Kode dari email<input name="token" autoComplete="one-time-code" required maxLength={64}
     value={token} onChange={event=>setToken(event.target.value)}/></label>
    <label className="field">Nama lengkap wali<input name="name" required maxLength={120} autoComplete="name"/></label>
    <PasswordField fresh/>
   </>:<label className="field">NIS anak<input name="nis" required maxLength={100}/></label>}
   <button className="btn primary" disabled={busy}>{step?'Aktifkan akun':'Kirim kode ke email'}</button>
   {step&&<button type="button" className="btn" disabled={busy} onClick={()=>{setStep(false);setMessage('')}}>Minta kode baru</button>}
  </form>}
  {message&&<p role={error?'alert':'status'}>{message}</p>}
  <a className="btn" href="/?portal=wali">Masuk sebagai wali</a>
 </div>;
}
