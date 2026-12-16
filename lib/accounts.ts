import {validDate} from './operations';
import { digest, normalizeUsername, revokeSessions, setCredential } from './access';
import { getAccount, loginIdentity, platformLinkRoles, primaryRoles } from './roles';

const waliPrefix = 'wali+';
const platformRequestLifetime = 30 * 24 * 60 * 60 * 1000;

export function platformRequests(state: any, now = Date.now()) {
  const accountIds = new Set(state.accounts.filter((account: any) => !account.purgedAt).map((account: any) => account.userId));
  return (state.platformRequests || []).filter((row: any) =>
    row.id !== state.owner && !accountIds.has(row.id) && Date.parse(row.requestedAt) > now - platformRequestLifetime);
}
export const waliUsername = (nis: string) => normalizeUsername(waliPrefix + nis.trim());
export function loginEmail(value: unknown) {
  if (typeof value !== 'string') throw Error('Email login wajib diisi.');
  const email = value.trim().toLowerCase();
  if (!/^[a-z0-9_+-]+(?:\.[a-z0-9_+-]+)*@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email)||email.length>100)
    throw Error('Masukkan email yang valid.');
  return email;
}
async function issueTemporary(state:any, uid:string, username:string, password:string=crypto.randomUUID()) {
  const credential = await setCredential(state,uid,username,password);
  credential.temporaryUntil = Date.now()+72*3600000;
  return {username,password};
}
async function issueWali(state: any, uid: string, nis: string) {
  const temporary = await issueTemporary(state,uid,waliUsername(nis));
  return {...temporary,username:nis};
}
function editorId(account: any) {
  if (account.id || !account.userId) return account.id;
  if (account.role === 'PIC Keamanan') return 'security-' + account.userId;
  if (account.role === 'Pengajar') return 'teacher-' + account.userId;
  return account.id;
}
export function accountDirectory(state: any) {
  const people = [getAccount(state, state.owner), ...state.accounts.filter((a: any) => a.userId !== state.owner && !a.deletedAt)];
  return people.map((account: any) => {
    const credential = state.credentials.find((c: any) => c.uid === account.userId);
    const teacher = state.teachers.find((t: any) => t.id === account.teacherId);
    const student = account.role === 'Santri' && state.students.find((s: any) => s.id === account.studentIds?.[0]);
    return {
      ...account, id: editorId(account), email:account.staffGmail||account.email || credential?.email || (credential?.username.includes('@')?credential.username:''),
      emailConfigured:Boolean(account.email), emailVerifiedAt:account.emailVerifiedAt || '', lastLoginAt:credential?.lastLoginAt || '',
      status:account.registrationPending?'Pending':account.active===false||credential?.disabled?'Suspended':'Active',
      name: student?.name || teacher?.name || account.name,
      phone: account.phone || teacher?.phone || '', owner: account.userId === state.owner,
      username: account.role === 'Orang Tua' && credential?.username.startsWith(waliPrefix) ? credential.username.slice(waliPrefix.length) : credential?.username || '', active: account.active !== false && !credential?.disabled,
      loginIdentity: loginIdentity(state, account),
      login: credential?.hash ? 'Password' : credential?.inviteHash ? 'Undangan' : 'Platform',
      createdAt: account.createdAt || '',
    };
  });
}

function trimmed(value: unknown, max: number) {
  if (typeof value !== 'string' || value.trim().length > max) throw Error('Format atau panjang isian akun tidak valid.');
  return value.trim();
}

function masterIds(value: unknown, records: any[]) {
  if (!Array.isArray(value) || value.length > 100 || value.some(id => typeof id !== 'string' || !records.some(r => r.id === id))) {
    throw Error('Relasi data induk tidak valid.');
  }
  return [...new Set<string>(value)];
}

