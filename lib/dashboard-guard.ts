import { identity } from './access';
import { dashboardPath, getAccount } from './roles';

export async function guardDashboard(request: Request, db?: D1Database) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/dashboard/')) return null;
  if (!db) return new Response('Database belum tersedia', { status: 503 });
  const row = await db.prepare('SELECT payload FROM pondok_state WHERE id=1').first<{ payload: string }>();
  const state = row && JSON.parse(row.payload);
  const uid = state && await identity(request, state);
  const account = uid && getAccount(state, uid);
  const expected = account ? dashboardPath(account.role) : '/';
  if (url.pathname === expected) return null;
  return new Response(null, { status: 303, headers: { Location: expected, 'Cache-Control': 'no-store' } });
}
