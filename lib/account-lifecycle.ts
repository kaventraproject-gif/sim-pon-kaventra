import { digest, equal, normalizeUsername, setCredential, verifyPassword } from './access';
import type { AccountMail, MailPurpose } from './account-mail';
import { loginEmail } from './accounts';
import { accountCanSignIn, delegatedInvitationRole, getAccount, preapprovedInvitationRoles } from './roles';

export const registrationRoles = ['Pengajar','Orang Tua','PIC Keamanan','Admin'] as const;
const managedActions = ['invite_registration','revoke_registration','resend_admin','attach_email'];
export const lifecycleActions = [...managedActions,'register','verify_email','resend_verification','forgot_password','reset_password','request_guardian_registration','finish_guardian_registration'];
const hour = 3600000;
const createToken = () => crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
const tokenFormat = /^[a-f0-9]{64}$/;

type Grant = { id:string; digest:string; email:string; role:string; studentIds:string[]; teacherId:string; expires:number; instant?:boolean; preapproved?:boolean; delegatedBy?:string };
type Challenge = { uid:string; email:string; purpose:MailPurpose; digest:string; expires:number; version:number };
type GuardianChallenge = { email:string; nis:string; digest:string; expires:number };
type Outcome = { status?:number; result:Record<string,unknown>; mail?:AccountMail; changed?:boolean };
const failure = (error:string,status=400,changed=false):Outcome => ({status,result:{error},changed});
const success = (result:Record<string,unknown>={},mail?:AccountMail):Outcome => ({changed:true,result:{ok:true,...result},mail});

export function auditAccount(state:any, actor:string, action:string, target=actor) {
  state.audit = [{id:crypto.randomUUID(),actor,target,action,date:new Date().toISOString()},...(state.audit||[])].slice(0,2000);
}

function registry(state:any) {
  return state.authLifecycle ??= {grants:[],challenges:[],limits:{}};
}

export function pendingInvitations(state:any, issuer?:string) {
  return (state.authLifecycle?.grants || []).filter((grant:Grant)=>grant.expires>Date.now()&&(!issuer||grant.delegatedBy===issuer))
    .map(({id,email,role,expires}:Grant)=>({id,email,role,expires}));
}

function emailOwner(state:any,email:string,excluding?:string) {
  return state.accounts.some((a:any)=>!a.deletedAt&&a.userId!==excluding&&a.email===email) ||
    state.credentials.some((c:any)=>c.uid!==excluding&&(c.username===email||c.email===email));
}

function charge(lifecycle:any, key:string, limit:number, ttl:number, now:number) {
  const previous=lifecycle.limits[key];
  if(previous&&previous.until>now){
    if(previous.count>=limit)return false;
    previous.count++;
  }else{
    lifecycle.limits[key]={count:1,until:now+ttl};
  }
  return true;
}

async function issue(state:any, uid:string, email:string, purpose:MailPurpose, now:number):Promise<AccountMail> {
  const lifecycle=registry(state);
  const token=createToken();
  const version=state.credentials.find((c:any)=>c.uid===uid)?.version ?? -1;
  lifecycle.challenges=lifecycle.challenges.filter((c:Challenge)=>!(c.uid===uid&&c.purpose===purpose));
  lifecycle.challenges.push({uid,email,purpose,version,digest:await digest(token),expires:now+(purpose==='verify'?24*hour:hour/2)});
  return {email,purpose,token};
}

