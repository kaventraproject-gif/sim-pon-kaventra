import { env } from 'cloudflare:workers';
import { identity } from '../../../lib/access';
import { getAccount } from '../../../lib/roles';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };

const collections = [
  'settings', 'students', 'teachers', 'classes', 'fans', 'subjects', 'assignments', 'attendance',
  'teacherAttendance', 'teacherRequests', 'sessionOverrides', 'grades', 'payments', 'achievements',
  'violations', 'positions', 'positionEvents', 'rooms', 'holidays', 'audit', 'trash',
];

export async function GET(request: Request) {
  try {
    const row = await env.DB?.prepare('SELECT revision,payload FROM pondok_state WHERE id=1')
      .first<{ revision: number; payload: string }>();
    if (!row) return Response.json({ error: 'Database belum tersedia.' }, { status: 503, headers });
    const state = JSON.parse(row.payload);
    const uid = await identity(request, state);
    if (!uid || getAccount(state, uid)?.role !== 'Admin')
      return Response.json({ error: 'Akses admin diperlukan.' }, { status: 403, headers });

    const data = Object.fromEntries(collections.filter(key => Object.hasOwn(state, key))
      .map(key => [key, state[key]]));
    const exportedAt = new Date().toISOString();
    const content = JSON.stringify({ format: 'si-pesat-operasional', version: 1, exportedAt, revision: row.revision, data },
      (key, value) => /password|credential|invitehash|secret|^token$|^salt$|^hash$/i.test(key) ? undefined : value);
    return new Response(content, { headers: {
      ...headers, 'Content-Type': 'application/json; charset=utf-8',
      'Content-Disposition': 'attachment; filename="si-pesat-cadangan-' + exportedAt.slice(0, 10) + '.json"',
    } });
  } catch {
    return Response.json({ error: 'Cadangan gagal dibuat.' }, { status: 500, headers });
  }
}
