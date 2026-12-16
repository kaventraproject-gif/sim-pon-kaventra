'use client';
import { classLabel } from './class-label';

import { useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, History, Pencil, ShieldCheck } from 'lucide-react';
import GuardianRegistrationManager from './guardian-registration-manager';
import AccountInvitations from './account-invitations';
import {accountRequest,PasswordField} from './account-auth';
import SearchBox from './search-box';
import {rankSearch} from '../lib/search';
import { platformLinkRoles, primaryRoles } from '../lib/roles';

const label = (role: string) => role === 'Admin' ? 'Admin/PIC' : role;
type RecordOption = { id: string; name: string; room?: string; classId?: string; status?: string; guardian?: string; nip?: string; subject?: string; phone?: string };
type Account = {
  id?: string; userId?: string; deletedAt?: string; platformRequestId?: string; canInviteOwnRole?: boolean; owner?: boolean; name: string; username: string; role: string;
  email?: string; guardianNik?:string;guardianBirth?:string;staffGmail?:string; requestedStudentId?: string; platformEmail?: string; emailConfigured?: boolean; emailVerifiedAt?: string; lastLoginAt?: string; status?: string; registrationPending?: boolean;
  active: boolean; loginIdentity?: string; nik?: string; login?: string; phone?: string; responsibility?: string; relation?: string;
  studentIds?: string[]; teacherId?: string; classIds?: string[]; createdAt?: string;
};
type PlatformRequest = { id: string; email: string; requestedAt: string };
type Props = {
  data: { securityStaff?:import('../lib/security-directory').SecurityStaff[]; accounts: Account[]; unlinkedAccounts?: PlatformRequest[]; guardianRosterCount?: number; archivedAccounts?: Account[]; teachers: RecordOption[]; students: RecordOption[]; classes: RecordOption[]; emailServiceReady?:boolean; accountInvitations?: {id:string;email:string;role:string;expires:number}[]; audit?: any[] };
  initialSecurity?:string;
  onInitialSecurityHandled?:()=>void;
  user: string;
  busy: boolean;
  refresh: () => Promise<void>;
  initialTeacher?: string;
  onInitialTeacherHandled?: () => void;
  mutate: (body: object, onResult?: (result: any) => void) => Promise<boolean>;
};
type Editor = { mode: 'save' | 'reset' | 'status' | 'delete' | 'restore' | 'purge'; account: Account };

