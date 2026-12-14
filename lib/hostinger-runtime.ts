import type { RowDataPacket } from 'mysql2';
import { getMysqlPool } from '../db/mysql';
import type { MailSettings } from './account-mail';

export function hostingerRequest(request: Request) {
  const headers = new Headers(request.headers);
  for (const key of Array.from(headers.keys())) {
    if (key.startsWith('oai-authenticated-user-')) headers.delete(key);
  }
  headers.delete('x-simpon-public');
  headers.delete('cf-connecting-ip');
  const options: RequestInit & { duplex: 'half' } = {
    method: request.method, headers, body: request.body, duplex: 'half',
  };
  return new Request(request.url, options);
}

export function isHostingerOrigin(request: Request) {
  const configured = process.env.SIMPON_PUBLIC_ORIGIN;
  if (!configured) return false;
  try {
    return request.headers.get('origin') === new URL(configured).origin;
  } catch {
    return false;
  }
}

interface ObjectRow extends RowDataPacket {
  contents: Buffer;
  content_type: string | null;
}

const bucket = {
  async head(key: string) {
    const [rows] = await getMysqlPool().execute<RowDataPacket[]>(
      'SELECT object_key FROM simpon_objects WHERE object_key = ?', [key],
    );
    return rows.length > 0;
  },
  async get(key: string) {
    const [rows] = await getMysqlPool().execute<ObjectRow[]>(
      'SELECT contents, content_type FROM simpon_objects WHERE object_key = ?', [key],
    );
    const row = rows[0];
    if (!row) return null;
    return { body: Uint8Array.from(row.contents), httpMetadata: { contentType: row.content_type } };
  },
  async put(key: string, contents: string | Uint8Array, options?: { httpMetadata: { contentType: string } }) {
    const bytes = typeof contents === 'string' ? Buffer.from(contents, 'utf8') : Buffer.from(contents);
    const type = options?.httpMetadata.contentType ?? null;
    await getMysqlPool().execute(
      'INSERT INTO simpon_objects (object_key, contents, content_type) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE contents = ?, content_type = ?',
      [key, bytes, type, bytes, type],
    );
  },
  async delete(key: string) {
    await getMysqlPool().execute('DELETE FROM simpon_objects WHERE object_key = ?', [key]);
  },
};

export const env: MailSettings & { BUCKET: typeof bucket } = {
  BREVO_API_KEY: process.env.BREVO_API_KEY,
  RESEND_API_KEY: process.env.RESEND_API_KEY,
  SIMPON_MAIL_FROM: process.env.SIMPON_MAIL_FROM,
  SIMPON_PUBLIC_ORIGIN: process.env.SIMPON_PUBLIC_ORIGIN,
  BUCKET: bucket,
};
