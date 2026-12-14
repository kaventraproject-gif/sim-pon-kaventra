import { createConnection } from 'mysql2/promise';
import { hash, truncates } from 'bcryptjs';

const { DB_HOST, DB_PORT = '3306', DB_USER, DB_NAME, DB_PASSWORD,
  SIMPON_ADMIN_USERNAME, SIMPON_ADMIN_PASSWORD } = process.env;
const username = SIMPON_ADMIN_USERNAME?.trim().toLowerCase();
if (!DB_HOST || !DB_USER || !DB_NAME || !DB_PASSWORD || !username ||
    !SIMPON_ADMIN_PASSWORD || SIMPON_ADMIN_PASSWORD.length < 16 || truncates(SIMPON_ADMIN_PASSWORD)) {
  throw new Error('Isi variabel database dan admin. Password admin minimal 16 karakter dan maksimal 72 byte.');
}
const passwordHash = await hash(SIMPON_ADMIN_PASSWORD, 10);
const db = await createConnection({ host: DB_HOST, port: Number(DB_PORT), user: DB_USER, database: DB_NAME, password: DB_PASSWORD });
try {
  await db.beginTransaction();
  const [[row]] = await db.execute('SELECT payload FROM pondok_state WHERE id = 1 FOR UPDATE');
  if (!row) throw new Error('Impor payload sebelum menyiapkan admin.');
  const state = JSON.parse(row.payload);
  const [users] = await db.execute('SELECT id, username, role, active, created_at, archived_at FROM simpon_users');
  const admin = users.find(user => user.username?.toLowerCase() === username && user.role === 'Admin' && user.active === 1 && !user.archived_at);
  if (!admin) throw new Error('Pilih username admin aktif yang sudah ada di simpon_users.');
  if (state.credentials?.length || state.owner) throw new Error('Payload sudah memiliki autentikasi. Inisialisasi satu kali dibatalkan.');
  const [links] = await db.execute('SELECT user_id, kind, person_id FROM simpon_user_links');

  state.owner = admin.id;
  state.accounts = users.filter(user => user.id !== admin.id).map(user => {
    const related = links.filter(link => link.user_id === user.id);
    return {
      userId: user.id, name: user.username ?? user.role,
      role: user.role, active: user.active === 1, createdAt: user.created_at,
      deletedAt: user.archived_at,
      studentIds: related.filter(link => link.kind === 'student').map(link => link.person_id),
      teacherId: related.find(link => link.kind === 'teacher')?.person_id,
      classIds: [],
    };
  });
  state.credentials = [{ uid: admin.id, username, hash: passwordHash, version: 1 }];
  state.sessions = [];
  await db.execute('UPDATE pondok_state SET payload = ?, revision = revision + 1 WHERE id = 1', [JSON.stringify(state)]);
  await db.commit();
  console.log('Admin pertama berhasil disiapkan.');
} catch (error) {
  await db.rollback();
  throw error;
} finally {
  await db.end();
}
