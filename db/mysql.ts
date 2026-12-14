import { createPool, type Pool } from 'mysql2/promise';

let pool: Pool | undefined;

export function getMysqlPool(): Pool {
  if (pool) return pool;

  const { DB_HOST, DB_PORT = '3306', DB_NAME, DB_USER, DB_PASSWORD } = process.env;
  if (!DB_HOST || !DB_NAME || !DB_USER || !DB_PASSWORD) {
    throw new Error('Konfigurasi MySQL belum lengkap.');
  }

  const port = Number(DB_PORT);
  if (!/^\d+$/.test(DB_PORT) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('DB_PORT tidak valid.');
  }

  pool = createPool({
    host: DB_HOST,
    port,
    database: DB_NAME,
    user: DB_USER,
    password: DB_PASSWORD,
    connectionLimit: 5,
  });
  return pool;
}
