import { revokeSessions, setCredential } from './access';
import { waliUsername } from './accounts';
import { validDate } from './operations';

type GuardianStudent = { id: string; name: string; nik?: string; birth?: string; guardian?: string; officialNisp?:string };
type GuardianAccount = {
  id: string; userId: string; role: string; studentIds?: string[]; deletedAt?: string;
  studentGuardianLogin?: boolean; studentBirthPassword?: boolean;
};
type GuardianState = {
  students: GuardianStudent[]; accounts: GuardianAccount[];
  credentials: {uid: string; username?: string; hash?: string; email?: string}[];
} & Parameters<typeof setCredential>[0];

function studentNisp(student:GuardianStudent) {
  return /^putr[ai]-temp-/.test(student.id) ? student.officialNisp || '' : student.id;
}

function related(state: GuardianState, student: GuardianStudent) {
  return state.accounts.filter(account => account.role === 'Orang Tua' && account.studentIds?.includes(student.id));
}

function birthday(student: GuardianStudent) {
  return validDate(student.birth) && student.birth! <= new Date().toISOString().slice(0, 10)
    ? student.birth!.split('-').reverse().join('/') : '';
}

export function formatGuardianBirthPassword(password: string) {
  return /^\d{8}$/.test(password) ? [password.slice(0, 2), password.slice(2, 4), password.slice(4)].join('/') : password;
}

function singleGuardian(accounts: GuardianAccount[]) {
  return accounts.length === 1 && !accounts[0].deletedAt && accounts[0].studentIds?.length === 1 ? accounts[0] : undefined;
}

export function guardianLoginDisplay(state: GuardianState, student: GuardianStudent) {
  const accounts = related(state, student);
  const account = singleGuardian(accounts);
  const credential = account && state.credentials.find(entry => entry.uid === account.userId);
  const usesLegacyNik = account?.studentGuardianLogin && student.nik && credential?.username === waliUsername(student.nik);
  return {
    guardianLoginUsername: usesLegacyNik ? studentNisp(student) : credential?.username?.replace(/^wali\+/, '') || studentNisp(student),
    guardianLoginStatus: !account && accounts.length ? 'Kelola di Manajemen Akun' :
      account?.studentBirthPassword ? 'Tanggal lahir santri' : credential?.hash ? 'Tersimpan' :
      birthday(student) && studentNisp(student) ? 'Bawaan tanggal lahir' : 'Belum diatur',
  };
}

export async function saveGuardianLogin(state: GuardianState, student: GuardianStudent, username: string, password: string) {
  const account = singleGuardian(related(state, student));
  if (!account && related(state, student).length) throw Error('Periksa akun wali terkait di Manajemen Akun.');
  const uid = account?.userId || 'wali-santri:' + crypto.randomUUID();
  const old = state.credentials.find(entry => entry.uid === uid);
  const name = username.trim().toLowerCase();
  if (name && (!/^[a-z0-9_.-]{3,95}$/.test(name) || state.students.some(row => row.id !== student.id && studentNisp(row).toLowerCase() === name)))
    throw Error('Username tidak valid atau sudah dipakai sebagai NISP santri lain.');
  const nisp=studentNisp(student);
  if(!name&&!old?.username&&!nisp)throw Error('Isi NISP atau username wali terlebih dahulu.');
  const login = name ? waliUsername(name) : old?.username || waliUsername(nisp);
  const initial = !password && !old?.hash;
  const secret = initial ? birthday(student) : password;
  if (initial && !secret) throw Error('Isi tanggal lahir santri atau masukkan password wali.');
  const renamed = old?.username !== login;
  const credential = await setCredential(state, uid, login, secret || undefined);
  if (renamed && !secret) revokeSessions(state, uid);
  if (account) {
    account.studentGuardianLogin = true;
    if (secret) account.studentBirthPassword = initial;
  } else {
    state.accounts.push({ id: crypto.randomUUID(), userId: uid, role: 'Orang Tua',
      name: student.guardian || 'Wali ' + student.name, active: true, createdAt: new Date().toISOString(),
      classIds: [], studentIds: [student.id], studentGuardianLogin: true, studentBirthPassword: initial });
  }
  return credential;
}

export function legacyGuardianLogin(state: GuardianState, nisp: string) {
  const student = state.students.find(row => row.id.toLowerCase() === nisp);
  if (!student?.nik || student.nik === nisp) return undefined;
  const account = singleGuardian(related(state, student));
  if (!account?.studentGuardianLogin) return undefined;
  return state.credentials.find(entry => entry.uid === account.userId && entry.username === waliUsername(student.nik!));
}

export function isOldGuardianNik(state: GuardianState, uid: string, input: string) {
  const account = state.accounts.find(entry => entry.userId === uid && !entry.deletedAt);
  return Boolean(account?.studentGuardianLogin && account.studentIds?.length === 1 &&
    state.students.some(row => row.id === account.studentIds?.[0] && row.nik === input && row.id.toLowerCase() !== input));
}

export async function provisionGuardianLogin(state: GuardianState, username: string, password: string) {
  if (!/^[a-z0-9_.-]{3,95}$/.test(username) || !/^\d{8}$/.test(password)) return undefined;
  const matches = state.students.filter(student => studentNisp(student).toLowerCase() === username);
  if (matches.length !== 1 || related(state, matches[0]).length ||
      state.credentials.some(credential => credential.username === waliUsername(username)) ||
      !birthday(matches[0]) || birthday(matches[0]) !== formatGuardianBirthPassword(password)) return undefined;
  return saveGuardianLogin(state, matches[0], '', '');
}

export async function syncGuardianBiodata(state: GuardianState, student: GuardianStudent, previous?: GuardianStudent) {
  if (!previous || student.birth === previous.birth) return;
  const account = singleGuardian(related(state, student));
  if (!account?.studentGuardianLogin) return;
  const credential = state.credentials.find(entry => entry.uid === account.userId);
  if (!credential?.username) return;
  const login = credential.username;
  const password = account.studentBirthPassword && student.birth !== previous.birth ? birthday(student) : undefined;
  if (password === '') throw Error('Tanggal lahir dipakai untuk login wali. Atur password lain sebelum mengosongkannya.');
  if (password) {
    await setCredential(state, account.userId, login, password);
    revokeSessions(state, account.userId);
  }
}
