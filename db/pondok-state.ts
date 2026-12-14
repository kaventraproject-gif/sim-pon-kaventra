import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { getMysqlPool } from './mysql';

interface StateRow extends RowDataPacket {
  revision: number;
  payload: string;
}

export async function readPondokState() {
  try {
    const [rows] = await getMysqlPool().execute<StateRow[]>(
      'SELECT revision, payload FROM pondok_state WHERE id = 1',
    );
    return rows[0];
  } catch (error) {
    const rawCode = (error as { code?: unknown } | null)?.code;
    const code = typeof rawCode === 'string' && /^[A-Z][A-Z0-9_]{0,63}$/.test(rawCode)
      ? rawCode : 'UNKNOWN';
    const missing = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD']
      .filter(key => !process.env[key]);
    console.error('[simpon] pondok_state read failed', {
      code,
      missingEnv: missing,
      validPort: /^\d+$/.test(process.env.DB_PORT ?? '3306') &&
        Number(process.env.DB_PORT ?? '3306') >= 1 &&
        Number(process.env.DB_PORT ?? '3306') <= 65535,
    });
    throw error;
  }
}

export async function writePondokState(state: unknown, revision: number) {
  const [result] = await getMysqlPool().execute<ResultSetHeader>(
    'UPDATE pondok_state SET payload = ?, revision = revision + 1 WHERE id = 1 AND revision = ?',
    [JSON.stringify(state), revision],
  );
  return result.affectedRows === 1;
}
