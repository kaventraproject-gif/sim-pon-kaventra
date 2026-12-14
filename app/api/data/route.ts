import { teacherProfileError } from '../../../lib/teacher-profile';
import {planImportedStudentClasses,planStudentImport,temporaryStudentId} from '../../../lib/student-import';
import {planScheduleImport} from '../../../lib/schedule-import';
import { securityRecord } from '../../../lib/security-directory';
import { roomNameKey, changeStudentRoom } from '../../../lib/room-management';
import { guardianLoginDisplay, saveGuardianLogin, syncGuardianBiodata } from '../../../lib/student-guardian-login';
import { env } from 'cloudflare:workers';
import { identity, sessionToken, setCredential, digest, revokeSessions } from '../../../lib/access';
import { accountDirectory, archivedAccounts, loginEmail, platformRequests, updateAccount } from '../../../lib/accounts';
import { assignedClasses, classGuardianId, dashboardPath, delegatedInvitationRole, getAccount, guardianClasses } from '../../../lib/roles';
import { overduePermissions, scopedData } from '../../../lib/data-scope';
import { canManageAttendance, effectiveTeacher, leaveStatuses, pointBalance, positionStatuses, recordMovement, reviseMovement, validMovementTimeline, teacherRequest, validDate, violationCategories } from '../../../lib/operations';
import { conductGrades, hasArabic, termKey } from '../../../lib/report-data';
import { readReportSignatureForm } from '../../../lib/report-signatures';
import { canSendAccountMail } from '../../../lib/account-mail';
import { pendingInvitations } from '../../../lib/account-lifecycle';
import { guardianRosterUpdate } from '../../../lib/guardian-roster';
import { applyClassRollover, archiveClassTerm, changeClassMember, planClassRollover } from '../../../lib/class-directory';
import { isClassMember, initializeRollNumbers, nextRollNumber, duplicateRollNumber } from '../../../lib/classroom';
import { canAttendClass, isInactiveStudent, updateStudentProfile } from '../../../lib/student-profile';
import { initial } from '../../../lib/seed';
export const dynamic = 'force-dynamic';
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(req:Request){ return handle(req); }
export async function POST(req:Request){ return handle(req); }
async function handle(req:Request){
 try {
 const db=env.DB;if(!db)return reply({error:'Database belum terhubung'},503);
 const url=new URL(req.url); let uid=req.headers.get('oai-authenticated-user-id');
 if(url.searchParams.has('token'))return reply({error:'Tautan absensi sudah dihentikan. Silakan masuk dengan akun Anda.'},410);
 let row=await db.prepare('SELECT revision,payload FROM pondok_state WHERE id=1').first<{revision:number,payload:string}>();
 if(!row&&(!uid||req.headers.get('x-simpon-public')==='1'))return reply({error:'Silakan login terlebih dahulu.'},401);
 if(!row){await db.prepare('INSERT OR IGNORE INTO pondok_state(id,revision,payload) VALUES(1,0,?)').bind(JSON.stringify(initial(uid!))).run();row=await db.prepare('SELECT revision,payload FROM pondok_state WHERE id=1').first<{revision:number,payload:string}>();}
 const s=JSON.parse(row!.payload); uid=await identity(req,s); if(!uid)return reply({error:'Silakan login terlebih dahulu.'},401); s.fans??=[];s.profiles??={};s.trash??=[];s.credentials??=[];s.sessions??=[]; const account=getAccount(s,uid), role=account?.role||'Belum terhubung', admin=role==='Admin';
 if(account?.active===false)return reply({error:'Akun dinonaktifkan'},403);
 const security=role==='PIC Keamanan', classScope=assignedClasses(s,account);
 if(req.headers.get('x-simpon-public')==='1'&&admin)return reply({error:'Admin hanya melalui alamat admin terlindungi'},403);
 if(req.method==='GET'){
  if(!account&&!sessionToken(req)&&req.headers.get('oai-authenticated-user-id')===uid&&
      req.headers.get('x-simpon-public')!=='1'&&uid.length<=160){
    const requests=platformRequests(s);
    if(requests.length<200&&!requests.some((entry:any)=>entry.id===uid)){
      let email='';
      try { email=loginEmail(req.headers.get('oai-authenticated-user-email')); } catch {}
      s.platformRequests=[{id:uid,email,requestedAt:new Date().toISOString()},...requests];
      await db.prepare('UPDATE pondok_state SET payload=?,revision=revision+1 WHERE id=1 AND revision=?')
        .bind(JSON.stringify(s),row!.revision).run();
    }
  }
  let data=structuredClone(s);
  if(!admin)data=scopedData(s,account,role);
  else {data.accounts=accountDirectory(s);data.archivedAccounts=archivedAccounts(s);data.accountInvitations=pendingInvitations(s);data.emailServiceReady=canSendAccountMail(env);}
  if(admin)data.teacherRequests=s.teacherRequests||[];
  if(admin)data.positionEvents=s.positionEvents||[];
  if((admin||security))data.overduePermissions=overduePermissions(s,new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'}));
  if(!admin){delete data.classArchives;delete data.securityStaff;}
  if((admin||role==='Pengajar')){
   data.substitutes=s.teachers.map(({id,name}:{id:string;name:string})=>({id,name}));
  }
  delete data.platformRequests;
  delete data.guardianRoster;
  delete data.guardianPhoneRoster;
  if(admin)data.guardianRosterCount=Object.keys(s.guardianRoster||{}).length;
  if(admin)data.unlinkedAccounts=platformRequests(s);
  const invitationRole=delegatedInvitationRole(account);
  if(invitationRole){
    data.invitationRole=invitationRole;
    data.invitationTeachers=invitationRole==='Pengajar'?s.teachers.map(({id,name}:any)=>({id,name})):[];
    if(!admin)data.accountInvitations=pendingInvitations(s,uid);
  }
  delete data.links;delete data.owner;delete data.credentials;delete data.sessions;delete data.loginAttempts;delete data.authLifecycle;delete data.profiles;delete data.integrations;if(!admin)delete data.trash;
  const studentAccountIds=new Map((s.accounts||[]).filter((entry:{role:string;deletedAt?:string;studentIds?:string[]})=>
   entry.role==='Santri'&&!entry.deletedAt&&entry.studentIds?.[0]).map((entry:{studentIds?:string[];userId:string})=>[entry.studentIds![0],entry.userId]));
  const usernames=new Map(s.credentials.map((entry:{uid:string;username?:string})=>[entry.uid,entry.username]));
  for(const student of data.students||[]){
   if(security){
    const nickname=usernames.get(studentAccountIds.get(student.id)||'');
    if(!student.nickname&&typeof nickname==='string'&&!nickname.includes('@')&&!nickname.startsWith('user-')&&nickname!==student.id)student.nickname=nickname;
   }
   if(admin)Object.assign(student,guardianLoginDisplay(s,student));
   else delete student.nik;
   delete student.password;student.username=admin?usernames.get(studentAccountIds.get(student.id)||''):undefined;}
  data.profile=s.profiles[uid]||{name:account?.name||s.settings.admin,photo:'',fontScale:100,reduceMotion:false,highContrast:false};
  if(account){
    const credential=s.credentials.find((c:any)=>c.uid===uid);
    data.accountProfile={username:account.role==='Orang Tua'&&credential?.username.startsWith('wali+')?credential.username.slice(5):credential?.username||'',
      email:account.email||'',emailVerifiedAt:account.emailVerifiedAt||'',lastLoginAt:credential?.lastLoginAt||''};
  }
  if(admin&&!req.headers.get('cookie')?.includes('simpon_session=')&&req.headers.get('oai-authenticated-user-id')===uid){
    const email=req.headers.get('oai-authenticated-user-email');
    if(email)data.emailEnrollment=email;
  }
  return reply({data,revision:row!.revision,role,dashboard:dashboardPath(role),userId:uid,authMethod:req.headers.get('cookie')?.includes('simpon_session=')?'password':req.headers.has('oai-authenticated-user-id')?'platform':'password'});
 }
 if(req.headers.get('origin')!==url.origin)return reply({error:'Origin tidak diizinkan'},403);
 const raw=await req.text();if(raw.length>1000000)return reply({error:'Permintaan terlalu besar'},413);
 let b:any;try{b=JSON.parse(raw);if(!b||typeof b!=='object'||Array.isArray(b))throw Error();}catch{return reply({error:'Permintaan tidak valid'},400);}if(b.revision!==row!.revision)return reply({error:'Data berubah. Muat ulang lalu ulangi perubahan.'},409);
 const operational=['Pengajar','PIC Keamanan'].includes(role);
 if(b.action==='profile'){const p=b.item;if(typeof p?.name!=='string'||!p.name.trim()||p.name.length>100||![90,100,110,125,140].includes(Number(p.fontScale)))return reply({error:'Profil tidak valid'},400);const photo=typeof p.photo==='string' ? p.photo : '';if(photo&&(!/^\/api\/photo\?id=[0-9a-f-]{36}$/.test(photo)&&photo!==s.profiles[uid]?.photo||!admin&&photo!==s.profiles[uid]?.photo))return reply({error:'URL foto tidak diizinkan'},400);s.profiles[uid]={name:p.name.trim(),photo,fontScale:Number(p.fontScale),reduceMotion:Boolean(p.reduceMotion),highContrast:Boolean(p.highContrast)};await save(db,s,row!.revision,uid,'Perbarui profil pribadi');return reply({ok:true});}
 if(!admin&&!operational)return reply({error:'Anda tidak memiliki izin untuk tindakan ini.'},403);
 if(b.action==='student_membership_status'){
  if(!admin)return reply({error:'Hanya admin dapat mengubah status santri.'},403);
  const {studentId,studentIds,status}=b.item||{};
  const selection=studentIds??[studentId];
  if(!Array.isArray(selection)||!selection.length||selection.length>500||
     selection.some(id=>typeof id!=='string'||!id)||(status!=='Aktif'&&status!=='Alumni'))
   return reply({error:'Pilihan santri atau status tujuan tidak valid.'},400);
  const ids=new Set<string>(selection);
  const students=s.students.filter((row:any)=>ids.has(row.id));
  if(students.length!==ids.size)return reply({error:'Ada santri yang tidak ditemukan.'},404);
  if(students.some((row:any)=>!isInactiveStudent(row.status)))
   return reply({error:'Ada status yang sudah berubah. Muat ulang dan pilih kembali.'},409);
  s.lastChange={collection:'students',changes:students.map((row:any)=>({studentId:row.id,before:row.status,after:status}))};
  for(const row of students)row.status=status;
  await save(db,s,row!.revision,uid,'Ubah status keanggotaan santri',students.length===1?students[0].id:undefined);
  return reply({ok:true,changed:students.length});
 }
 if(b.action==='student_class_map_preview'||b.action==='student_class_map_save'){
  if(!admin)return reply({error:'Hanya admin dapat memetakan kelas santri.'},403);
  const category=b.category??'Putri';
  if(category!=='Putra'&&category!=='Putri')return reply({error:'Pilih kelompok santri yang valid.'},400);
  const {matches,waiting,groups}=planImportedStudentClasses(s,category);
  if(b.action==='student_class_map_save'&&matches.length){
   const byId=new Map(matches.map(item=>[item.studentId,item]));
   const date=new Date().toISOString();
   for(const student of s.students){
    const match=byId.get(student.id);
    if(!match)continue;
    student.history=[...(student.history||[]),{date,classId:'',newClassId:match.classId,
     year:s.settings.year,semester:s.settings.semester,action:'Pemetaan kelas Excel'}];
    student.classId=match.classId;
    student.rollNumber='';
   }
   for(const id of new Set(matches.map(item=>item.classId)))initializeRollNumbers(s.students,id);
   s.lastChange={collection:'students',classMapping:matches.map(({studentId,classId})=>({studentId,classId}))};
   await save(db,s,row!.revision,uid,'Petakan kelas santri '+category+' dari Excel');
  }
  return reply({ok:true,ready:matches.length,waiting,groups});
 }
 if(b.action==='student_import_preview'||b.action==='student_import_save'){
  if(!admin)return reply({error:'Hanya admin dapat mengimpor Data Induk Santri.'},403);
  let planned;
  try { planned=planStudentImport(s,b.rows); }
  catch(error){ return reply({error:(error as Error).message},400); }
  if(b.action==='student_import_save'&&planned.added.length){
   s.students.push(...planned.added);
   for(const classId of new Set(planned.added.map(student=>student.classId).filter(Boolean)))
    initializeRollNumbers(s.students,classId);
   s.lastChange={collection:'students',imported:planned.added.map(student=>student.id)};
   await save(db,s,row!.revision,uid,'Impor Data Induk Santri');
  }
  return reply({ok:true,...planned.report});
 }
 if(b.action==='schedule_import_preview'||b.action==='schedule_import_save'){
  if(!admin)return reply({error:'Hanya admin dapat mengimpor jadwal.'},403);
  const changes=s.audit.flatMap((item:any)=>item.action==='Impor massal jadwal pengajar'&&Array.isArray(item.change?.imported)?item.change.imported:[]);
  const planned=planScheduleImport(s,b.rows,()=>crypto.randomUUID(),new Set<string>(changes));
  if(b.action==='schedule_import_save'&&(planned.report.added||planned.report.corrected)){
   Object.assign(s,planned.next);
   s.lastChange={collection:'assignments',imported:[...new Set([...changes,...planned.report.accepted])]};
   await save(db,s,row!.revision,uid,'Impor massal jadwal pengajar');
  }
  return reply({ok:true,...planned.report});
 }
 if(b.action==='guardian_roster_preview'||b.action==='guardian_roster_save'){
  if(!admin)return reply({error:'Hanya admin dapat mengimpor daftar wali.'},403);
  let imported;
  try { imported=guardianRosterUpdate(s,b.rows); }
  catch(error){return reply({error:(error as Error).message},400);}
  const {next,...summary}=imported;
  const fingerprint=await digest(JSON.stringify(next));
  if(b.action==='guardian_roster_save'){
   if(b.fingerprint!==fingerprint)return reply({error:'Daftar berubah. Periksa kembali sebelum menyimpan.'},409);
   s.guardianRoster=next;
   await save(db,s,row!.revision,uid,'Impor relasi wali-santri');
  }
  return reply({ok:true,...summary,fingerprint});
 }
 if(b.action==='enable_email_login'){
  const platformEmail=req.headers.get('oai-authenticated-user-email');
  if(!admin||req.headers.get('oai-authenticated-user-id')!==uid||!platformEmail||
      req.headers.get('cookie')?.includes('simpon_session='))
    return reply({error:'Aktivasi memerlukan sesi admin ChatGPT yang telah terverifikasi.'},403);
  if(typeof b.item?.password!=='string'||!b.item.password)return reply({error:'Password baru wajib diisi.'},400);
  try{
   const email=loginEmail(platformEmail);
   const username=typeof b.item.username==='string'?b.item.username.trim().toLowerCase():email;
   if(b.item.username!==undefined&&(!email.endsWith('@gmail.com')||!/^[a-z0-9_.-]{3,100}$/.test(username)||username.startsWith('user-')))
     return reply({error:'Gmail terverifikasi dan username yang valid diperlukan.'},400);
   const credential=await setCredential(s,uid,username,b.item.password);
   credential.email=email;
  }
  catch(error){return reply({error:(error as Error).message},400);}
  await save(db,s,row!.revision,uid,'Aktifkan login email untuk akun sendiri');
  return reply({ok:true});
 }
 if(b.action==='background'){
  if(!admin)return reply({error:'Hanya admin dapat mengganti background.'},403);
  const background=b.item?.background;
  if(typeof background!=='string'||background!==''&&!/^\/api\/photo\?id=[0-9a-f-]{36}$/.test(background))
   return reply({error:'Gambar background tidak valid.'},400);
  if(background&&!await env.BUCKET?.head('photos/'+background.split('id=')[1]))
   return reply({error:'Gambar belum tersedia. Unggah kembali.'},400);
  s.settings.background=background;
  await save(db,s,row!.revision,uid,'Ganti gambar background sistem');
  return reply({ok:true});
 }
 if(b.action==='security_save'){
  if(!admin)return reply({error:'Akses admin diperlukan.'},403);
  const item=securityRecord(b.item);
  if(!item)return reply({error:'Isi nama lengkap, NIK, dan NICK yang valid.'},400);
  const rows=s.securityStaff??=[];
  const previous=rows.find((record:typeof item)=>record.id===item.id);
  const matches=(value:string|undefined,reference:string)=>value?.trim().toLowerCase()===reference.toLowerCase();
  if(rows.some((record:typeof item)=>record.id!==item.id&&(matches(record.nik,item.nik)||matches(record.nik,item.nick)||matches(record.nick,item.nik)||record.nick===item.nick)))
   return reply({error:'NIK atau NICK petugas sudah digunakan.'},409);
  const linked=s.accounts.find((account:any)=>!account.deletedAt&&account.role==='PIC Keamanan'&&matches(account.nik,previous?.nik||item.nik));
  if(linked&&previous&&item.nik!==previous.nik)
   return reply({error:'NIK akun tertaut bersifat tetap.'},400);
  if(linked&&previous&&item.nick!==previous.nick)
   return reply({error:'Ubah NICK akun tertaut melalui Kelola akun.'},400);
  if(s.credentials.some((credential:any)=>credential.uid!==linked?.userId&&(matches(credential.username,item.nick)||matches(credential.username,item.nik)))||
    s.accounts.some((account:any)=>!account.deletedAt&&account.role==='PIC Keamanan'&&account!==linked&&matches(account.nik,item.nick)))
   return reply({error:'NICK bentrok dengan akun lain.'},409);
  if(previous)Object.assign(previous,item);
  else rows.push(item);
  if(linked)Object.assign(linked,{name:item.name,phone:item.phone,responsibility:item.responsibility});
  await save(db,s,row!.revision,uid,'Simpan data petugas keamanan',item.id);
  return reply({ok:true});
 }
 if(b.action==='room_transfer'){
  if(!admin)return reply({error:'Hanya admin dapat memindahkan kamar.'},403);
  const item=b.item;
  const student=s.students.find((row: {id:string})=>row.id===item?.studentId);
  const source=s.rooms.find((row: {id:string})=>row.id===item?.sourceId);
  const target=s.rooms.find((row: {id:string})=>row.id===item?.roomId);
  if(!student||!source||!target||source.id===target.id||student.room!==source.name)
   return reply({error:'Kamar asal atau tujuan sudah berubah. Pilih kembali kamar santri.'},400);
  changeStudentRoom(student,target.name);
  if(source.chief===student.name)source.chief='';
  s.lastChange={collection:'students',studentId:student.id,from:source.name,to:target.name};
  await save(db,s,row!.revision,uid,'Pindahkan kamar santri');
  return reply({ok:true});
 }
 if(b.action==='academic_period_save'||b.action==='academic_period_activate'){
  if(!admin)return reply({error:'Akses admin diperlukan.'},403);
  const {year,semester,start,end}=b.item||{};
  if(typeof year!=='string'||typeof semester!=='string'||!year.trim()||!semester.trim()||
    year.length>32||semester.length>48||/[\u0000-\u001f]/.test(year+semester))
   return reply({error:'Tahun ajaran atau nama semester tidak valid.'},400);
  const term={year:year.trim(),semester:semester.trim()}, key=termKey(term);
  if(b.action==='academic_period_save'){
   if(typeof start!=='string'||typeof end!=='string'||Boolean(start)!==Boolean(end)||
     (start&&(!validDate(start)||!validDate(end)||start>end)))
    return reply({error:'Isi tanggal awal dan akhir yang valid, atau kosongkan keduanya.'},400);
   s.settings.reportPeriods={...s.settings.reportPeriods,[key]:{...s.settings.reportPeriods?.[key],start,end}};
   await save(db,s,row!.revision,uid,'Simpan periode akademik');
  }else{
   if(!s.settings.reportPeriods?.[key]||key===termKey(s.settings)||s.classArchives?.[key]||
      s.grades.some((grade:{year:string;semester:string})=>termKey(grade)===key))
    return reply({error:'Pilih periode terdaftar yang belum memiliki arsip atau nilai.'},400);
   archiveClassTerm(s);
   Object.assign(s.settings,term);
   await save(db,s,row!.revision,uid,'Aktifkan periode akademik');
  }
  return reply({ok:true});
 }
 if(b.action==='class_roll_number'){
  if(!admin)return reply({error:'Akses admin diperlukan.'},403);
  const student=s.students.find((row:any)=>row.id===b.item?.studentId&&row.classId===b.item?.classId);
  const rollNumber=b.item?.rollNumber;
  if(!student||typeof rollNumber!=='string'||!/^[0-9]{1,12}$/.test(rollNumber)||Number(rollNumber)<1)
   return reply({error:'Pilih anggota dan isi nomor absen yang valid.'},400);
  initializeRollNumbers(s.students,student.classId);
  if(duplicateRollNumber(s.students,{...student,rollNumber}))return reply({error:'Nomor absen ini sudah dipakai di kelas tersebut.'},409);
  student.rollNumber=rollNumber;
  s.lastChange={collection:'students',studentId:student.id,fields:['rollNumber']};
  await save(db,s,row!.revision,uid,'Ubah nomor absen kelas');
  return reply({ok:true});
 }
 if(b.action==='class_member'||b.action==='class_rollover'){
  if(!admin)return reply({error:'Akses admin diperlukan.'},403);
  const date=new Date().toISOString();
  if(b.action==='class_member'){
   const error=changeClassMember(s,b.item,date);
   if(error)return reply({error},400);
   s.lastChange={collection:'students',studentId:b.item.studentId,from:b.item.sourceId,to:b.item.destinationId};
   await save(db,s,row!.revision,uid,'Ubah anggota kelas');
   return reply({ok:true});
  }
  let plan;
  try {plan=planClassRollover(s,b.item);}
  catch(error){return reply({error:(error as Error).message},400);}
  const from={year:s.settings.year,semester:s.settings.semester};
  applyClassRollover(s,plan,date);
  for(const classroom of s.classes)initializeRollNumbers(s.students,classroom.id);
  s.lastChange={collection:'classes',from,to:plan.target,promoted:plan.promoted,graduated:plan.graduated,staying:plan.staying};
  await save(db,s,row!.revision,uid,'Simpan kenaikan kelas dan kelulusan');
  return reply({ok:true});
 }
 if(b.action==='report_signatures'){
  if(!admin)return reply({error:'Akses admin diperlukan.'},403);
  const updates=readReportSignatureForm(b.item,validDate);
  if(!updates)return reply({error:'Periksa nama penanda tangan, tempat, tanggal, dan tahun cetak.'},400);
  const key=termKey(s.settings);
  const period=s.settings.reportPeriods?.[key]||{start:'',end:''};
  s.settings.reportSignatures=updates.signatures;
  s.settings.reportPeriods={...s.settings.reportPeriods,[key]:{...period,signatureDates:updates.signatureDates,signatureYears:{...period.signatureYears,...updates.signatureYears}}};
  await save(db,s,row!.revision,uid,'Perbarui tanda tangan dan pengaturan cetak rapor');
  return reply({ok:true});
 }
 if(b.action==='report_settings'){
  if(!admin)return reply({error:'Akses admin diperlukan.'},403);
  const {reportTerms,period}=b.item||{};
  if(!reportTerms||typeof reportTerms!=='object'||Array.isArray(reportTerms)||Object.keys(reportTerms).length>250||
     Object.entries(reportTerms).some(([key,value])=>!key.trim()||key.length>160||typeof value!=='string'||value.length>160||!hasArabic(value)))
    return reply({error:'Padanan istilah Arab tidak valid.'},400);
  if(!period||['start','end','issueDate'].some(k=>typeof period[k]!=='string'||(period[k]&&!validDate(period[k])))||
     Boolean(period.start)!==Boolean(period.end)||period.start>period.end)
    return reply({error:'Periode absensi tidak valid.'},400);
  s.settings.reportTerms=reportTerms;
  s.settings.reportPeriods={...s.settings.reportPeriods,[termKey(s.settings)]:{...s.settings.reportPeriods?.[termKey(s.settings)],start:period.start,end:period.end,issueDate:period.issueDate}};
  await save(db,s,row!.revision,uid,'Perbarui periode dan istilah rapor Arab');
  return reply({ok:true});
 }
 if(['account_save','account_reset','account_status','account_delete','account_restore','account_purge','link_platform_account'].includes(b.action)||b.collection==='accounts'){
  if(!admin)return reply({error:'Akses admin diperlukan'},403);
  if(b.collection==='accounts'&&!['upsert',null,undefined].includes(b.action))return reply({error:'Tindakan akun tidak valid'},400);
  const target=s.accounts.find((a:any)=>a.id===b.id)?.userId;
  let result;
  try { result=await updateAccount(s,uid,b,b.collection==='accounts'); }
  catch(error){return reply({error:(error as Error).message},400);}
  await save(db,s,row!.revision,uid,typeof result==='string'?result:result.action,target);
  return reply({ok:true,temporary:typeof result==='string'?undefined:result.temporary});
 }
 if (b.action==='save_conduct') {
  const student=s.students.find((row:any)=>row.id===b.item?.studentId);
  if(!student||(!admin&&!guardianClasses(s,account).includes(student.classId)))return reply({error:'Penilaian akhlak hanya untuk wali kelas santri.'},403);
  const {grade,term,classId}=b.item;
  if(typeof grade!=='string'||!Object.hasOwn(conductGrades,grade)||typeof term!=='string')
   return reply({error:'Pilih predikat A, B, atau C pada periode yang tersedia.'},400);
  const activeTerm=termKey(s.settings);
  if(admin&&classId!==student.classId)
   return reply({error:'Kelas santri telah berubah. Muat ulang data sebelum menyimpan.'},409);
  const knownTerm=term===activeTerm||(admin&&(
   Object.hasOwn(student.reportConduct||{},term)||
   s.grades.some((row:{studentId:string;year:string;semester:string})=>row.studentId===student.id&&termKey(row)===term)
  ));
  if(!knownTerm)return reply({error:'Periode nilai santri tidak tersedia.'},400);
  const before=student.reportConduct?.[term];
  if(before===grade)return reply({ok:true});
  student.reportConduct={...student.reportConduct,[term]:grade};
  s.lastChange={collection:'reportConduct',studentId:student.id,term,before,after:grade};
  await save(db,s,row!.revision,uid,'Perbarui nilai akhlak',student.id);
  return reply({ok:true});
 }
 if (['teacher_request','teacher_request_review','teacher_request_ack','teacher_request_response','teacher_request_change_substitute'].includes(b.action)) {
  if ((!admin && (role !== 'Pengajar' || b.action === 'teacher_request_review'))) return reply({error:'Akses ditolak'},403);
  const formerSubstitute=b.action==='teacher_request_change_substitute'?
    s.teacherRequests?.find((request:{id:string})=>request.id===b.id)?.substituteId:undefined;
  const error=teacherRequest(s,b,account,admin,uid);
  if (error) return reply({error},400);
  if(b.action==='teacher_request_change_substitute'){
   s.lastChange={collection:'teacherRequests',requestId:b.id,from:formerSubstitute,to:b.item.substituteId};
   await save(db,s,row!.revision,uid,'Ganti calon pengajar pengganti');
   return reply({ok:true});
  }
  if(b.action==='teacher_request_response'){
   await save(db,s,row!.revision,uid,b.decision==='Terima'?'Terima permintaan pengganti':'Tolak permintaan pengganti');
   return reply({ok:true});
  }
  await save(db,s,row!.revision,uid,b.action==='teacher_request_ack'?'Konfirmasi penugasan pengganti':b.action==='teacher_request'?'Ajukan izin atau pengganti':'Tinjau pengajuan pengajar');
  return reply({ok:true});
 }
 if(b.action==='position_trip_edit'||b.action==='position_trip_archive'){
  if(!admin&&!security)return reply({error:'Akses pengelolaan posisi ditolak.'},403);
  const item=b.item||{};
  const events=s.positionEvents??=[];
  if(b.action==='position_trip_edit'){
   const result=reviseMovement(events,item);
   if('error' in result)return reply({error:result.error},400);
   s.positionEvents=result.next;
   s.lastChange={collection:'positionEvents',studentId:result.studentId,tripId:item.id};
   await save(db,s,row!.revision,uid,'Perbarui transaksi keluar dan kembali');
  }else{
   const exit=events.find((event:import('../../../lib/operations').MovementRecord)=>event.id===item.id&&event.kind==='Keluar');
   if(!exit)return reply({error:'Transaksi keluar tidak ditemukan.'},404);
   const pair=events.filter((event:import('../../../lib/operations').MovementRecord)=>event.id===exit.id||event.tripId===exit.id);
   s.positionEvents=events.filter((event:import('../../../lib/operations').MovementRecord)=>!pair.some((row:import('../../../lib/operations').MovementRecord)=>row.id===event.id));
   s.trash.push({id:crypto.randomUUID(),date:new Date().toISOString(),collection:'positionEvents',studentIds:[],records:{positionEvents:pair}});
   s.lastChange={collection:'positionEvents',studentId:exit.studentId,tripId:exit.id};
   await save(db,s,row!.revision,uid,'Arsipkan transaksi keluar dan kembali');
  }
  return reply({ok:true});
 }
 if (['position_exit','position_return'].includes(b.action)) {
  if ((!admin && !security)) return reply({error:'Hanya Admin dan PIC Keamanan dapat mencatat transaksi posisi.'},403);
  const error=recordMovement(s,b.action,b.item,uid,account?.name||s.profiles[uid]?.name||role);
  if (error) return reply({error},400);
  await save(db,s,row!.revision,uid,b.action==='position_exit'?'Catat santri keluar':'Catat santri kembali');
  return reply({ok:true});
 }
 const collections=['students','teachers','classes','fans','subjects','assignments','attendance','teacherAttendance','grades','achievements','violations','positions','payments','accounts','holidays','rooms'];
 if(b.action==='attendance_correction'){
  if(!admin)return reply({error:'Akses admin diperlukan'},403);
  if(b.collection!=='attendance'&&b.collection!=='teacherAttendance')return reply({error:'Modul absensi tidak valid'},400);
  const item=b.item;
  const existing=s[b.collection].find((record:{id:string})=>record.id===item?.id);
  if(!existing)return reply({error:'Catatan absensi tidak ditemukan'},404);
  if(!['Hadir','Izin','Sakit','Alfa','Dispensasi'].includes(item.status)||typeof item.note!=='string'||item.note.trim().length>1000)
   return reply({error:'Status atau catatan absensi tidak valid'},400);
  Object.assign(existing,{status:item.status,note:item.note.trim(),time:new Date().toISOString()});
  await save(db,s,row!.revision,uid,'Koreksi absensi '+existing.id);
  return reply({ok:true});
 }
 if(b.action==='attendance_batch'){if(!admin&&role!=='Pengajar'&&role!=='Wali Kelas')return reply({error:'Akses ditolak'},403);if(!Array.isArray(b.items)||!b.items.length||b.items.length>501)return reply({error:'Data absensi tidak valid'},400);for(const row of b.items){const k=row.collection,x=row.item,a=s.assignments.find((a:any)=>a.id===x?.assignmentId);if(!['attendance','teacherAttendance'].includes(k)||!a||!['Hadir','Izin','Sakit','Alfa','Dispensasi'].includes(x.status)||!/^\d{4}-\d{2}-\d{2}$/.test(x.date)||new Date(x.date+'T12:00:00Z').getUTCDay()!==a.day||s.holidays.some((h:any)=>h.date===x.date&&(h.classId==='all'||h.classId===a.classId)))return reply({error:'Jadwal atau status absensi tidak valid'},400);if(!admin&&((role!=='Pengajar'&&!classScope.includes(a.classId))||(role==='Pengajar'&&effectiveTeacher(s,a,x.date)!==account.teacherId)))return reply({error:'Di luar kewenangan'},403);const person=k==='attendance'?s.students.find((p:any)=>p.id===x.studentId&&p.classId===a.classId&&canAttendClass(p.status)):s.teachers.find((p:any)=>p.id===x.teacherId&&p.id===effectiveTeacher(s,a,x.date));if(!person)return reply({error:'Santri atau pengajar tidak sesuai kelas'},400);}for(const row of b.items){const k=row.collection,x=row.item,id=[k==='attendance'?x.studentId:x.teacherId,x.assignmentId,x.date].join(':'),item={...x,id,time:new Date().toISOString()},index=s[k].findIndex((v:any)=>v.id===id);if(index<0)s[k].push(item);else s[k][index]=item;}await save(db,s,row!.revision,uid,'Absensi pengajar dan santri sekaligus');return reply({ok:true});}
 if(b.action==='admin_invite'){if(!admin)return reply({error:'Akses ditolak'},403);const username=String(b.username||'').trim().toLowerCase();if(!/^[a-z0-9_.@+-]{3,100}$/.test(username))return reply({error:'Username tidak valid'},400);let c=s.credentials.find((x:any)=>x.username===username);if(c&&(c.hash||getAccount(s,c.uid)?.role!=='Admin'))return reply({error:'Akun sudah aktif'},400);const userId=c?.uid||'admin:'+crypto.randomUUID();if(!c){c={uid:userId,username,version:0};s.credentials.push(c)}const invite=crypto.randomUUID()+crypto.randomUUID();c.inviteHash=await digest(invite);c.inviteExpires=Date.now()+86400000;if(!s.accounts.some((x:any)=>x.userId===userId))s.accounts.push({id:crypto.randomUUID(),userId,name:username,role:'Admin',studentIds:[],classIds:[],active:true,createdAt:new Date().toISOString()});await save(db,s,row!.revision,uid,'Undang admin');return reply({url:url.origin+'/?setup='+invite,username});}
 if(b.action==='delete'||b.action==='restore'){
 const securityArchive=security&&b.action==='delete'&&['positions','violations'].includes(b.collection);
 const teacherArchive=role==='Pengajar'&&b.action==='delete'&&['attendance','teacherAttendance'].includes(b.collection);
 if(!admin&&!securityArchive&&!teacherArchive)return reply({error:'Akses ditolak'},403);if(!Array.isArray(b.ids)||!b.ids.length||b.ids.length>500)return reply({error:'Pilih 1–500 data'},400);if(b.action==='restore'){
  const restoredStudents=s.trash.filter((entry:any)=>b.ids.includes(entry.id)).flatMap((entry:any)=>entry.records.students||[]);
  const usedNiks=new Set<string>(s.students.map((student:any)=>student.nik).filter(Boolean));
  for(const student of restoredStudents){
   if(!student.nik)continue;
   if(usedNiks.has(student.nik))return reply({error:'NIK santri yang akan dipulihkan sudah terdaftar. Periksa data aktif terlebih dahulu.'},409);
   usedNiks.add(student.nik);
  }
  const archivedMovements:import('../../../lib/operations').MovementRecord[]=s.trash.filter((entry:{id:string})=>b.ids.includes(entry.id)).flatMap((entry:{records:Record<string,unknown[]>})=>
   (entry.records.positionEvents||[]) as import('../../../lib/operations').MovementRecord[]);
  if(archivedMovements.length){
   const studentIds=new Set(archivedMovements.map(event=>event.studentId));
   if(archivedMovements.some(event=>!s.students.some((student:{id:string})=>student.id===event.studentId))||
    !validMovementTimeline([...(s.positionEvents??=[]),...archivedMovements],studentIds))
    return reply({error:'Arsip transaksi berbenturan dengan riwayat aktif atau santrinya belum dipulihkan.'},409);
  }

  const names=new Set(s.rooms.map((room:{name:string})=>roomNameKey(room.name)));
  for(const entry of s.trash)if(b.ids.includes(entry.id))for(const room of entry.records.rooms||[]){
   if(typeof room.name!=='string'||names.has(roomNameKey(room.name)))return reply({error:'Nama kamar arsip sudah digunakan.'},409);
   names.add(roomNameKey(room.name));
  }
  for(const id of b.ids){const entry=s.trash.find((x:any)=>x.id===id);if(entry)for(const [k,rows] of Object.entries(entry.records) as any)if(rows.some((r:any)=>s[k].some((x:any)=>x.id===r.id)))return reply({error:'Pemulihan dibatalkan: ID data sudah digunakan. Periksa data aktif terlebih dahulu.'},409);}const restoredViolations=s.trash.filter((x:any)=>b.ids.includes(x.id)).flatMap((x:any)=>x.records.violations||[]);
 for(const studentId of new Set(restoredViolations.map((x:any)=>x.studentId))){
  if(pointBalance([...s.violations,...restoredViolations].filter((x:any)=>x.studentId===studentId))<0)
   return reply({error:'Pemulihan membuat poin akhir negatif. Pulihkan pelanggaran terkait dahulu.'},400);
 }for(const id of b.ids){const entry=s.trash.find((x:any)=>x.id===id);if(!entry)continue;for(const [k,rows] of Object.entries(entry.records) as any){for(const row of rows){if(!s[k].some((x:any)=>x.id===row.id))s[k].push(row)}}for(const c of s.credentials)if(s.accounts.some((a:any)=>a.role==='Santri'&&a.userId===c.uid&&!a.deletedAt&&entry.studentIds?.includes(a.studentIds?.[0])))c.disabled=false;s.trash=s.trash.filter((x:any)=>x.id!==id)}}else {if(!collections.includes(b.collection)||b.collection==='accounts')return reply({error:'Modul tidak dapat dihapus'},400);const ids=new Set(b.ids),records:any={};records[b.collection]=s[b.collection].filter((x:any)=>ids.has(x.id));if(!records[b.collection].length)return reply({error:'Data tidak ditemukan'},404);
 if(teacherArchive&&(records[b.collection].length!==ids.size||records[b.collection].some((entry:any)=>!canManageAttendance(s,account,entry,b.collection))))
  return reply({error:'Absensi berada di luar penugasan Anda.'},403);if(b.collection==='violations'&&records.violations.some((v:any)=>pointBalance(s.violations.filter((x:any)=>x.studentId===v.studentId&&!ids.has(x.id)))<0))return reply({error:'Penghapusan membuat poin akhir negatif. Pilih juga remisi terkait.'},400);if(['classes','subjects','teachers'].includes(b.collection)&&s.assignments.some((a:any)=>ids.has(a[b.collection==='classes'?'classId':b.collection==='subjects'?'subjectId':'teacherId'])))return reply({error:'Data masih dipakai penugasan. Hapus penugasan terkait terlebih dahulu.'},400);if(b.collection==='classes'&&s.students.some((x:any)=>ids.has(x.classId)))return reply({error:'Kelas masih memiliki santri'},400);if(b.collection==='fans'&&(s.subjects.some((x:any)=>ids.has(x.fanId))||s.trash.some((t:any)=>t.records.subjects?.some((x:any)=>ids.has(x.fanId)))))return reply({error:'Fan Ilmu masih dipakai kitab.'},400);if(b.collection==='subjects'&&s.grades.some((x:any)=>ids.has(x.subjectId)))return reply({error:'Kitab masih dipakai nilai rapor'},400);if(b.collection==='teachers'&&s.classes.some((c:any)=>ids.has(classGuardianId(s,c))))return reply({error:'Pengajar masih menjadi wali kelas'},400);
 if(b.collection==='teachers'&&s.accounts.some((a:any)=>a.role==='Pengajar'&&!a.deletedAt&&ids.has(a.teacherId)))return reply({error:'Pengajar masih terhubung dengan akun'},400);if(b.collection==='teachers'&&s.grades.some((x:any)=>ids.has(x.teacherId)))return reply({error:'Pengajar masih dipakai nilai rapor'},400);if(b.collection==='rooms'&&s.students.some((x:any)=>records.rooms.some((r:any)=>r.name===x.room)))return reply({error:'Kamar masih memiliki anggota'},400);if(b.collection==='assignments')for(const k of ['attendance','teacherAttendance'])records[k]=s[k].filter((x:any)=>ids.has(x.assignmentId));if(b.collection==='students'){if(s.guardianRoster)s.guardianRoster=Object.fromEntries(Object.entries(s.guardianRoster)
  .map(([email,children]:any)=>[email,children.filter((id:string)=>!ids.has(id))]).filter(([,children])=>children.length));
  for(const classroom of s.classes)if(ids.has(classroom.leaderStudentId))classroom.leaderStudentId='';
  for(const k of ['attendance','grades','payments','achievements','violations','positions'])records[k]=s[k].filter((x:any)=>ids.has(x.studentId));for(const c of s.credentials)if(s.accounts.some((a:any)=>a.userId===c.uid&&a.role==='Santri'&&a.studentIds?.some((id:string)=>ids.has(id))))c.disabled=true;for(const a of s.accounts)if(a.studentIds?.some((id:string)=>ids.has(id)))revokeSessions(s,a.userId)}for(const [k,rows] of Object.entries(records) as any){const remove=new Set(rows.map((x:any)=>x.id));s[k]=s[k].filter((x:any)=>!remove.has(x.id))}s.trash.push({id:crypto.randomUUID(),date:new Date().toISOString(),collection:b.collection,studentIds:b.collection==='students'?b.ids:[],records});}await save(db,s,row!.revision,uid,b.action==='delete'?'Hapus massal ke arsip':'Pulihkan data');return reply({ok:true});}
 if(b.collection==='settings'){if(!admin)return reply({error:'Tidak diizinkan'},403);for(const k of ['name','pondok','admin','photo','year','semester'])if(typeof b.item[k]!=='string'||b.item[k].length>300000)return reply({error:'Pengaturan tidak valid'},400);if(termKey({year:String(b.item.year),semester:String(b.item.semester)})!==termKey(s.settings))archiveClassTerm(s);s.settings={...b.item, background:s.settings.background, reportTerms:s.settings.reportTerms, reportPeriods:s.settings.reportPeriods, reportSignatures:s.settings.reportSignatures, familyPositionVisible:b.item.familyPositionVisible===true || b.item.familyPositionVisible==='on'};}
 else {
 if(!collections.includes(b.collection))return reply({error:'Modul tidak valid'},400);
 if(b.collection==='positions'&&!admin&&!security)return reply({error:'Akses pengelolaan posisi ditolak'},403);
 const item=b.item;if(!item||typeof item.id!=='string'||JSON.stringify(item).length>350000)return reply({error:'Data tidak valid'},400);
 if(!admin){
  if(security){if(!['positions','violations'].includes(b.collection)||!s.students.some((x:any)=>x.id===item.studentId))return reply({error:'Akses keamanan terbatas pada posisi, izin dan pelanggaran santri'},403);}
  else {const allowed=role==='Pengajar'?['attendance','teacherAttendance','grades']:role==='Wali Kelas'?['attendance','grades','achievements','violations','positions']:['attendance','positions'];const student=s.students.find((x:any)=>x.id===item.studentId),a=s.assignments.find((x:any)=>x.id===item.assignmentId)||(b.collection==='grades'?s.assignments.find((x:any)=>x.classId===student?.classId&&x.subjectId===item.subjectId&&(role!=='Pengajar'||x.teacherId===account.teacherId)):null);if(!allowed.includes(b.collection)||(role!=='Pengajar'&&!classScope.includes(student?.classId||a?.classId))||(role==='Pengajar'&&(!a||(['attendance','teacherAttendance'].includes(b.collection)?effectiveTeacher(s,a,item.date):a.teacherId)!==account.teacherId)))return reply({error:'Data berada di luar kewenangan kelas Anda'},403);}
 }
 if(['attendance','teacherAttendance'].includes(b.collection)){if(!['Hadir','Izin','Sakit','Alfa','Dispensasi'].includes(item.status)||!/^\d{4}-\d{2}-\d{2}$/.test(item.date)||!s.assignments.some((a:any)=>a.id===item.assignmentId))return reply({error:'Absensi tidak valid'},400);const a=s.assignments.find((x:any)=>x.id===item.assignmentId);if(b.collection==='attendance'&&!s.students.some((x:any)=>x.id===item.studentId&&x.classId===a.classId))return reply({error:'Kelas tidak sesuai'},400);const key=b.collection==='attendance'?'studentId':'teacherId';item.id=[item[key],item.assignmentId,item.date].join(':');}
 if(!admin&&b.collection==='grades'&&s.grades.some((g:any)=>g.id===[item.studentId,item.subjectId,s.settings.year,s.settings.semester].join(':')&&role==='Pengajar'&&g.teacherId!==account.teacherId))return reply({error:'Nilai ini dimiliki pengajar lain'},403);
 if(['positions','violations'].includes(b.collection)){
  if(!validDate(item.date)||typeof item.detail!=='string'||item.detail.length>1000)return reply({error:'Tanggal atau catatan tidak valid'},400);
  if(b.collection==='positions'&&(!item.studentId||!item.detail.trim()||!positionStatuses.includes(item.status)||
      (leaveStatuses.some(status=>status===item.status)&&(!validDate(item.returnDate)||item.returnDate<item.date))))return reply({error:'Posisi atau batas izin tidak valid'},400);
  if(b.collection==='violations'){
   const old=s.violations.find((record:any)=>record.id===item.id);
   const kind=item.kind??old?.kind??'Pelanggaran', points=item.points??old?.points??0;
   if(!item.studentId||!validDate(item.date)||!item.detail.trim()||
      !['Pelanggaran','Remisi'].includes(kind)||(kind==='Pelanggaran'&&!violationCategories.includes(item.category)))
    return reply({error:'Pilih santri, tanggal, jenis, kategori pelanggaran dan isi keterangan.'},400);
   if(!Number.isSafeInteger(points)||points<0||points>9999||(kind==='Remisi'&&points===0))
    return reply({error:'Masukkan poin yang valid.'},400);
   if(old&&(old.kind||'Pelanggaran')!==kind)return reply({error:'Jenis catatan tidak dapat diubah.'},400);
   const balance=pointBalance(s.violations.filter((r:any)=>r.studentId===item.studentId&&r.id!==item.id));
   if(balance+(kind==='Remisi'?-points:points)<0)
    return reply({error:'Poin akhir tidak boleh negatif. Periksa riwayat remisi.'},400);
   if(old&&old.studentId!==item.studentId)return reply({error:'Santri pada riwayat poin tidak dapat diganti.'},400);
   if(!admin&&!security&&old&&!classScope.includes(s.students.find((p:any)=>p.id===old.studentId)?.classId))return reply({error:'Pelanggaran di luar kelas'},403);
   if(old&&item._new===true)return reply({error:'Catatan ini sudah tersimpan. Gunakan Edit untuk memperbaruinya.'},409);
   const actorFields=old?{}:{actorId:uid,actor:account?.name||s.profiles[uid]?.name||role,actorRole:role};
   const {id,studentId,date,category,detail}=item;
   for(const key of Object.keys(item))delete item[key];
   Object.assign(item,old||{},actorFields,{id,studentId,date,kind,points,category:kind==='Remisi'?'':category,detail:detail.trim(),updatedBy:uid});
  }
 }
 if(item.studentId&&!s.students.some((x:any)=>x.id===item.studentId))return reply({error:'NIM tidak ditemukan'},400);
 if(['attendance','teacherAttendance'].includes(b.collection)){const a=s.assignments.find((x:any)=>x.id===item.assignmentId);if(b.collection==='teacherAttendance'&&item.teacherId!==effectiveTeacher(s,a,item.date))return reply({error:'Pengajar tidak sesuai penugasan'},400);if(new Date(item.date+'T12:00:00Z').getUTCDay()!==a.day||s.holidays.some((h:any)=>h.date===item.date&&(h.classId==='all'||h.classId===a.classId)))return reply({error:'Tidak ada jadwal aktif pada tanggal ini'},400);}
 if(b.collection==='assignments'&&(!s.teachers.some((x:any)=>x.id===item.teacherId)||!s.classes.some((x:any)=>x.id===item.classId)||!s.subjects.some((x:any)=>x.id===item.subjectId)||!Number.isInteger(item.day)||item.day<0||item.day>6||item.time>=item.end))return reply({error:'Penugasan atau jadwal tidak valid'},400);
 if(b.collection==='assignments'){
  const sameSession=(record:{teacherId:string;classId:string;subjectId:string;day:number;time:string;end:string})=>
   record.teacherId===item.teacherId&&record.classId===item.classId&&record.subjectId===item.subjectId&&
   record.day===item.day&&record.time===item.time&&record.end===item.end;
  if(!s.assignments.some((record:{id:string;teacherId:string;classId:string;subjectId:string;day:number;time:string;end:string})=>record.id===item.id&&sameSession(record))&&
     s.assignments.some((record:{teacherId:string;classId:string;subjectId:string;day:number;time:string;end:string})=>sameSession(record)))
   return reply({error:'Penugasan dengan jadwal yang sama sudah ada.'},409);
 }
 if(['students','classes'].includes(b.collection)&&item.nameArabic!==undefined){
  if(typeof item.nameArabic!=='string'||item.nameArabic.length>160||(item.nameArabic.trim()&&(!hasArabic(item.nameArabic)||/\p{Script=Latin}/u.test(item.nameArabic))))
   return reply({error:'Gunakan huruf Arab pada nama Arab.'},400);
  item.nameArabic=item.nameArabic.trim().normalize('NFC');
 }
 if(b.collection==='rooms'){
  if(typeof item.name!=='string'||!item.name.trim()||item.name.length>100)
   return reply({error:'Nama kamar wajib diisi, maksimal 100 karakter.'},400);
  item.name=item.name.trim();
  if(s.rooms.some((room:{id:string;name:string})=>room.id!==item.id&&roomNameKey(room.name)===roomNameKey(item.name)))
   return reply({error:'Nama kamar sudah digunakan.'},409);
  const previousRoom=s.rooms.find((room:{id:string;name:string})=>room.id===item.id);
  if(previousRoom&&previousRoom.name!==item.name)
   for(const student of s.students)if(student.room===previousRoom.name)changeStudentRoom(student,item.name);
 }
 if(b.collection==='classes'){
  const previous=s.classes.find((row:any)=>row.id===item.id);
  if(item.leaderStudentId===undefined&&previous?.leaderStudentId) item.leaderStudentId=previous.leaderStudentId;
  if(item.leaderStudentId!==undefined&&item.leaderStudentId!==''&&!s.students.some((student:any)=>
     student.id===item.leaderStudentId&&isClassMember(student,item.id)))
   return reply({error:'Ketua kelas harus berasal dari anggota kelas tersebut.'},400);
  if(item.waliTeacherId===undefined&&previous&&Object.hasOwn(previous,'waliTeacherId'))item.waliTeacherId=previous.waliTeacherId;
  if(item.waliTeacherId!==undefined){
   const teacher=s.teachers.find((row:any)=>row.id===item.waliTeacherId);
   if(item.waliTeacherId!==''&&!teacher)return reply({error:'Pilih pengajar yang terdaftar sebagai wali kelas.'},400);
   item.wali=teacher?.name||'';
  }
 }
 if(b.collection==='students'){
  const current=s.students.find((student:any)=>student.id===item.id);
  if(current?.importSource){
   item.importSource=current.importSource;
   for(const [field,limit] of Object.entries({sourceClassName:160,sourceInitialClassName:160,sourceNote:600})){
    if(item[field]===undefined)item[field]=current[field];
    if(typeof item[field]!=='string'||item[field].trim().length>limit)return reply({error:'Periksa isian data sumber.'},400);
    item[field]=item[field].trim();
   }
   item.sourceNisp=current.sourceNisp;
   item.sourceRegistry=current.sourceRegistry;
  }
  if(temporaryStudentId(item.id)&&current?.importSource){
   const official=typeof item.officialNisp==='string'?item.officialNisp.trim():'';
   if(official&&(!/^[a-z0-9_.-]{3,95}$/i.test(official)||temporaryStudentId(official)||
     [...s.students,...s.trash.flatMap((entry:any)=>entry.records?.students||[])].some((student:any)=>student.id!==item.id&&
       [student.id,student.officialNisp].some(id=>typeof id==='string'&&id.toLowerCase()===official.toLowerCase()))))
    return reply({error:'NISP tidak valid atau sudah terdaftar.'},409);
   item.officialNisp=official;
  }else delete item.officialNisp;
  const profileError=updateStudentProfile(item,current,s.classes,validDate,current?.status);
  if(profileError)return reply({error:profileError},400);
  if(item.nik&&s.students.some((student:any)=>student.id!==item.id&&student.nik===item.nik))
   return reply({error:'NIK sudah terdaftar pada santri lain.'},409);
  if(current && current.classId!==item.classId && (item.rollNumber===undefined || String(item.rollNumber)===String(current.rollNumber??'')))
   item.rollNumber='';
  if(item.rollNumber!==undefined&&(typeof item.rollNumber!=='string'||!/^\d{0,12}$/.test(item.rollNumber)))return reply({error:'Nomor absen harus berupa angka.'},400);
  if(item.classId){
   if(item.rollNumber===undefined&&current?.classId===item.classId)item.rollNumber=current.rollNumber;
   if(item.rollNumber&&Number(item.rollNumber)>0) {
    if((current?.classId!==item.classId||String(current?.rollNumber)!==String(item.rollNumber))&&duplicateRollNumber(s.students,item))
     return reply({error:'Nomor absen ini sudah dipakai di kelas tersebut.'},409);
    initializeRollNumbers([...s.students.filter((row:any)=>row.id!==item.id),item],item.classId);
   }else if(current?.classId===item.classId){
    initializeRollNumbers([...s.students.filter((row:any)=>row.id!==item.id),item],item.classId);
   }else{
    initializeRollNumbers(s.students,item.classId,item.id);
    item.rollNumber=nextRollNumber(s.students,item.classId,item.id);
   }
  }
  if(current?.reportConduct) item.reportConduct=current.reportConduct;
  else delete item.reportConduct;
 }
 if(b.collection==='grades'&&item.general!=null&&(!Number.isFinite(item.general)||item.general<0||item.general>100))
  return reply({error:'Nilai umum harus antara 0 dan 100.'},400);
 if(b.collection==='students'&&(!item.name?.trim()||(!s.classes.some((c:any)=>c.id===item.classId)&&!(item.classId===''&&s.students.some((row:any)=>row.id===item.id&&row.importSource)))))return reply({error:'Nama dan kelas wajib diisi'},400);
 if(b.collection==='payments'&&(!Number.isFinite(item.amount)||item.amount<0||!Number.isFinite(item.paid)||item.paid<0||item.paid>item.amount))return reply({error:'Nominal pembayaran tidak valid'},400);
 if(['fans','subjects'].includes(b.collection)){
  const current=s[b.collection].find((x:any)=>x.id===item.id);
  const clean=(x:unknown)=>typeof x==='string'?x.normalize('NFC').trim().replace(/\s+/gu,' '):'';
  for(const k of ['name','nameArabic'])item[k]=clean(item[k]);
  const latin=/\p{Script=Latin}/u.test(item.name)&&!/[\p{Script=Arabic}]/u.test(item.name);
  const arabic=/[\p{Script=Arabic}]/u.test(item.nameArabic)&&!/[\p{Script=Latin}]/u.test(item.nameArabic);
  if(!latin||item.name.length>160||item.nameArabic.length>160||(!arabic&&(b.collection==='fans'||!current||item.nameArabic)))return reply({error:'Isi nama Latin dan tulisan Arab yang valid.'},400);
  if(b.collection==='subjects'){
   item.fanId=clean(item.fanId);
   if((!current||item.fanId)&&!s.fans.some((x:any)=>x.id===item.fanId))return reply({error:'Pilih Fan Ilmu yang valid.'},400);
  }
  if(s[b.collection].some((x:any)=>x.id!==item.id&&(b.collection==='fans'||(x.fanId||'')===(item.fanId||''))&&
     (clean(x.name).toLowerCase()===item.name.toLowerCase()||(item.nameArabic&&clean(x.nameArabic)===item.nameArabic))))return reply({error:'Nama Latin atau Arab sudah dipakai dalam katalog ini.'},409);
 }
 if(b.collection==='subjects'&&(!item.components?.length||item.components.some((c:any)=>!c.name||c.weight<0)||item.components.reduce((n:number,c:any)=>n+c.weight,0)!==100))return reply({error:'Total bobot komponen harus 100%'},400);
 if(b.collection==='payments'){
  if(!/^\d{4}-\d{2}$/.test(item.month))return reply({error:'Bulan tagihan tidak valid'},400);
  const current=s.payments.find((x:any)=>x.id===item.id);
  const conflict=s.payments.find((x:any)=>x.id!==item.id&&x.studentId===item.studentId&&x.month===item.month);
  if(current&&item._new||conflict&&(current||item._new))return reply({error:'Tagihan santri untuk bulan ini sudah ada. Gunakan Edit pada tagihan tersebut.'},409);
  if(conflict)item.id=conflict.id;
 }
 if(b.collection==='grades'){const m=s.subjects.find((x:any)=>x.id===item.subjectId),student=s.students.find((x:any)=>x.id===item.studentId),a=s.assignments.find((x:any)=>x.subjectId===item.subjectId&&x.classId===student?.classId&&(role!=='Pengajar'||x.teacherId===account.teacherId));if(!a)return reply({error:'Kitab belum ditugaskan pada kelas santri'},400);if(!m||!m.components.every((c:any)=>Number.isFinite(item.scores[c.name])&&item.scores[c.name]>=0&&item.scores[c.name]<=100))return reply({error:'Nilai harus antara 0–100'},400);if(!admin){item.year=s.settings.year;item.semester=s.settings.semester;}item.final=m.components.reduce((n:number,c:any)=>n+item.scores[c.name]*c.weight/100,0);item.kkm=m.kkm;item.components=m.components;item.assignmentId=a.id;item.teacherId=a.teacherId;item.classId=a.classId;item.id=[item.studentId,item.subjectId,item.year,item.semester].join(':');}
 if(b.collection==='positions'){
  const original=s.positions.find((row:any)=>row.id===item.id);
  if(original&&item._new===true)return reply({error:'Catatan lokasi atau izin sudah tersimpan. Gunakan Edit untuk memperbaruinya.'},409);
  if(original&&original.studentId!==item.studentId)
   return reply({error:'Santri pada riwayat lokasi atau izin tidak dapat diganti.'},admin?400:403);
  const name=account?.name||s.profiles[uid]?.name||role;
  const officer=original?{}:{recordedBy:uid,recorderName:name,recorderRole:role,approver:name};
  const {id,studentId,date,status,returnDate,detail}=item;
  for(const key of Object.keys(item))delete item[key];
  Object.assign(item,original||{},officer,{id,studentId,date,status,detail:detail.trim(),updatedBy:uid,
   returnDate:leaveStatuses.some(value=>value===status)?returnDate:''});
 }
 if(!admin&&['positions','violations'].includes(b.collection)&&s[b.collection].some((x:any)=>x.id===item.id&&x.studentId!==item.studentId))return reply({error:'Perubahan identitas santri pada catatan tidak diizinkan'},403);
 if(b.collection==='teachers'){
  const existing=s.teachers.find((teacher:any)=>teacher.id===item.id);
  if(existing)Object.assign(item,{...existing,...item});
  const error=teacherProfileError(item,validDate);
  if(error)return reply({error},400);
 }
 if(b.collection==='teachers'&&item.nip!==undefined){
  if(typeof item.nip!=='string'||item.nip.trim()&&!/^[a-z0-9_.-]{3,100}$/i.test(item.nip.trim()))return reply({error:'NIP pengajar tidak valid.'},400);
  item.nip=item.nip.trim();
  if(item.nip&&s.teachers.some((t:any)=>t.id!==item.id&&t.nip?.trim().toLowerCase()===item.nip.toLowerCase()))
   return reply({error:'NIP pengajar sudah digunakan.'},409);
  const nipLogin=item.nip.toLowerCase();
  if(nipLogin&&s.credentials.some((credential:{uid:string;username?:string})=>
    credential.username===nipLogin&&s.accounts.some((account:{userId:string;role:string;teacherId?:string;deletedAt?:string})=>
      account.userId===credential.uid&&account.role==='Pengajar'&&account.teacherId!==item.id&&!account.deletedAt)))
   return reply({error:'NIP bentrok dengan username pengajar lain.'},409);
 }
 const at=s[b.collection].findIndex((x:any)=>x.id===item.id);
 if(b.collection==='students'&&at<0&&(!/^[a-z0-9_.-]{3,100}$/i.test(item.id)||
    s.students.some((student:any)=>student.id.toLowerCase()===item.id.toLowerCase()||student.officialNisp?.toLowerCase()===item.id.toLowerCase())))
  return reply({error:'Gunakan NIS yang valid dan belum dipakai.'},400);
 if(b.collection==='students'&&at<0&&!item.password)return reply({error:'Password santri wajib diisi untuk akun baru.'},400);
 if(b.collection==='students'&&at>=0&&item._new)return reply({error:'NIM sudah terdaftar. Gunakan tombol Edit untuk memperbarui santri.'},400);
 if(b.collection==='subjects'&&(!Number.isFinite(item.kkm)||item.kkm<0||item.kkm>100))return reply({error:'KKM harus antara 0–100'},400);
 if(b.collection==='students'&&(item.username||item.password)){
  const studentAccounts=s.accounts.filter((a:any)=>a.role==='Santri'&&a.studentIds?.[0]===item.id);
  const account=studentAccounts.find((a:any)=>!a.deletedAt);
  if(!account&&studentAccounts.length){delete item.username;delete item.password;}
  if(item.password&&!item.username)item.username=s.credentials.find((c:any)=>c.uid===account?.userId)?.username||'user-'+crypto.randomUUID();
  const studentUid=account?.userId||'student:'+item.id;
  if(item.username){try{await setCredential(s,studentUid,String(item.username),item.password?String(item.password):undefined)}
  catch(error){return reply({error:(error as Error).message},400);}
  if(!account)s.accounts.push({id:crypto.randomUUID(),userId:studentUid,name:item.name,role:'Santri',studentIds:[item.id],classIds:[],createdAt:new Date().toISOString(),active:true});}
 }
 if(b.collection==='students'){
  const previous=s.students.find((row:any)=>row.id===item.id);
  const {guardianLoginPassword}=item;
  const guardianLoginUsername=item.guardianLoginStatus&&previous&&item.guardianLoginUsername===guardianLoginDisplay(s,previous).guardianLoginUsername
    ? undefined : item.guardianLoginUsername;
  if((guardianLoginUsername!==undefined&&typeof guardianLoginUsername!=='string')||
     (guardianLoginPassword!==undefined&&typeof guardianLoginPassword!=='string'))return reply({error:'Isian akun wali tidak valid.'},400);
  try {
   await syncGuardianBiodata(s,item,previous);
   if(guardianLoginUsername||guardianLoginPassword)
    await saveGuardianLogin(s,item,guardianLoginUsername||'',guardianLoginPassword||'');
  }catch(error){return reply({error:(error as Error).message},400);}
  delete item.guardianLoginUsername;
  delete item.guardianLoginPassword;
  delete item.guardianLoginStatus;
 }
 delete item.password;delete item._new;delete item.username;
 const before=at>=0?s[b.collection][at]:null;
 if(b.collection==='students'&&before){
  item.history=before.history||[];
  if(before.classId!==item.classId||before.room!==item.room)item.history=[...item.history,{date:new Date().toISOString(),classId:before.classId,room:before.room,newClassId:item.classId,newRoom:item.room}];
  for(const classroom of s.classes){
   if(classroom.leaderStudentId===item.id&&!isClassMember(item,classroom.id)) classroom.leaderStudentId='';
  }
 }
 if(b.collection==='students'){
  const fields=Object.keys(item).filter(key=>!['id','history','reportConduct'].includes(key)&&item[key]!==before?.[key]);
  s.lastChange={collection:'students',studentId:item.id,fields};
 }else
 s.lastChange=JSON.parse(JSON.stringify({collection:b.collection,before,after:item},(key,value)=>key==='photo'&&value?'[foto diperbarui]':value));
 if(at<0)s[b.collection].push(item);else s[b.collection][at]=item;
 }
 await save(db,s,row!.revision,uid,b.action||`Simpan ${b.collection}`);return reply({ok:true});
 }catch(e:any){return reply({error:e.message==='conflict'?'Data berubah. Muat ulang dan ulangi.':'Permintaan gagal. Periksa koneksi dan coba lagi.'},e.message==='conflict'?409:500);}
}
async function save(db:D1Database,s:any,revision:number,uid:string,action:string,target?:string){s.audit.unshift({id:crypto.randomUUID(),actor:uid,target,date:new Date().toISOString(),action,change:s.lastChange||null});delete s.lastChange;s.audit=s.audit.slice(0,2000);const r=await db.prepare('UPDATE pondok_state SET payload=?,revision=revision+1 WHERE id=1 AND revision=?').bind(JSON.stringify(s),revision).run();if(!r.meta.changes)throw Error('conflict');}