export function archivedAccounts(state: any) {
  return state.accounts.filter((account: any) => account.deletedAt && !account.purgedAt && account.userId !== state.owner)
    .map((account: any) => {
      const credential = state.credentials.find((row: any) => row.uid === account.userId);
      return {
        id: editorId(account), name: account.name, role: account.role, deletedAt: account.deletedAt,
        username: loginIdentity(state, account) || account.email || account.platformEmail ||
          credential?.username?.replace(/^wali\+/, '') || '',
      };
    }).sort((a: any, b: any) => b.deletedAt.localeCompare(a.deletedAt));
}

export async function updateAccount(state: any, actor: string, body: any, legacy = false) {
  let temporary;
  let platformEmail: string | undefined;
  let item = body.item || {};
  if (body.action === 'link_platform_account') {
    const request = platformRequests(state).find((row: any) => row.id === item.platformRequestId);
    if (legacy || !request || body.id || !platformLinkRoles.includes(item.role))
      throw Error('Permintaan tautan akun atau peran tidak valid.');
    if(request.email && accountDirectory(state).some((account: any) => account.email === request.email || account.platformEmail === request.email))
      throw Error('Email ini sudah memiliki akun Si PESAT. Gunakan akun yang terdaftar.');
    platformEmail = request.email;
    item = { ...item, id: crypto.randomUUID(), userId: request.id };
    legacy = true;
  }
  const id = legacy ? item.id : body.id;
  if (legacy && (typeof id !== 'string' || !id.trim() || id.length > 160)) throw Error('ID akun tidak valid.');
  const targets = id ? state.accounts.filter((a: any) => !a.purgedAt && editorId(a) === id) : [];
  if (targets.length > 1) throw Error('ID akun ganda. Periksa data akun.');
  if (body.action === 'account_purge') {
    const archived = !legacy && targets[0]?.deletedAt && targets[0];
    if (!archived || archived.userId === state.owner || archived.userId === actor)
      throw Error('Akun terarsip tidak ditemukan atau dilindungi.');
    if (body.confirmation !== 'HAPUS') throw Error('Ketik HAPUS untuk mengonfirmasi.');
    const uid = archived.userId;
    const credential = state.credentials.find((row: any) => row.uid === uid);
    const emails = new Set([archived.email, archived.platformEmail, credential?.email, credential?.username]
      .filter((email: unknown): email is string => typeof email === 'string' && email.includes('@'))
      .map(email => email.toLowerCase()));

    // Preserve only the reference required by past movement records.
    const isHistoricalActor = state.positionEvents?.some((event: any) => event.actorId === uid);
    const index = state.accounts.indexOf(archived);
    if (isHistoricalActor) {
      state.accounts[index] = { id, userId: uid, role: archived.role, active: false,
        deletedAt: archived.deletedAt, purgedAt: new Date().toISOString() };
    } else state.accounts.splice(index, 1);
    state.credentials = state.credentials.filter((row: any) => row.uid !== uid);
    revokeSessions(state, uid);
    if (state.profiles) delete state.profiles[uid];
    if (state.platformRequests) state.platformRequests = state.platformRequests.filter((row: any) => row.id !== uid);
    const lifecycle = state.authLifecycle;
    if (lifecycle) {
      lifecycle.challenges = (lifecycle.challenges || []).filter((row: any) => row.uid !== uid);
      lifecycle.grants = (lifecycle.grants || []).filter((row: any) => row.delegatedBy !== uid && !emails.has(row.email));
      lifecycle.guardianChallenges = (lifecycle.guardianChallenges || []).filter((row: any) => !emails.has(row.email));
      for (const email of emails) {
        const key = await digest('guardian:' + email);
        if (lifecycle.limits) {
          delete lifecycle.limits[key];
          delete lifecycle.limits[key + ':hour'];
        }
      }
    }
    return 'Hapus permanen akun ' + id;
  }
  if (body.action === 'account_restore') {
    const archived = !legacy && targets[0]?.deletedAt && targets[0];
    if (!archived || archived.userId === state.owner || archived.userId === actor)
      throw Error('Akun terarsip tidak ditemukan atau dilindungi.');
    const same = (a: unknown, b: unknown) => typeof a === 'string' && a !== '' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
    const identities = accountDirectory(state);
    if (identities.some((account: any) => account.userId === archived.userId ||
      [archived.email, archived.platformEmail].some(email => same(email, account.email) || same(email, account.platformEmail)) ||
      (account.role === archived.role && (
        (archived.role === 'Pengajar' && archived.teacherId && account.teacherId === archived.teacherId) ||
        (archived.role === 'Santri' && archived.studentIds?.[0] && account.studentIds?.includes(archived.studentIds[0])) ||
        (archived.role === 'PIC Keamanan' && same(archived.nik, account.nik))
      )))) throw Error('Identitas ini sudah dipakai akun lain. Periksa akun yang terdaftar sebelum memulihkan.');
    archived.id = id;
    delete archived.deletedAt;
    archived.active = false;
    revokeSessions(state, archived.userId);
    return 'Pulihkan akun ' + id;
  }
  const existing = targets[0]?.deletedAt ? undefined : targets[0];
  if (existing && !existing.id) existing.id = id;
  if (legacy && !existing && state.accounts.some((a: any) => a.id === id)) throw Error('ID akun telah diarsipkan.');
  if (body.action === 'account_reset' || body.action === 'account_status' || body.action === 'account_delete') {
    if (!existing) throw Error('Akun tidak ditemukan.');
    if (existing.userId === actor || existing.userId === state.owner) throw Error('Akun sendiri atau pemilik sistem dilindungi.');
    if (body.action === 'account_reset') {
      const credential = state.credentials.find((c: any) => c.uid === existing.userId);
      if(existing.registrationPending)throw Error('Verifikasi dan setujui akun dahulu.');
      if(existing.role==='Orang Tua'&&existing.studentGuardianLogin&&credential?.username){
        const temporary=await issueTemporary(state,existing.userId,credential.username);
        existing.studentBirthPassword=false;
        return {action:'Reset password wali '+id,temporary:{...temporary,username:credential.username.replace(/^wali\+/, '')}};
      }
      if(existing.role==='Orang Tua'&&existing.guardianNik){
        const temporary=await issueTemporary(state,existing.userId,waliUsername(existing.guardianNik));
        return {action:'Reset password wali '+id,temporary:{...temporary,username:existing.guardianNik}};
      }
      if(existing.staffGmail&&credential?.username){
        return {action:'Reset password staf '+id,temporary:await issueTemporary(state,existing.userId,credential.username)};
      }
      if((existing.role==='PIC Keamanan'||(existing.role==='Pengajar'&&!body.password))&&credential?.username){
        const temporary=await issueTemporary(state,existing.userId,credential.username);
        const identifier=loginIdentity(state,existing);
        if(credential.username.startsWith('user-')&&identifier)temporary.username=identifier;
        return {action:'Reset password akun '+id,temporary};
      }
      if(existing.emailVerifiedAt&&credential?.username){
        return {action:'Reset password akun '+id,temporary:await issueTemporary(state,existing.userId,credential.username)};
      }
      if (existing.role === 'Orang Tua') {
        const student = state.students.find((s: any) => s.id === existing.studentIds?.[0]);
        if (!student) throw Error('Santri utama tidak ditemukan.');
        return { action: 'Reset password wali ' + id, temporary: await issueWali(state, existing.userId, student.id) };
      }
      if(credential?.username.includes('@')&&existing.role!=='Santri'){
        return {action:'Reset password akun '+id,temporary:await issueTemporary(state,existing.userId,credential.username)};
      }
      if (!credential?.username || typeof body.password !== 'string' || !body.password) throw Error('Username dan password baru wajib diisi.');
      await setCredential(state, existing.userId, credential.username, body.password);
      return 'Reset password akun ' + id;
    }
    if (body.action === 'account_status' && typeof body.active !== 'boolean') throw Error('Status akun tidak valid.');
    if(body.action==='account_status'&&body.active&&existing.registrationPending){
      if(!existing.emailVerifiedAt)throw Error('Email harus diverifikasi sebelum mengaktifkan akun.');
      if(existing.role==='Pengajar'){
        if(!state.teachers.some((teacher:any)=>teacher.id===existing.teacherId))
          throw Error('Edit akun dan tautkan data pengajar sebelum menyetujui.');
        if(state.accounts.some((a:any)=>a!==existing&&!a.deletedAt&&a.role==='Pengajar'&&a.teacherId===existing.teacherId))
          throw Error('Data pengajar sudah ditautkan ke akun lain.');
      }
      if(existing.role==='Orang Tua'&&(!existing.studentIds?.length||
        existing.studentIds.some((id:string)=>!state.students.some((s:any)=>s.id===id))))
        throw Error('Edit akun dan tautkan data santri sebelum menyetujui.');
      existing.registrationPending=false;
    }
    delete existing.emailActivation;
    existing.active = body.action === 'account_status' && body.active;
    if (existing.active) {
      if (existing.role === 'Pengajar' && !state.teachers.some((t: any) => t.id === existing.teacherId))
        throw Error('Pulihkan atau tautkan data pengajar sebelum mengaktifkan akun.');
      if (existing.role === 'Orang Tua' && (!existing.studentIds?.length ||
          existing.studentIds.some((id: string) => !state.students.some((row: any) => row.id === id))))
        throw Error('Pulihkan atau tautkan data santri sebelum mengaktifkan akun.');
      if (existing.role === 'Santri' && !state.students.some((s: any) => s.id === existing.studentIds?.[0])) throw Error('Pulihkan data santri sebelum mengaktifkan akun.');
      const credential = state.credentials.find((c: any) => c.uid === existing.userId);
      if (credential) credential.disabled = false;
    }
    if (body.action === 'account_delete') existing.deletedAt = new Date().toISOString();
    revokeSessions(state, existing.userId);
    return (body.action === 'account_delete' ? 'Arsipkan' : existing.active ? 'Aktifkan' : 'Nonaktifkan') + ' akun ' + id;
  }
  if (id && !existing && !legacy) throw Error('Akun tidak ditemukan.');
  if (existing?.userId === state.owner) throw Error('Akun pemilik sistem dilindungi.');
  const role = item.role;
  if (!primaryRoles.includes(role)) throw Error('Role tidak valid.');
  if (existing?.userId === actor && role !== existing.role) throw Error('Anda tidak dapat mengubah role sendiri.');
  if (existing && existing.role !== role && [existing.role,role].includes('Orang Tua') && !existing.emailVerifiedAt) throw Error('Buat akun wali secara terpisah untuk mengubah jenis akses.');
  const studentIds = ['Santri','Orang Tua'].includes(role) ? masterIds(item.studentIds, state.students) : [];
  if (role === 'Orang Tua' && !studentIds.length) throw Error('Pilih minimal satu santri untuk orang tua.');
  if (role === 'Santri' && studentIds.length !== 1) throw Error('Pilih tepat satu santri.');
  const classIds = ['Pengajar','Wali Kelas','Ketua Kamar'].includes(role) ? masterIds(item.classIds || [], state.classes) : [];
  const teacher = role === 'Pengajar' ? state.teachers.find((t: any) => t.id === item.teacherId) : undefined;
  if (role === 'Pengajar' && !teacher) throw Error('Pilih data induk pengajar.');
  const student = role === 'Santri' ? state.students.find((s: any) => s.id === studentIds[0]) : null;
  const requestedNik=trimmed(item.nik ?? existing?.nik ?? '',100);
  const security=role==='PIC Keamanan'?state.securityStaff?.find((entry:import('./security-directory').SecurityStaff)=>
    entry.nik.toLowerCase()===requestedNik.toLowerCase()):undefined;
  if(existing?.role==='PIC Keamanan'&&state.securityStaff?.some((entry:import('./security-directory').SecurityStaff)=>
    entry.nik.toLowerCase()===existing.nik?.toLowerCase())&&(role!=='PIC Keamanan'||requestedNik.toLowerCase()!==existing.nik?.toLowerCase()))
    throw Error('Identitas akun petugas tertaut bersifat tetap.');
  const name = student?.name || teacher?.name || security?.name || trimmed(item.name, 120);
  if (!name) throw Error('Nama lengkap wajib diisi.');
  const userId = existing?.userId || (legacy ? trimmed(item.userId, 160) : student ? 'student:' + student.id : 'account:' + crypto.randomUUID());
  if (!userId || userId === state.owner || (existing && legacy && item.userId !== existing.userId) ||
      (!existing && state.accounts.some((a: any) => a.userId === userId && !a.purgedAt))) throw Error('Identitas akun sudah digunakan atau dilindungi.');
  if (state.accounts.some((a: any) => a !== existing && !a.deletedAt &&
      ((student && a.role === 'Santri' && a.studentIds?.includes(student.id)) ||
       (teacher && a.role === 'Pengajar' && a.teacherId === teacher.id)))) throw Error('Data induk sudah memiliki akun.');
  if (existing && role === 'Santri' && existing.role !== 'Santri') throw Error('Buat akun santri dari data induk.');
  if (existing?.role === 'Santri' && (role !== 'Santri' || existing.studentIds[0] !== studentIds[0])) {
    throw Error('Identitas akun santri bersifat tetap.');
  }
  const nik = role === 'PIC Keamanan' ? (security?.nik||requestedNik) : '';
  if (nik && !/^[a-z0-9_.-]{3,100}$/i.test(nik)) throw Error('NIK keamanan tidak valid.');
  if (nik && state.accounts.some((a: any) => a !== existing && !a.deletedAt && a.role === role && a.nik?.toLowerCase() === nik.toLowerCase()))
    throw Error('NIK keamanan sudah digunakan.');
  if (nik && (state.credentials.some((c:any)=>c.uid!==userId && c.username?.toLowerCase()===nik.toLowerCase()) ||
      state.securityStaff?.some((r:any)=>r!==security && r.nick?.toLowerCase()===nik.toLowerCase())))
    throw Error('NIK bentrok dengan username lain.');
  const guardianNik=role==='Orang Tua'?trimmed(item.guardianNik??existing?.guardianNik??'',16):'';
  const guardianBirth=role==='Orang Tua'?trimmed(item.guardianBirth??existing?.guardianBirth??'',10):'';
  if(guardianNik||guardianBirth||(role==='Orang Tua'&&existing?.guardianNik)){
    if(!/^\d{16}$/.test(guardianNik)||!validDate(guardianBirth)||guardianBirth>new Date().toISOString().slice(0,10))
      throw Error('NIK wali harus 16 digit dan tanggal lahir wali harus valid.');
    if(state.accounts.some((entry:typeof existing)=>entry&&entry!==existing&&!entry.deletedAt&&entry.guardianNik===guardianNik))
      throw Error('NIK wali sudah dipakai akun lain.');
  }
  const staff=['Admin','Pengajar','PIC Keamanan'].includes(role);
  const staffGmail=staff&&(item.staffGmail||existing?.staffGmail)?loginEmail(item.staffGmail||existing?.staffGmail):'';
  if(staffGmail){
    if(!staffGmail.endsWith('@gmail.com'))throw Error('Gunakan alamat Gmail terdaftar untuk akun staf.');
    if(state.credentials.some((entry:{uid:string;username?:string;email?:string})=>entry.uid!==userId&&
      (entry.username===staffGmail||entry.email===staffGmail))||state.accounts.some((entry:typeof existing)=>entry&&entry!==existing&&!entry.deletedAt&&
      (entry.email===staffGmail||entry.staffGmail===staffGmail)))throw Error('Gmail sudah digunakan akun lain.');
  }
  const suppliedNickname=role==='PIC Keamanan'?(item.securityNickname||item.staffUsername):item.teacherNickname;
  const nickname=(typeof suppliedNickname==='string'&&suppliedNickname.trim())||security?.nick||'';
  if(existing?.studentGuardianLogin && (role !== 'Orang Tua' || studentIds.length !== 1 ||
      studentIds[0] !== existing.studentIds?.[0] || guardianNik !== (existing.guardianNik || '')))
    throw Error('Akun dari Data Santri hanya berlaku untuk peran dan santri yang sudah tertaut.');
  if(existing?.studentGuardianLogin){
    // Data Santri owns credentials for this account.
  }else if(!legacy&&guardianNik){
    const credential=state.credentials.find((entry:{uid:string})=>entry.uid===userId);
    const username=waliUsername(guardianNik);
    if(!credential?.hash||!existing?.guardianNik){
      const initial=guardianBirth.split('-').reverse().join('/');
      temporary={...await issueTemporary(state,userId,username,initial),username:guardianNik};
    }else if(credential.username!==username){
      await setCredential(state,userId,username);
      revokeSessions(state,userId);
    }
  }else if(!legacy&&staffGmail){
    const username=normalizeUsername(typeof item.staffUsername==='string'&&item.staffUsername.trim()?item.staffUsername:nickname);
    if(!/^[a-z0-9_.-]{3,100}$/.test(username)||username.startsWith('user-'))throw Error('Masukkan username staf yang valid.');
    if(state.teachers.some((entry:{id:string;nip?:string})=>entry.id!==teacher?.id&&entry.nip?.toLowerCase()===username)||
      state.accounts.some((entry:typeof existing)=>entry&&entry!==existing&&!entry.deletedAt&&entry.nik?.toLowerCase()===username)||
      (role==='PIC Keamanan'&&state.securityStaff?.some((entry:import('./security-directory').SecurityStaff)=>entry.id!==security?.id&&
       (entry.nick===username||entry.nik.toLowerCase()===username))))throw Error('Username bentrok dengan identitas staf lain.');
    const credential=state.credentials.find((entry:{uid:string})=>entry.uid===userId);
    if(!credential?.hash)temporary=await issueTemporary(state,userId,username);
    else if(credential.username!==username){await setCredential(state,userId,username);revokeSessions(state,userId);}
    const current=state.credentials.find((entry:{uid:string})=>entry.uid===userId);
    if(current)current.email=staffGmail;
    if(security)security.nick=username;
  } else if (!legacy && ((['Pengajar','PIC Keamanan'].includes(role)&&nickname)||security)) {
    if (existing?.registrationPending) throw Error('Selesaikan aktivasi akun terlebih dahulu.');
    const username = normalizeUsername(nickname);
    if (!/^[a-z0-9_.-]{3,100}$/.test(username)||username.startsWith('user-')) throw Error('NICK tidak valid.');
    if (role==='Pengajar' && state.teachers.some((other: {id:string;nip?:string}) => other.id !== teacher?.id && other.nip?.trim().toLowerCase() === username))
      throw Error('Username bentrok dengan NIP pengajar lain.');
    if(role==='PIC Keamanan'&&(state.securityStaff?.some((entry:import('./security-directory').SecurityStaff)=>entry.id!==security?.id&&
      (entry.nick===username||entry.nik.toLowerCase()===username))||
      state.accounts.some((entry:typeof existing)=>entry&&entry!==existing&&!entry.deletedAt&&entry.role==='PIC Keamanan'&&entry.nik?.toLowerCase()===username)))
      throw Error('NICK bentrok dengan identitas keamanan lain.');
    if(security)security.nick=username;
    const credential = state.credentials.find((c: any) => c.uid === userId);
    if (!credential?.hash) temporary = await issueTemporary(state, userId, username);
    else if (credential.username !== username) {
      const previousUsername = credential.username;
      const updated = await setCredential(state, userId, username);
      if (!updated.email && previousUsername?.includes('@')) updated.email = previousUsername;
      revokeSessions(state, userId);
    }
  } else if (['Pengajar','PIC Keamanan'].includes(role) && !legacy && !existing?.email && !item.loginEmail && !item.username?.trim()) {
    const identifier = role === 'Pengajar' ? teacher?.nip : nik;
    if (!state.credentials.some((c: any) => c.uid === userId && c.hash)) {
      if (!identifier) throw Error(role === 'Pengajar' ? 'Isi NIP pada Data Pengajar terlebih dahulu.' : 'NIK keamanan wajib diisi.');
      temporary = await issueTemporary(state, userId, 'user-' + crypto.randomUUID());
      temporary.username = identifier;
    }
  } else if (!legacy && existing?.email) {
    if (typeof item.username==='string'&&item.username.trim()){
      const username=normalizeUsername(item.username);
      if(username.startsWith(waliPrefix)&&role!=='Orang Tua')throw Error('Username tidak valid.');
      const credential=state.credentials.find((c:any)=>c.uid===userId);
      if(credential&&credential.username!==username){await setCredential(state,userId,username);revokeSessions(state,userId);}
    }
  } else if (!legacy && role === 'Orang Tua') {
    const credential = state.credentials.find((c: any) => c.uid === userId);
    const username = waliUsername(studentIds[0]);
    if (!credential?.hash || credential.username !== username || existing?.role !== role) {
      temporary = await issueWali(state, userId, studentIds[0]);
    }
  } else if (!legacy && item.loginEmail!==undefined && role!=='Santri') {
    const username=loginEmail(item.loginEmail);
    const credential=state.credentials.find((c:any)=>c.uid===userId);
    if(!credential?.hash||credential.username!==username)temporary=await issueTemporary(state,userId,username);
  } else if (!legacy) {
    if (typeof item.username !== 'string' || (item.password !== undefined && typeof item.password !== 'string')) throw Error('Kredensial tidak valid.');
    if (item.username.trim() || !existing) {
      const username = normalizeUsername(item.username);
      const credential = state.credentials.find((c: any) => c.uid === userId);
      if (!credential?.hash && !item.password) throw Error('Password awal wajib diisi.');
      await setCredential(state, userId, username, item.password || undefined);
    }
  }
  const account = {
    id: existing?.id || (legacy ? item.id : crypto.randomUUID()), userId, role, name, studentIds, classIds,
    ...(platformEmail ? { platformEmail } : {}), guardianNik,guardianBirth,staffGmail,
    ...(staffGmail?{email:staffGmail,...(existing?.email!==staffGmail?{emailVerifiedAt:''}:{})}:{}), teacherId: teacher?.id || '', nik, phone: security?.phone ?? trimmed(item.phone ?? existing?.phone ?? '', 40),
    responsibility: security?.responsibility ?? trimmed(item.responsibility ?? existing?.responsibility ?? '', 120),
    relation: role === 'Orang Tua' ? trimmed(item.relation ?? existing?.relation ?? '', 60) : '',
    canInviteOwnRole: ['Pengajar','PIC Keamanan'].includes(role) &&
      (item.canInviteOwnRole === true || (item.canInviteOwnRole === undefined && existing?.role === role && existing?.canInviteOwnRole === true)),
    active: existing?.active !== false, createdAt: existing ? existing.createdAt : new Date().toISOString(),
  };
  if (existing) {
    if (existing.role !== role || existing.teacherId !== account.teacherId ||
        JSON.stringify(existing.studentIds) !== JSON.stringify(studentIds) ||
        JSON.stringify(existing.classIds) !== JSON.stringify(classIds)) {
      delete existing.emailActivation;
      revokeSessions(state, userId);
    }
    Object.assign(existing, account);
  } else {
    const priorActor = state.accounts.findIndex((row: any) => row.userId === userId && row.purgedAt);
    if (priorActor >= 0) state.accounts[priorActor] = account;
    else state.accounts.push(account);
  }
  if (body.action === 'link_platform_account') state.platformRequests = platformRequests(state);
  return { action: (existing ? 'Perbarui' : 'Tambah') + ' akun ' + account.id, temporary };
}