export async function updateLifecycle(state:any, body:any, actor:string|null, ip:string, mailEnabled:boolean):Promise<Outcome> {
  const action=body.action;
  const admin=actor&&getAccount(state,actor)?.role==='Admin'&&accountCanSignIn(state,actor);
  const delegation=actor&&accountCanSignIn(state,actor)?delegatedInvitationRole(getAccount(state,actor)):'';
  if(managedActions.includes(action)&&!admin&&!(delegation&&['invite_registration','revoke_registration'].includes(action)))
    return failure('Anda tidak memiliki izin untuk tindakan ini.',403);
  if(!mailEnabled&&['request_guardian_registration','register','resend_verification','resend_admin','attach_email','forgot_password'].includes(action))
    return failure('Layanan email Si PESAT belum dikonfigurasi. Hubungi admin.',503);

  const now=Date.now();
  const workflow=registry(state);
  workflow.grants=workflow.grants.filter((grant:Grant)=>grant.expires>now);
  workflow.challenges=workflow.challenges.filter((c:Challenge)=>c.expires>now-24*hour);
  workflow.limits=Object.fromEntries(Object.entries(workflow.limits).filter(([,entry]:any)=>entry.until>now));
  if(Object.keys(workflow.limits).length>=10000)return failure('Coba kembali beberapa saat lagi.',429);
  const net=await digest('mail-ip:'+ip);
  if(!admin&&!charge(workflow,net,45,hour,now))return failure('Terlalu banyak percobaan. Coba lagi nanti.',429);

  if(action==='request_guardian_registration'||action==='finish_guardian_registration'){
    const email=loginEmail(body.email);
    const challenges:GuardianChallenge[]=(workflow.guardianChallenges||[]).filter((entry:GuardianChallenge)=>entry.expires>now);
    workflow.guardianChallenges=challenges;
    if(action==='request_guardian_registration'){
      const nis=typeof body.nis==='string'?body.nis.trim():'';
      if(!nis||nis.length>100)return failure('Masukkan NIS santri yang valid.');
      const response={message:'Jika pendaftaran dapat dilanjutkan, periksa kode atau tautan di email yang Anda masukkan.'};
      if(emailOwner(state,email))return success(response);
      if(challenges.length>=2000&&!challenges.some(entry=>entry.email===email))
        return failure('Banyak pendaftaran sedang diproses. Coba lagi nanti.',429);
      const emailKey=await digest('guardian:'+email);
      if(!charge(workflow,emailKey,1,60000,now)||!charge(workflow,emailKey+':hour',5,hour,now))
        return failure('Tunggu sebelum meminta kode baru.',429,true);
      const token=createToken();
      workflow.guardianChallenges=challenges.filter(entry=>entry.email!==email);
      workflow.guardianChallenges.push({email,nis,digest:await digest(token),expires:now+hour/2});
      return success(response,{email,purpose:'guardian',token});
    }
    const token=typeof body.token==='string'?body.token.trim():'';
    if(!tokenFormat.test(token))return failure('Kode salah, sudah dipakai, atau kedaluwarsa.',400,true);
    const hash=await digest(token);
    const challenge=challenges.find(entry=>entry.email===email&&equal(entry.digest,hash));
    if(!challenge)return failure('Kode salah, sudah dipakai, atau kedaluwarsa.',400,true);
    if(emailOwner(state,email))return failure('Email ini sudah punya akun. Gunakan halaman masuk.',409,true);
    const name=typeof body.name==='string'?body.name.trim():'';
    if(!name||name.length>120||typeof body.password!=='string')return failure('Isi nama lengkap dan password.');
    const roster=state.guardianRoster?.[email] || [];
    const existingIds=new Set(state.students.map((row:any)=>row.id));
    const childIds:string[]=roster.includes(challenge.nis)?roster.filter((id:string)=>existingIds.has(id)):[];
    const active=childIds.length>0;
    const uid='account:'+crypto.randomUUID(), stamp=new Date(now).toISOString();
    const credential=await setCredential(state,uid,email,body.password);
    credential.email=email;
    state.accounts.push({
      id:crypto.randomUUID(),userId:uid,role:'Orang Tua',name,email,emailVerifiedAt:stamp,
      studentIds:childIds,classIds:[],active,registrationPending:!active,createdAt:stamp,
      ...(!active?{requestedStudentId:challenge.nis}:{}),
    });
    workflow.guardianChallenges=challenges.filter(entry=>entry!==challenge);
    auditAccount(state,uid,active?'Aktivasi mandiri wali santri':'Pengajuan akun wali untuk ditinjau');
    return success({activated:active,message:active?'Akun wali aktif. Masuk dengan email dan password Anda.':
      'Email sudah diverifikasi. Admin pondok perlu memeriksa hubungan Anda dengan santri sebelum akun dapat digunakan.'});
  }

  if(action==='revoke_registration'){
    const before=workflow.grants.length;
    workflow.grants=workflow.grants.filter((grant:Grant)=>grant.id!==body.id||(!admin&&grant.delegatedBy!==actor));
    if(before===workflow.grants.length)return failure('Undangan tidak ditemukan.',404);
    auditAccount(state,actor!,'Cabut undangan registrasi');
    return success();
  }

  if(action==='invite_registration'){
    const email=loginEmail(body.email);
    const role=body.role;
    const preapproved=body.preapproved===true||body.instant===true;
    if(!(preapproved?preapprovedInvitationRoles:registrationRoles).includes(role))return failure('Pilih peran yang valid.');
    if(!admin&&(!preapproved||role!==delegation))return failure('Anda hanya bisa mengundang pengguna dengan peran sendiri.',403);
    if(!admin&&workflow.grants.some((grant:Grant)=>grant.email===email&&grant.delegatedBy!==actor))
      return failure('Sudah ada undangan untuk email tersebut.',409);
    if(emailOwner(state,email))return failure('Email sudah digunakan.',409);
    const teacherId=role==='Pengajar'?body.teacherId:'';
    const studentIds=role==='Orang Tua'||role==='Santri'?[body.studentId]:[];
    if(role==='Pengajar'){
      if(!state.teachers.some((t:any)=>t.id===teacherId))return failure('Pilih data pengajar.');
      if(state.accounts.some((a:any)=>!a.deletedAt&&a.role==='Pengajar'&&a.teacherId===teacherId))
        return failure('Pengajar ini sudah memiliki akun.');
    }
    if(studentIds.length&&!state.students.some((s:any)=>s.id===body.studentId))return failure('Pilih data santri.');
    if(role==='Santri'&&state.accounts.some((a:any)=>!a.deletedAt&&a.role==='Santri'&&a.studentIds?.includes(body.studentId)))
      return failure('Santri ini sudah memiliki akun.',409);
    if(workflow.grants.length>=500&&!workflow.grants.some((g:Grant)=>g.email===email))return failure('Terlalu banyak undangan aktif.',429);
    const code=createToken();
    const grant={id:crypto.randomUUID(),email,role,teacherId,studentIds,digest:await digest(code),expires:now+72*hour,...(preapproved?{preapproved:true}:{}),...(!admin&&actor?{delegatedBy:actor}:{})};
    workflow.grants=workflow.grants.filter((g:Grant)=>g.email!==email);
    workflow.grants.push(grant);
    auditAccount(state,actor!,'Buat undangan registrasi '+role);
    return success({code,expires:grant.expires});
  }

  if(action==='register'){
    const email=loginEmail(body.email);
    const role=body.role;
    if(![...registrationRoles,'Santri'].includes(role))return failure('Pilih peran yang valid.',400,true);
    const name=typeof body.name==='string'?body.name.trim():'';
    if(!name||name.length>120)return failure('Nama lengkap wajib diisi.');
    if(typeof body.password!=='string'||!body.password)return failure('Password wajib diisi.');
    if(body.code!==undefined&&typeof body.code!=='string')return failure('Format kode undangan tidak valid.',400,true);
    const code=body.code?.trim()||'';
    let grant:Grant|undefined;
    if(code){
      if(!tokenFormat.test(code))return failure('Kode undangan tidak valid atau kedaluwarsa.',400,true);
      const invitationHash=await digest(code);
      grant=workflow.grants.find((g:Grant)=>g.email===email&&g.role===role&&equal(g.digest,invitationHash));
      if(!grant||(grant.delegatedBy&&(!accountCanSignIn(state,grant.delegatedBy)||
        delegatedInvitationRole(getAccount(state,grant.delegatedBy))!==role)))
        return failure('Kode undangan tidak valid atau kedaluwarsa untuk email dan peran ini.',400,true);
    }else{
      if(workflow.grants.some((g:Grant)=>g.email===email&&(g.preapproved||g.instant)))
        return failure('Gunakan tautan undangan yang sudah diberikan.',403,true);
      if(role==='Admin'||workflow.grants.some((g:Grant)=>g.email===email&&g.role==='Admin'))
        return failure('Pendaftaran admin memerlukan kode undangan.',403,true);
      if(!charge(workflow,'registration:'+net,8,hour,now))
        return failure('Batas pendaftaran tercapai. Coba lagi nanti.',429,true);
    }
    const preapproved=Boolean(grant&&(grant.preapproved||grant.instant)&&preapprovedInvitationRoles.includes(role));
    if((body.instant===true||role==='Santri')&&!preapproved)return failure('Gunakan tautan dan kode undangan yang masih berlaku.',400,true);
    const emailOnly=preapproved&&body.username===undefined;
    if(!emailOnly&&(typeof body.username!=='string'||body.username.includes('@')||body.username.toLowerCase().startsWith('wali+')))
      return failure('Username wajib diisi dan harus berbeda dari email.');
    const username=emailOnly?email:normalizeUsername(body.username);
    if(emailOwner(state,email))return failure('Email sudah digunakan.',409,true);
    if(state.credentials.some((c:any)=>c.username===username||c.email===username))return failure('Username sudah digunakan.',409,true);
    if(grant?.teacherId&&(!state.teachers.some((t:any)=>t.id===grant.teacherId)||
       state.accounts.some((a:any)=>!a.deletedAt&&a.role==='Pengajar'&&a.teacherId===grant.teacherId)))
      return failure('Relasi pengajar sudah digunakan atau berubah.',409,true);
    if(grant?.studentIds.some((id:string)=>!state.students.some((s:any)=>s.id===id)))return failure('Data santri sudah berubah.',409,true);
    if(role==='Santri'&&state.accounts.some((a:any)=>!a.deletedAt&&a.role==='Santri'&&a.studentIds?.includes(grant?.studentIds[0])))
      return failure('Santri ini sudah memiliki akun.',409,true);
    const uid='account:'+crypto.randomUUID();
    await setCredential(state,uid,username,body.password);
    state.accounts.push({id:crypto.randomUUID(),userId:uid,name,email,role,teacherId:grant?.teacherId||'',
      studentIds:grant?.studentIds||[],classIds:[],active:false,registrationPending:true,createdAt:new Date(now).toISOString(),
      ...(preapproved&&grant?{emailActivation:{role,email,delegatedBy:grant.delegatedBy}}:{})});
    if(grant)workflow.grants=workflow.grants.filter((g:Grant)=>g.id!==grant.id);
    charge(workflow,'verify:'+uid,1,60000,now);
    auditAccount(state,uid,'Registrasi akun');
    return success({message:'Registrasi berhasil. Periksa email untuk verifikasi.'},await issue(state,uid,email,'verify',now));
  }

  if(action==='attach_email'){
    const ownAdmin=body.self===true&&actor===state.owner;
    let account=state.accounts.find((a:any)=>!a.deletedAt&&(ownAdmin?a.userId===actor:a.id===body.id));
    if(!ownAdmin&&(!account||account.userId===state.owner))return failure('Akun tidak tersedia untuk perubahan email.',404);
    const uid=ownAdmin?actor!:account.userId;
    const passwordRecord=state.credentials.find((c:any)=>c.uid===uid);
    if(ownAdmin){
      if(!charge(workflow,'owner-email:'+uid,5,15*60000,now))return failure('Terlalu banyak percobaan. Coba lagi nanti.',429);
      if(typeof body.password!=='string'||body.password.length>200||!await verifyPassword(body.password,passwordRecord))
        return failure('Password Si PESAT tidak sesuai.',403,true);
      if(!account){
        account={id:crypto.randomUUID(),userId:uid,role:'Admin',name:getAccount(state,uid).name,active:true,studentIds:[],classIds:[]};
        state.accounts.push(account);
      }
    }
    const email=loginEmail(body.email);
    if(emailOwner(state,email,account.userId))return failure('Email sudah digunakan.',409);
    const credential=state.credentials.find((c:any)=>c.uid===account.userId);
    if(!credential?.hash)return failure('Buat password akun terlebih dahulu.');
    if(account.registrationPending)return failure('Gunakan kirim ulang aktivasi untuk akun pending.');
    if(!charge(workflow,'verify:'+account.userId,1,60000,now))return failure('Tunggu satu menit sebelum kirim ulang.',429);
    if(account.emailVerifiedAt&&credential.email===email)return failure('Email tersebut sudah terverifikasi.');
    account.email=email;
    if(credential.email!==email){delete account.emailVerifiedAt;delete credential.email;}
    auditAccount(state,actor!,'Kirim verifikasi email akun',account.userId);
    return success({message:'Email verifikasi dikirim.'},await issue(state,account.userId,email,'verify',now));
  }

  if(action==='resend_verification'||action==='resend_admin'||action==='forgot_password'){
    const reset=action==='forgot_password';
    const purpose=reset?'reset':'verify';
    const email=action==='resend_admin'?undefined:loginEmail(body.email);
    const generic=reset?'Jika email terverifikasi dan akun dapat diakses, tautan reset akan dikirim.'
      :'Jika akun membutuhkan verifikasi, tautan terbaru akan dikirim.';
    const account=state.accounts.find((a:any)=>!a.deletedAt&&
      (action==='resend_admin'?a.id===body.id:a.email===email));
    const credential=account&&state.credentials.find((c:any)=>c.uid===account.userId);
    if(!account||!credential?.hash||!account.email||
      (reset?(!account.emailVerifiedAt||credential.email!==account.email||!accountCanSignIn(state,account.userId)):Boolean(account.emailVerifiedAt))){
      return action==='resend_admin'?failure('Akun ini tidak memiliki email yang menunggu verifikasi.',400):success({message:generic});
    }
    if(!charge(workflow,purpose+':'+account.userId,1,60000,now)||
       !charge(workflow,purpose+'-hour:'+account.userId,5,hour,now))
      return action==='resend_admin'?failure('Batas kirim ulang tercapai. Coba lagi nanti.',429):success({message:generic});
    if(action==='resend_admin')auditAccount(state,actor!,'Kirim ulang email verifikasi',account.userId);
    return success({message:action==='resend_admin'?'Email verifikasi dikirim.':generic},await issue(state,account.userId,account.email,purpose,now));
  }

  if(action==='verify_email'||action==='reset_password'){
    const purpose=action==='verify_email'?'verify':'reset';
    if(typeof body.token!=='string'||!tokenFormat.test(body.token.trim()))return failure('Kode salah atau sudah digunakan.',400,true);
    const codeHash=await digest(body.token.trim());
    const challenge:Challenge|undefined=workflow.challenges.find((c:Challenge)=>c.purpose===purpose&&equal(c.digest,codeHash));
    if(!challenge)return failure('Kode salah atau sudah digunakan.',400,true);
    if(challenge.expires<=now)return failure('Kode kedaluwarsa. Minta email baru.',410,true);
    const account=state.accounts.find((a:any)=>a.userId===challenge.uid&&!a.deletedAt);
    const credential=state.credentials.find((c:any)=>c.uid===challenge.uid);
    if(!account||!credential||account.email!==challenge.email||credential.version!==challenge.version)
      return failure('Kode sudah tidak berlaku. Minta email baru.',400,true);
    if(purpose==='verify'){
      account.emailVerifiedAt=new Date(now).toISOString();
      credential.email=challenge.email;
      const activation=account.emailActivation;
      delete account.emailActivation;
      if(account.registrationPending&&activation?.role===account.role&&activation.email===challenge.email&&
        (!activation.delegatedBy||(accountCanSignIn(state,activation.delegatedBy)&&
          delegatedInvitationRole(getAccount(state,activation.delegatedBy))===account.role))){
        account.active=true;
        account.registrationPending=false;
        if(!accountCanSignIn(state,account.userId)){
          account.active=false;
          account.registrationPending=true;
        }
      }
      auditAccount(state,account.userId,'Verifikasi email berhasil');
    }else{
      if(!accountCanSignIn(state,challenge.uid)||credential.email!==challenge.email)return failure('Akun tidak dapat diakses.',403,true);
      if(typeof body.password!=='string'||!body.password)return failure('Password baru wajib diisi.');
      await setCredential(state,account.userId,credential.username,body.password);
      auditAccount(state,account.userId,'Reset password melalui email');
    }
    workflow.challenges=workflow.challenges.filter((c:Challenge)=>c!==challenge);
    return success({message:purpose==='reset'?'Password berhasil diubah. Silakan masuk kembali.'
      :account.registrationPending?'Email terverifikasi. Akun menunggu persetujuan admin.':'Email terverifikasi. Anda dapat masuk dengan email.'});
  }
  return failure('Tindakan tidak dikenal.');
}