export default function AccountManager({ data, busy, mutate, user, refresh, initialTeacher, onInitialTeacherHandled, initialSecurity, onInitialSecurityHandled }: Props) {
  const [role, setRole] = useState('');
  const [status, setStatus] = useState('');
  const [archiveSearch, setArchiveSearch] = useState('');
  const [search, setSearch] = useState('');
  const [pages,setPages]=useState<Record<string,number>>({});
  const [history,setHistory]=useState<Account|null>(null);
  const [emailEditor,setEmailEditor]=useState<Account|null>(null);
  const [message,setMessage]=useState('');
  const [mailBusy,setMailBusy]=useState(false);
  const statusOf=(a:Account)=>a.status||(a.active?'Active':'Suspended');
  const dateOf=(value?:string)=>value?new Date(value).toLocaleString('id-ID'):'—';
  async function mailAction(action:string,id:string|undefined,email?:string,self=false,password?:string){
    setMailBusy(true);setMessage('');
    try{
      const result=await accountRequest({action,id,email,self,password});
      setMessage(result.message);
      setEmailEditor(null);
      await refresh();
    }catch(error){setMessage((error as Error).message);}
    finally{setMailBusy(false);}
  }
  const [editor, setEditor] = useState<Editor | null>(null);
  const [temporary,setTemporary]=useState<{username:string;password:string}|null>(null);
  useEffect(()=>{
    if(!initialTeacher)return;
    const teacher=data.teachers.find(t=>t.id===initialTeacher);
    if(teacher){
      const existing=data.accounts.find(a=>a.role==='Pengajar'&&a.teacherId===teacher.id);
      setEditor({mode:'save',account:existing||{name:teacher.name,username:'',role:'Pengajar',teacherId:teacher.id,active:true}});
    }
    onInitialTeacherHandled?.();
  },[initialTeacher,data.teachers,data.accounts,onInitialTeacherHandled]);
  useEffect(()=>{
    if(!initialSecurity)return;
    const record=data.securityStaff?.find(entry=>entry.id===initialSecurity);
    if(record){
      const existing=data.accounts.find(a=>a.role==='PIC Keamanan'&&a.nik?.toLowerCase()===record.nik.toLowerCase());
      setEditor({mode:'save',account:existing||{name:record.name,username:'',role:'PIC Keamanan',nik:record.nik,active:true}});
    }
    onInitialSecurityHandled?.();
  },[initialSecurity,data.securityStaff,data.accounts,onInitialSecurityHandled]);
  const draft = editor?.account;
  const securityRecord=draft?.role==='PIC Keamanan'?data.securityStaff?.find(entry=>entry.nik.toLowerCase()===draft.nik?.toLowerCase()):undefined;
  const entries = data.accounts.filter(a=>(!role||a.role===role)&&(!status||statusOf(a)===status)).map(a=>{
    const teacher=data.teachers.find(t=>t.id===a.teacherId);
    return {row:a,label:a.name,detail:[a.email||a.platformEmail||a.username, teacher?.nip, a.role].filter(Boolean).join(' · '),
      ids:[a.username,a.email,a.platformEmail,a.id,a.nik,a.guardianNik,teacher?.nip,a.requestedStudentId,...(a.studentIds||[])].filter(Boolean) as string[],
      terms:[...data.students.filter(s=>a.studentIds?.includes(s.id)).map(s=>s.name),teacher?.name,a.role]};
  });
  const archiveEntries=(data.archivedAccounts||[]).map(account=>({row:account,label:account.name,
    detail:label(account.role),ids:[account.username],terms:[account.role]}));
  const archiveRows=rankSearch(archiveEntries,archiveSearch).map(entry=>entry.row);
  const rows=rankSearch(entries,search).map(entry=>entry.row);
  const grouped = new Map<string,Account[]>();
  for (const account of rows) {
    const list=grouped.get(account.role);
    if(list)list.push(account);
    else grouped.set(account.role,[account]);
  }
  const knownOrder=['Admin','Pengajar','PIC Keamanan','Santri'];
  const groupOrder=[...knownOrder,...[...grouped.keys()].filter(key=>key!=='Orang Tua'&&!knownOrder.includes(key)), 'Orang Tua'];
  const pageSize=8;
  const change = (values: Partial<Account>) => setEditor(old => old && ({ ...old, account: { ...old.account, ...values } }));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor) return;
    const values = new FormData(event.currentTarget);
    const { mode, account } = editor;
    const payload = mode === 'save' ? {
      action: account.platformRequestId ? 'link_platform_account' : 'account_save', id: account.id,
      item: { ...account, ...(!account.platformRequestId&&account.role==='Orang Tua'?{
        guardianNik:values.get('guardianNik')||'',guardianBirth:values.get('guardianBirth')||''}:{}),
        ...(!account.platformRequestId&&['Admin','Pengajar','PIC Keamanan'].includes(account.role)?{
         staffGmail:values.get('staffGmail')||'',staffUsername:values.get('staffUsername')||values.get('teacherNickname')||values.get('securityNickname')||''
        }:{}), canInviteOwnRole: values.get('canInviteOwnRole')==='on', ...(['Pengajar','PIC Keamanan'].includes(account.role)?{username:'',...(account.role==='Pengajar'&&!account.platformRequestId?{teacherNickname:values.get('teacherNickname')}: account.role==='PIC Keamanan'?{securityNickname:values.get('securityNickname')}: {})}:{}), ...(!account.emailConfigured&&!['Orang Tua','Santri','Pengajar','PIC Keamanan'].includes(account.role)&&(!account.id||account.username.includes('@')||account.login!=='Password')
        ? {loginEmail:account.username}:{}), password: values.get('password') || '', phone: values.get('phone') || '',
        responsibility: values.get('responsibility') || '', relation: values.get('relation') || '' },
    } : mode === 'purge' ? {action:'account_purge',id:account.id,confirmation:values.get('confirmation')}
      : { action: 'account_' + mode, id: account.id, active: !account.active, password: values.get('password') };
    if (await mutate(payload, result => { if (result.temporary) setTemporary(result.temporary); })) {
      setEditor(null);
      if (mode === 'restore') {
        setRole('');
        setStatus('');
        setSearch(account.username || account.name);
        setPages({});
      }
    }
  }

  function masterSummary(account: Account) {
    if (account.role === 'Pengajar') {
      const teacher = data.teachers.find(t => t.id === account.teacherId);
      return teacher ? [teacher.id, teacher.nip, teacher.subject].filter(Boolean).join(' · ') : 'Belum terhubung';
    }
    const students = data.students.filter(s => account.studentIds?.includes(s.id));
    if (account.role === 'Orang Tua' && account.registrationPending && account.requestedStudentId && !account.studentIds?.length)
      return 'Cek hubungan wali · NIS diajukan: ' + account.requestedStudentId;
    if (account.role === 'Orang Tua') return [account.relation, students.map(s => s.name + ' (' + s.id + ')').join(', ')].filter(Boolean).join(' · ') || 'Belum terhubung';
    if (account.role === 'Santri') {
      const s = students[0];
      return s ? [s.id, classLabel(data.classes.find(c => c.id === s.classId)?.name), s.room, s.status, s.guardian].filter(Boolean).join(' · ') : 'Diarsipkan';
    }
    return account.responsibility || '—';
  }

  return <section className="glass padding account-manager">
    <div className="section-heading">
      <div><h2>Database Pengguna</h2><p>Kelola akses masuk dan relasi setiap akun.</p></div>
      <div className="toolbar"><AccountInvitations teachers={data.teachers} students={data.students} invitations={data.accountInvitations||[]} refresh={refresh}/><button className="btn primary" onClick={() => setEditor({ mode: 'save', account: { name: '', username: '', role: role || 'Admin', active: true } })}>Tambah Akun</button></div>
    </div>
    <GuardianRegistrationManager ready={Boolean(data.emailServiceReady)} count={data.guardianRosterCount||0} busy={busy} mutate={mutate}/>
    <details className="account-pending" open={Boolean(data.unlinkedAccounts?.length)}>
      <summary>Akun belum tertaut · {data.unlinkedAccounts?.length||0}</summary>
      <p>Akun ChatGPT yang membuka Si PESAT dan belum punya peran. Cocokkan identitas dan hubungan pengguna sebelum menautkan.</p>
      {Boolean(data.unlinkedAccounts?.length)&&<div className="table-scroll"><table>
        <thead><tr><th scope="col">Email atau ID</th><th scope="col">Pertama terlihat</th><th scope="col">Tindakan</th></tr></thead>
        <tbody>{data.unlinkedAccounts?.map(entry=><tr key={entry.id}>
          <td><b>{entry.email||entry.id}</b>{entry.email&&<><br/><small>{entry.id}</small></>}</td>
          <td>{dateOf(entry.requestedAt)}</td>
          <td><button className="btn" disabled={busy} onClick={()=>setEditor({mode:'save',account:{name:'',username:'',role:'',active:true,platformRequestId:entry.id}})}>Tautkan akun</button></td>
        </tr>)}</tbody>
      </table></div>}
    </details>
    <details className="account-pending">
      <summary>Akun Terhapus · {archiveEntries.length}</summary>
      <p>Pulihkan akun untuk menggunakannya lagi, atau hapus permanen agar identitas loginnya bisa didaftarkan ulang.</p>
      {archiveEntries.length>0&&<>
        <SearchBox entries={archiveEntries} label="Cari akun terhapus" value={archiveSearch} onChange={setArchiveSearch}/>
        <div className="table-scroll"><table><thead><tr><th scope="col">Pengguna</th><th scope="col">Peran</th>
          <th scope="col">Dihapus</th><th scope="col">Tindakan</th></tr></thead><tbody>
          {archiveRows.map(account=><tr key={account.id}><td><b>{account.name}</b>{account.username&&<><br/><small>{account.username}</small></>}</td>
            <td>{label(account.role)}</td><td>{dateOf(account.deletedAt)}</td>
            <td><div className="row-actions">
              <button type="button" className="btn" disabled={busy} onClick={()=>setEditor({mode:'restore',account})}>Pulihkan</button>
              <button type="button" className="btn danger" disabled={busy} onClick={()=>setEditor({mode:'purge',account})}>Hapus Permanen</button>
            </div></td>
          </tr>)}
          {!archiveRows.length&&<tr><td colSpan={4}>Tidak ada akun yang cocok.</td></tr>}
        </tbody></table></div>
      </>}
    </details>
    <div className="account-categories" aria-label="Kategori akun">
      {primaryRoles.map(r => <button type="button" className="btn" key={r} aria-pressed={role === r} onClick={() => {setRole(role === r ? '' : r);setPages({})}}>
        {label(r)} <b>{data.accounts.filter(a => a.role === r).length}</b>
      </button>)}
    </div>
    <div className="toolbar">
      <SearchBox entries={entries} label="Cari nama, email, NIS, NIP, atau NIK" value={search} onChange={value=>{setSearch(value);setPages({})}}/>
      <select aria-label="Filter role" value={role} onChange={e => {setRole(e.target.value);setPages({})}}><option value="">Semua role</option>{[...new Set([...primaryRoles,...data.accounts.map(a=>a.role)])].map(r => <option key={r} value={r}>{label(r)}</option>)}</select>
      <select aria-label="Filter status" value={status} onChange={e => {setStatus(e.target.value);setPages({})}}>
        <option value="">Semua status</option><option value="Pending">Menunggu</option><option value="Active">Aktif</option><option value="Suspended">Ditangguhkan</option>
      </select>
    </div>
    {!data.emailServiceReady&&<p className="warning">Pengiriman email belum aktif. Undangan dapat disiapkan, tetapi registrasi dan reset email menunggu konfigurasi pengirim.</p>}
    {message&&<p role="status">{message}</p>}
    <div className="account-directory-groups">
    {groupOrder.filter(key=>grouped.has(key)).map((key,index)=>{
      const group=grouped.get(key)!;
      const pageCount=Math.ceil(group.length/pageSize);
      const currentPage=Math.min(pages[key]||0,pageCount-1);
      const pageRows=group.slice(currentPage*pageSize,(currentPage+1)*pageSize);
      return <details key={key+'|'+role+'|'+search+'|'+status}
        className="account-role-group" open={index===0||Boolean(role||status||search.trim())}>
        <summary><strong>{label(key)}</strong><span>{group.length} akun</span><ChevronDown size={17} aria-hidden="true"/></summary>
        <ul className="account-compact-list">{pageRows.map(a=><li key={a.userId||a.id}>
          <div className="account-compact-row">
            <div className="account-compact-name"><strong>{a.name}</strong><small>{a.loginIdentity || a.username || '—'}</small></div>
            <span className={'pill ' + (statusOf(a)==='Active'?'':'amber')}>{statusOf(a)==='Pending'?'Menunggu':statusOf(a)==='Active'?'Aktif':'Ditangguhkan'}</span>
            <div className="account-actions">
          {a.owner ? <span className="account-owner"><ShieldCheck size={14}/>Pemilik sistem</span>
            : <button className="btn account-edit" onClick={()=>setEditor({mode:'save',account:a})}><Pencil size={14}/>Edit akun</button>}
          <details className="account-action-panel">
            <summary className="btn">Tindakan lain<ChevronDown size={14} aria-hidden="true"/></summary>
            <div className="account-action-options">
              <button className="btn" onClick={()=>setHistory(a)}><History size={14}/>Riwayat</button>
              {a.emailConfigured&&!a.emailVerifiedAt&&<button className="btn" disabled={mailBusy} onClick={()=>mailAction('resend_admin',a.id)}>Kirim ulang verifikasi</button>}
              {!a.registrationPending&&a.login==='Password'&&<button className="btn" onClick={()=>{setMessage('');setEmailEditor(a)}}>Atur email verifikasi</button>}
              {!a.owner&&user!==a.userId&&!a.registrationPending&&(a.username||a.role==='Orang Tua')&&
                <button className="btn" onClick={()=>setEditor({mode:'reset',account:a})}>Reset password</button>}
              {!a.owner&&user!==a.userId&&<>
                <button className="btn" onClick={()=>setEditor({mode:'status',account:a})}>
                  {a.active?'Tangguhkan':a.registrationPending?'Setujui dan aktifkan':'Aktifkan'}
                </button>
                <button className="btn danger" onClick={()=>setEditor({mode:'delete',account:a})}>Hapus akun</button>
              </>}
            </div>
          </details>
        </div>
          </div>
          <details className="account-compact-details">
            <summary>Detail akun</summary>
            <dl>
              <div><dt>ID akun</dt><dd>{a.id||a.userId||'—'}</dd></div>
              <div><dt>Email</dt><dd>{a.email?<>{a.email} · {a.emailVerifiedAt?'Terverifikasi':'Belum terverifikasi'}</>:a.platformEmail?a.platformEmail+' · ChatGPT':'—'}</dd></div>
              <div><dt>Kontak</dt><dd>{a.phone||'—'}</dd></div>
              <div><dt>Relasi</dt><dd>{masterSummary(a)}</dd></div>
              <div><dt>Dibuat</dt><dd>{dateOf(a.createdAt)}</dd></div>
              <div><dt>Login terakhir</dt><dd>{dateOf(a.lastLoginAt)}</dd></div>
            </dl>
          </details>
        </li>)}</ul>
        {pageCount>1&&<div className="account-compact-pagination" aria-label={'Halaman akun '+label(key)}>
          <button type="button" className="btn" disabled={currentPage===0} onClick={()=>setPages(p=>({...p,[key]:currentPage-1}))}>Sebelumnya</button>
          <span>Halaman {currentPage+1} dari {pageCount}</span>
          <button type="button" className="btn" disabled={currentPage+1>=pageCount} onClick={()=>setPages(p=>({...p,[key]:currentPage+1}))}>Berikutnya</button>
        </div>}
      </details>;
    })}
    {!rows.length&&<p>Tidak ada akun yang cocok.</p>}
    </div>
    {history&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-label="Riwayat akun">
      <h2>Riwayat {history.name}</h2>
      <p>Login terakhir {dateOf(history.lastLoginAt)}</p>
      <ul>{(data.audit||[]).filter(event=>event.actor===history.userId||event.target===history.userId).slice(0,40)
        .map(event=><li key={event.id}>{dateOf(event.date)} · {event.action}</li>)}</ul>
      <button className="btn" onClick={()=>setHistory(null)}>Tutup</button>
    </section></div>}
    {emailEditor&&<div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-label="Atur email verifikasi">
      <h2>Email {emailEditor.name}</h2>
      <form className="form-grid" onSubmit={e=>{e.preventDefault();const fields=new FormData(e.currentTarget);mailAction('attach_email',emailEditor.id,String(fields.get('email')),Boolean(emailEditor.owner),String(fields.get('password')||''));}}>
       <label className="field full">Email<input type="email" name="email" defaultValue={emailEditor.email} required/></label>
       {emailEditor.owner&&<PasswordField label="Password Si PESAT saat ini"/>}
       {message&&<p role="status" className="full">{message}</p>}
       <button type="button" className="btn" disabled={mailBusy} onClick={()=>{setEmailEditor(null);setMessage('')}}>Batal</button>
       <button className="btn primary" disabled={mailBusy}>Simpan dan kirim verifikasi</button>
      </form>
    </section></div>}
    {temporary && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-label="Password sementara"><h2>Password sementara</h2><p>Berikan langsung kepada pengguna yang sudah diverifikasi. Password ditampilkan sekali, berlaku 72 jam, dan harus diganti saat pertama masuk.</p><p>Identitas login: <b>{temporary.username}</b></p><label className="field">Password sementara<input readOnly value={temporary.password} onFocus={e=>e.currentTarget.select()}/></label><button className="btn primary" onClick={()=>setTemporary(null)}>Tutup</button></section></div>}
    {editor && draft && <div className="modal-backdrop"><section className="modal" role="dialog" aria-modal="true" aria-labelledby="account-title">
      <form className="form-grid" onSubmit={submit}>
        <h2 className="full" id="account-title">{editor.mode === 'save' ? (draft.id ? 'Edit Akun' : 'Tambah Akun') :
          editor.mode === 'reset' ? 'Reset Password' : editor.mode === 'delete' ? 'Hapus Akun' : editor.mode === 'restore' ? 'Pulihkan Akun' : editor.mode === 'purge' ? 'Hapus Akun Permanen' : (draft.active ? 'Nonaktifkan Akun' : 'Aktifkan Akun')}</h2>
        {editor.mode === 'save' ? <>
          <label className="field">Role<select required disabled={Boolean(securityRecord)||['Santri','Orang Tua'].includes(draft.role) && Boolean(draft.id)} value={draft.role} onChange={e => change({role:e.target.value,studentIds:[],teacherId:'',classIds:[],canInviteOwnRole:false})}>
          {!draft.platformRequestId&&!primaryRoles.some(role=>role===draft.role)&&<option value={draft.role} disabled>{draft.role} (nonaktif)</option>}
          {draft.platformRequestId&&<option value="" disabled>Pilih peran</option>}
          {(draft.platformRequestId?platformLinkRoles:primaryRoles).map(r => <option key={r} value={r}>{label(r)}</option>)}</select></label>
          {!['Santri','Pengajar'].includes(draft.role) && <label className="field">Nama lengkap<input autoFocus required maxLength={120} value={draft.name} onChange={e => change({name:e.target.value})}/></label>}
          {!draft.platformRequestId&&['Admin','Pengajar','PIC Keamanan'].includes(draft.role)&&<>
           <label className="field">Gmail terdaftar<input name="staffGmail" type="email" pattern="[^@]+@gmail\.com" maxLength={100}
            required={!draft.id} defaultValue={draft.staffGmail||(draft.email?.endsWith('@gmail.com')?draft.email:'')}/></label>
           {(draft.role==='Admin'||(draft.role==='PIC Keamanan'&&!securityRecord))&&<label className="field">Username<input name="staffUsername"
            autoComplete="off" minLength={3} maxLength={100} required={!draft.id||Boolean(draft.staffGmail)||(draft.role==='PIC Keamanan'&&!draft.username)}
            defaultValue={draft.username.includes('@')||draft.username.startsWith('user-')?'':draft.username}/></label>}
          </>}
          {draft.platformRequestId ? <p className="field">Pengguna akan masuk melalui akun ChatGPT yang ditautkan.</p> : draft.role==='Pengajar' ? <>
           <label className="field">Username (NICK)<input name="teacherNickname" required={!draft.id} autoComplete="off" minLength={3} maxLength={100} pattern="[a-zA-Z0-9_.\-]+" defaultValue={draft.username.includes('@')||draft.username.startsWith('user-')?'':draft.username}/></label>
           <p className="field">{draft.email?'Email '+draft.email:'Email belum diatur'}{draft.id&&<button type="button" className="btn" onClick={()=>{setEditor(null);setMessage('');setEmailEditor(draft)}}>Atur email verifikasi</button>}</p>
           {draft.id&&draft.login==='Password'&&<button type="button" className="btn" onClick={()=>setEditor({mode:'reset',account:draft})}>Reset password</button>}
           </> :
           draft.role==='PIC Keamanan' ? <><label className="field">NIK keamanan<input required={!draft.id||draft.registrationPending} readOnly={Boolean(securityRecord)} maxLength={100} value={draft.nik||''} onChange={e=>change({nik:e.target.value})}/></label>
           {securityRecord&&<label className="field">Username (NICK)<input name="securityNickname" required minLength={3} maxLength={100} defaultValue={securityRecord.nick||(!draft.username.startsWith('user-')&&!draft.username.includes('@')?draft.username:'')}/></label>}
           <p className="field">Petugas dapat masuk dengan NICK atau NIK keamanan yang terdaftar. Untuk akun tanpa password, simpan NICK unik lalu salin password sementara yang muncul.</p>
           {draft.id&&draft.login==='Password'&&<button type="button" className="btn" onClick={()=>setEditor({mode:'reset',account:draft})}>Reset password</button>}</> :
           draft.role==='Orang Tua' ? <>
            <label className="field">NIK orang tua / wali<input name="guardianNik" inputMode="numeric" pattern="[0-9]{16}" maxLength={16}
             required={!draft.id||Boolean(draft.guardianNik)} defaultValue={draft.guardianNik}/></label>
            <label className="field">Tanggal lahir orang tua / wali<input name="guardianBirth" type="date" required={!draft.id||Boolean(draft.guardianNik)}
             defaultValue={draft.guardianBirth}/></label>
            <p className="field full">Password awal memakai tanggal lahir wali dalam format DD/MM/YYYY dan wajib diganti saat pertama masuk.</p>
           </> : draft.role==='Admin'?null:<label className="field">{draft.role==='Santri'||(draft.id&&draft.login==='Password'&&!draft.username.includes('@'))?'Username atau email':'Email login'}<input autoComplete="off" required={!draft.id||draft.login!=='Password'} type={draft.role!=='Santri'&&(!draft.id||draft.login!=='Password'||draft.username.includes('@'))?'email':'text'} minLength={3} maxLength={100} value={draft.username} onChange={e => change({username:e.target.value})}/></label>}
          {draft.role==='Santri' && (!draft.id || draft.login !== 'Password') ? <label className="field">Password awal<input name="password" type="password" autoComplete="new-password" minLength={10} required={!draft.id || Boolean(draft.username)}/></label> : null}
          {['Pengajar','PIC Keamanan'].includes(draft.role)&&<label className="check-field"><input key={draft.role} type="checkbox" name="canInviteOwnRole" defaultChecked={draft.canInviteOwnRole}/> Boleh mengundang pendaftaran untuk peran ini</label>}
          <label className="field">Nomor telepon<input name="phone" type="tel" maxLength={40} defaultValue={draft.phone}/></label>
          {['Admin','PIC Keamanan'].includes(draft.role) && <label className="field">Jabatan atau tanggung jawab<input name="responsibility" maxLength={120} defaultValue={draft.responsibility}/></label>}
          {draft.role === 'Pengajar' && <label className="field">Data induk pengajar<select required value={draft.teacherId || ''} onChange={e => change({teacherId:e.target.value})}><option value="">Pilih pengajar</option>{data.teachers.map(t => <option key={t.id} value={t.id}>{t.name} · {t.id}</option>)}</select></label>}
          {draft.role === 'Santri' && <label className="field">Data induk santri<select required disabled={Boolean(draft.id)} value={draft.studentIds?.[0] || ''} onChange={e => change({studentIds:[e.target.value]})}><option value="">Pilih santri</option>{data.students.map(s => <option key={s.id} value={s.id}>{s.name} · {s.id}</option>)}</select></label>}
          {draft.role === 'Orang Tua' && <>
            <label className="field">Relasi wali<input name="relation" maxLength={60} defaultValue={draft.relation} placeholder="Ayah, ibu, atau wali"/></label>
            <fieldset className="full account-relations"><legend>Santri yang terhubung</legend>{data.students.map(s => <label key={s.id}>
              <input type="checkbox" checked={Boolean(draft.studentIds?.includes(s.id))} onChange={e => change({studentIds:e.target.checked ? [...(draft.studentIds || []),s.id] : draft.studentIds?.filter(id => id !== s.id)})}/>{s.name} · {s.id}
            </label>)}</fieldset>
          </>}
          {['Wali Kelas','Ketua Kamar'].includes(draft.role) && <fieldset className="full account-relations"><legend>Kelas yang terhubung</legend>{data.classes.map(c => <label key={c.id}><input type="checkbox" checked={Boolean(draft.classIds?.includes(c.id))} onChange={e => change({classIds:e.target.checked ? [...(draft.classIds || []), c.id] : draft.classIds?.filter(id => id !== c.id)})}/>{c.name}</label>)}</fieldset>}
        </> : <>
          <p className="full">{draft.name} · {draft.username || draft.userId}</p>
          {editor.mode==='purge'&&<label className="field full">Ketik HAPUS untuk mengonfirmasi
            <input name="confirmation" required pattern="HAPUS" autoComplete="off" autoFocus/>
          </label>}
          {editor.mode==='reset' && draft.role==='Orang Tua' && <p className="full">Pastikan identitas wali sudah diverifikasi. Sistem membuat password sementara yang berlaku 72 jam dan wajib diganti pada login pertama.</p>}
          {editor.mode==='reset'&&draft.role==='PIC Keamanan'&&<p className="full">Petugas wajib mengganti password sementara saat pertama masuk. Berikan hanya kepada petugas yang sudah diverifikasi.</p>}
          {editor.mode==='reset'&&draft.role==='Pengajar'&&<p className="full">Sistem membuat password sementara. Pengajar wajib menggantinya ketika masuk.</p>}
          {editor.mode === 'reset' && !['Orang Tua','Pengajar','PIC Keamanan'].includes(draft.role) && !draft.emailVerifiedAt && !draft.staffGmail && (draft.role==='Santri'||!draft.username.includes('@')) && <label className="field full">Password baru<input autoFocus name="password" type="password" autoComplete="new-password" minLength={10} required/></label>}
          <p className="full muted">{editor.mode === 'delete' ? 'Akun akan diarsipkan dan akses masuknya dicabut. Data induk tetap tersimpan.' : editor.mode === 'purge' ? 'Login lama akan dicabut dan akun ini tidak bisa dipulihkan. Pengguna dapat mendaftar ulang dengan identitas yang sama. Data induk dan riwayat kegiatan tetap tersimpan.' : editor.mode === 'restore' ? 'Akun kembali ke daftar pengguna. Akses masuk tetap nonaktif sampai admin mengaktifkannya.' : editor.mode === 'status' && !draft.active ? 'Pengguna dapat kembali masuk setelah akun aktif.' : 'Sesi pengguna yang sedang terbuka akan dicabut.'}</p>
        </>}
        <div className="modal-actions full"><button type="button" className="btn" disabled={busy} onClick={() => setEditor(null)}>Batal</button><button disabled={busy} className={'btn ' + ((editor.mode === 'delete' || editor.mode === 'purge') ? 'danger' : 'primary')}>{busy ? 'Memproses…' : editor.mode === 'save' ? 'Simpan akun' : editor.mode === 'restore' ? 'Pulihkan akun' : editor.mode === 'purge' ? 'Hapus permanen' : 'Konfirmasi'}</button></div>
      </form>
    </section></div>}
  </section>;
}
