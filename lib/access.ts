import { compare, hash, truncates } from 'bcryptjs';
import { accountCanSignIn, getAccount } from './roles';

const encoder = new TextEncoder();

export async function digest(value: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(value)));
  return [...bytes].map(x => x.toString(16).padStart(2, '0')).join('');
}

async function legacyPasswordHash(password: string, salt: string) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: encoder.encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256);
  return [...new Uint8Array(bits)].map(x => x.toString(16).padStart(2, '0')).join('');
}

export function equal(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

export function sessionToken(req: Request) {
  return (req.headers.get('cookie') || '').split(';').map(x => x.trim()).find(x => x.startsWith('simpon_session='))?.slice(15);
}

export async function identity(req: Request, state: any) {
  const token = sessionToken(req);
  const header = req.headers.get('oai-authenticated-user-id');
  const uid = token ? await sessionIdentity(token, state) : header;
  if (!uid) return null;
  const known = getAccount(state, uid);
  if (state.accounts?.some((a: any) => a.userId === uid && a.deletedAt && !a.purgedAt) ||
      (known && !accountCanSignIn(state, uid)) ||
      state.credentials?.some((c: any) => c.uid === uid && (c.disabled || c.temporaryUntil))) return null;
  if (req.headers.get('x-simpon-public') === '1' && known?.role === 'Admin') return null;
  return uid;
}

async function sessionIdentity(token: string, state: any) {
  if (token.length !== 72) return null;
  const hash = await digest(token);
  const session = state.sessions?.find((x: any) => x.hash === hash && x.expires > Date.now());
  if (!session) return null;
  const credential = state.credentials?.find((x: any) => x.uid === session.uid && !x.disabled && x.version === session.version);
  return credential && accountCanSignIn(state, session.uid) ? session.uid : null;
}

export function normalizeUsername(username: string) {
  const normalized = username.trim().toLowerCase();
  if (!/^[a-z0-9_.@+-]{3,100}$/.test(normalized)) throw Error('Username harus 3–100 karakter dengan huruf, angka atau simbol . _ @ + -');
  return normalized;
}

export function revokeSessions(state: any, uid: string) {
  state.sessions = (state.sessions || []).filter((x: any) => x.uid !== uid);
}

export async function verifyPassword(password: string, credential: any) {
  if (credential?.hash?.startsWith('$2')) return !truncates(password) && compare(password, credential.hash);
  const calculated = await legacyPasswordHash(password, credential?.salt || 'invalid-user');
  return equal(calculated, credential?.hash || '');
}

export async function upgradePassword(password: string, credential: any) {
  if (credential.hash.startsWith('$2') || truncates(password)) return;
  credential.hash = await hash(password, 10);
  delete credential.salt;
}

export async function setCredential(state: any, uid: string, username: string, password?: string) {
  username = normalizeUsername(username);
  state.credentials ??= [];
  if (state.credentials.some((x: any) => (x.username.toLowerCase() === username || x.email === username) && x.uid !== uid) ||
      state.accounts?.some((a:any)=>!a.deletedAt&&a.userId!==uid&&a.email===username)) throw Error('Username sudah digunakan.');
  let credential = state.credentials.find((x: any) => x.uid === uid);
  if (!credential && !password) throw Error('Password awal wajib diisi.');
  if (password && (password.length < 10 || truncates(password))) throw Error('Gunakan password minimal 10 karakter dan maksimal 72 byte.');
  if (!credential) {
    credential = { uid, version: 0 };
    state.credentials.push(credential);
  }
  credential.username = username;
  if (password) {
    credential.hash = await hash(password, 10);
    delete credential.salt;
    delete credential.temporaryUntil;
    delete credential.inviteHash;
    delete credential.inviteExpires;
    credential.version++;
    revokeSessions(state, uid);
  }
  return credential;
}
