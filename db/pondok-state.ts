import type { ResultSetHeader, RowDataPacket } from 'mysql2';
import { getMysqlPool } from './mysql';

interface StateRow extends RowDataPacket {
  revision: number;
  payload: string;
}

export async function readPondokState() {
  const [rows] = await getMysqlPool().execute<StateRow[]>(
    'SELECT revision, payload FROM pondok_state WHERE id = 1',
  );
  return rows[0];
}

export async function writePondokState(state: unknown, revision: number) {
  const [result] = await getMysqlPool().execute<ResultSetHeader>(
    'UPDATE pondok_state SET payload = ?, revision = revision + 1 WHERE id = 1 AND revision = ?',
    [JSON.stringify(state), revision],
  );
  return result.affectedRows === 1;
}
