export type MailPurpose = 'verify' | 'reset' | 'guardian';

export type MailSettings = {
  BREVO_API_KEY?: string;
  RESEND_API_KEY?: string;
  SIMPON_MAIL_FROM?: string;
  SIMPON_PUBLIC_ORIGIN?: string;
};
export type AccountMail = { purpose: MailPurpose; email: string; token: string };
const emailPattern = /^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/;

export function canSendAccountMail(env: MailSettings) {
  try {
    const origin = new URL(env.SIMPON_PUBLIC_ORIGIN || '');
    const hasSender = env.BREVO_API_KEY
      ? emailPattern.test(env.SIMPON_MAIL_FROM?.trim() || '')
      : Boolean(env.RESEND_API_KEY && env.SIMPON_MAIL_FROM?.trim());
    return hasSender && origin.protocol === 'https:' && origin.href === origin.origin + '/';
  } catch {
    return false;
  }
}

export async function sendAccountMail(env: MailSettings, mail: AccountMail) {
  if (!canSendAccountMail(env)) throw Error('Layanan email belum dikonfigurasi.');
  const page = mail.purpose === 'guardian' ? 'daftar-wali' : mail.purpose === 'verify' ? 'verifikasi' : 'reset';
  const link = new URL('/?akun=' + page, env.SIMPON_PUBLIC_ORIGIN);
  link.hash = new URLSearchParams({ kode: mail.token }).toString();
  const purpose = mail.purpose === 'guardian' ? 'Aktivasi akun wali' : mail.purpose === 'verify' ? 'Verifikasi email' : 'Reset password';
  const subject = purpose + ' Si PESAT';
  const message = purpose + ' melalui tautan berikut. Tautan berlaku ' +
    (mail.purpose === 'verify' ? '24 jam' : '30 menit') +
    ' dan hanya dapat digunakan sekali.\n\n' + link.href + '\n\nKode: ' + mail.token +
    '\n\nAbaikan email ini jika Anda tidak meminta tindakan tersebut.';

  const from = env.SIMPON_MAIL_FROM?.trim();
  const headers: Record<string, string> = { 'Content-Type': 'application/json', Accept: 'application/json' };
  const useBrevo = Boolean(env.BREVO_API_KEY);
  if (env.BREVO_API_KEY) headers['api-key'] = env.BREVO_API_KEY;
  else headers.Authorization = 'Bearer ' + env.RESEND_API_KEY;

  const endpoint = useBrevo ? 'https://api.brevo.com/v3/smtp/email' : 'https://api.resend.com/emails';
  const body = useBrevo
    ? { sender: { email: from, name: 'Si PESAT' }, to: [{ email: mail.email }], subject, textContent: message }
    : { from, to: [mail.email], subject, text: message };
  const response = await fetch(endpoint, {
    method: 'POST', headers, body: JSON.stringify(body), signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw Error('Pengiriman email gagal.');
}
