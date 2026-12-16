import { formatGuardianBirthPassword, isOldGuardianNik, legacyGuardianLogin, provisionGuardianLogin } from '../../../lib/student-guardian-login';
import { env, hostingerRequest, isHostingerOrigin } from '../../../lib/hostinger-runtime';
import { readPondokState, writePondokState } from '../../../db/pondok-state';
import { canSendAccountMail, sendAccountMail, type AccountMail } from '../../../lib/account-mail';
import { auditAccount as audit, lifecycleActions, updateLifecycle } from '../../../lib/account-lifecycle';
import { identity, digest, setCredential, sessionToken, upgradePassword, verifyPassword } from '../../../lib/access';
import { waliUsername } from '../../../lib/accounts';
import { accountCanSignIn, dashboardPath, getAccount, identityPortals, loginIdentity } from '../../../lib/roles';

export const dynamic = 'force-dynamic';
const reply = (data: unknown, status = 200, cookie?: string) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...(cookie ? { 'Set-Cookie': cookie } : {}) } });

export async function POST(req: Request) {
  req = hostingerRequest(req);
  if (!isHostingerOrigin(req)) return reply({ error: 'Origin tidak diizinkan' }, 403);
  let body;
  try {
    const raw = await req.text();
    if (raw.length > 16384) return reply({ error: 'Permintaan terlalu besar' }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw Error();
  } catch {
    return reply({ error: 'Permintaan tidak valid' }, 400);
  }
  if(body.action==='forgot_password'||body.action==='reset_password')
    return reply({error:'Silakan hubungi pihak pondok untuk bantuan pemulihan akun.'},410);

  try {
    for (let retry = 0; retry < 3; retry++) {
      const row = await readPondokState();
      if (!row) return reply({ error: 'Sistem belum disiapkan admin' }, 503);
      const state = JSON.parse(row.payload);
      state.credentials ??= [];
      state.sessions ??= [];
      let cookie = '';
      let mail: AccountMail|undefined;
      let result: Record<string, unknown> = { ok: true };
      let status = 200;

      if(lifecycleActions.includes(body.action)){
        try {
          const outcome=await updateLifecycle(state,body,await identity(req,state),req.headers.get('cf-connecting-ip')||'unknown',canSendAccountMail(env));
          result=outcome.result;status=outcome.status||200;mail=outcome.mail;
          if(!outcome.changed)return reply(result,status);
        }catch(error){return reply({error:(error as Error).message},400);}
      } else if (body.action === 'logout') {
        const token = sessionToken(req);
        if (!token) return reply(result, 200, 'simpon_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure');
        const hash = await digest(token);
        const session = state.sessions?.find((x: any) => x.hash === hash);
        state.sessions = (state.sessions || []).filter((x: any) => x.hash !== hash);
        if (session) audit(state, session.uid, 'Keluar dari SIM-PON');
        cookie = 'simpon_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax; Secure';
      } else if (body.action === 'setup') {
        if (typeof body.token !== 'string' || body.token.length !== 72) return reply({ error: 'Tautan pengaturan tidak valid' }, 403);
        const hash = await digest(body.token);
        const credential = state.credentials?.find((x: any) => x.inviteHash === hash && x.inviteExpires > Date.now() && !x.disabled);
        if (!credential || !accountCanSignIn(state, credential.uid)) return reply({ error: 'Tautan pengaturan tidak valid atau kedaluwarsa' }, 403);
        if (typeof body.password !== 'string' || !body.password) return reply({ error: 'Password wajib diisi' }, 400);
        try { await setCredential(state, credential.uid, credential.username, body.password); }
        catch (error) { return reply({ error: (error as Error).message }, 400); }
        audit(state, credential.uid, 'Aktivasi akun');
      } else {
        if (body.action && body.action !== 'login') return reply({ error: 'Tindakan tidak dikenal' }, 400);
        if (typeof body.username !== 'string' || typeof body.password !== 'string' ||
            body.username.length > 100 || body.password.length > 200) return reply({ error: 'Kredensial tidak valid' }, 400);
        const input = body.username.trim().toLowerCase();
        const wali = body.portal === 'wali';
        const adminPortal = body.portal === 'admin';
        const portalRole = Object.hasOwn(identityPortals, body.portal) ? identityPortals[body.portal as keyof typeof identityPortals] : undefined;
        let username = input;
        if (wali && !input.includes('@')) {
          try { username = waliUsername(input); }
          catch { return reply({ error: 'Format username tidak valid.' }, 400); }
        }
        const isWali = (c: any) => getAccount(state, c?.uid)?.role === 'Orang Tua';
        const isNikWali=(c: Parameters<typeof isWali>[0])=>Boolean(getAccount(state,c?.uid)?.guardianNik);
        const now = Date.now();
        const key = await digest(portalRole ? portalRole + ":" + username : username);
        const source = req.headers.get('cf-connecting-ip');
        const sourceKey = source ? await digest('ip:' + source) : null;
        state.loginAttempts = Object.fromEntries(Object.entries(state.loginAttempts || {}).filter(([, value]: any) => value.until > now));
        const attempts = state.loginAttempts[key];
        if ((attempts?.count || 0) >= 8 || (sourceKey && state.loginAttempts[sourceKey]?.count >= 40) ||
            (!attempts && Object.keys(state.loginAttempts).length >= 8000)) {
          return reply({ error: 'Terlalu banyak percobaan. Coba lagi dalam 15 menit.' }, 429);
        }
        let credential = portalRole
          ? (() => {
              const matches = state.credentials.filter((candidate: any) => {
                const account = getAccount(state, candidate.uid);
                return account?.role === portalRole && (loginIdentity(state, account).trim().toLowerCase() === input ||
                  (['Pengajar','PIC Keamanan'].includes(account.role) && candidate.username === input) ||
                  (input.includes('@') && (candidate.username === input || candidate.email === input)));
              });
              return matches.length === 1 && input ? matches[0] : undefined;
            })()
          : wali
          ? state.credentials?.find((x: any) => x.username === username && isWali(x)) ||
            state.credentials?.find((x: any) => (x.username === input || x.email === input) && !input.startsWith('wali+') && isWali(x) && !isNikWali(x))
          : state.credentials?.find((x: any) => (x.username === input || x.email === input) && !isNikWali(x) && !(input.startsWith('wali+') && isWali(x)) &&
            (!adminPortal || getAccount(state, x.uid)?.role === 'Admin'));
        let retiredNik = false;
        if (wali && credential) {
          const students = state.students.filter((student:{id:string}) => student.id.toLowerCase() === input);
          const account = getAccount(state, credential.uid);
          const linkedIds = account?.studentIds || [];
          retiredNik = isOldGuardianNik(state, credential.uid, input);
          if (retiredNik || students.length > 1 || (students.length === 1 && !linkedIds.includes(students[0].id))) credential = undefined;
        }
        const legacy = wali && !credential && !retiredNik && !state.credentials.some((entry:any)=>entry.username===username)
          ? legacyGuardianLogin(state,input) : undefined;
        credential ??= legacy;
        const provisioned = wali && !credential ? await provisionGuardianLogin(state, input, body.password) : undefined;
        credential ??= provisioned;
        const password = wali && getAccount(state, credential?.uid)?.studentBirthPassword
          ? formatGuardianBirthPassword(body.password) : body.password;
        const verified = Boolean(provisioned) || await verifyPassword(password, credential);
        if (!verified || (credential.temporaryUntil && credential.temporaryUntil <= now) || credential.disabled || !accountCanSignIn(state, credential.uid)) {
          state.loginAttempts[key] = { count: (attempts?.count || 0) + 1, until: attempts?.until || now + 900000 };
          if (sourceKey) {
            const sourceAttempts = state.loginAttempts[sourceKey];
            state.loginAttempts[sourceKey] = { count: (sourceAttempts?.count || 0) + 1, until: sourceAttempts?.until || now + 900000 };
          }
          const locked=verified&&getAccount(state,credential.uid);
          result = { error: locked?.registrationPending
            ? locked.emailVerifiedAt?'Akun menunggu persetujuan admin.':'Verifikasi email sebelum masuk.'
            : wali ? 'Login Wali gagal. Periksa NISP dan tanggal lahir santri atau hubungi Admin Pondok.' : 'Identitas login atau password tidak sesuai, atau akun nonaktif.' };
          status = 401;
        } else {
          const role = getAccount(state, credential.uid).role;
          if (req.headers.get('x-simpon-public') === '1' && role === 'Admin') {
            return reply({ error: 'Admin harus masuk melalui alamat admin terlindungi' }, 403);
          }
          const migratedGuardian = provisioned && 'migratedGuardian' in provisioned;
          if (credential.temporaryUntil || migratedGuardian) {
            if (body.newPassword === undefined) return reply({ passwordChangeRequired: true });
            if (typeof body.newPassword !== 'string' || body.newPassword === body.password || body.newPassword === password)
              return reply({ error: 'Gunakan password baru yang berbeda.' }, 400);
            try { credential = await setCredential(state, credential.uid, credential.username, body.newPassword); }
            catch (error) { return reply({ error: (error as Error).message }, 400); }
            if (migratedGuardian) {
              getAccount(state, credential.uid).studentBirthPassword = false;
            }
            audit(state, credential.uid, 'Ganti password sementara');
          }
          if (legacy) {
            await setCredential(state, credential.uid, username);
          }
          delete state.loginAttempts[key];
          await upgradePassword(body.password, credential);
          const token = crypto.randomUUID() + crypto.randomUUID();
          const prior = sessionToken(req);
          const priorHash = prior ? await digest(prior) : null;
          state.sessions = (state.sessions || []).filter((x: any) => x.expires > now && x.hash !== priorHash).slice(-499);
          state.sessions.push({ uid: credential.uid, version: credential.version, hash: await digest(token), expires: now + 28800000 });
          cookie = `simpon_session=${token}; Path=/; Max-Age=28800; HttpOnly; Secure; SameSite=Lax`;
          result = { ok: true, role, redirect: dashboardPath(role) };
          credential.lastLoginAt = new Date(now).toISOString();
          audit(state, credential.uid, 'Masuk ke SIM-PON');
        }
      }
      if (await writePondokState(state, row.revision)) {
        if(mail)try{await sendAccountMail(env,mail);}
        catch{
          if(body.action!=='forgot_password'&&body.action!=='resend_verification')
            return reply({error:'Data tersimpan, tetapi email belum terkirim. Coba kirim ulang setelah satu menit.'},502);
        }
        return reply(result,status,cookie);
      }
    }
    return reply({ error: 'Data berubah, silakan ulangi' }, 409);
  } catch {
    return reply({ error: 'Autentikasi gagal. Silakan coba lagi.' }, 500);
  }
}
