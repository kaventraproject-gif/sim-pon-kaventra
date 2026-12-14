import { loginEmail } from './accounts';

export type GuardianRoster = Record<string, string[]>;
export const guardianHeaders = ['NIS', 'Email Wali'];

export function guardianRosterUpdate(state: any, rows: unknown) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 5000)
    throw Error('Masukkan 1–5.000 baris NIS dan email wali.');
  const studentIds = new Set(state.students.map((student: any) => student.id));
  const imported = new Map<string, Set<string>>();
  const affected = new Set<string>();
  const errors: string[] = [];
  for (const [index, row] of rows.entries()) {
    const nis = typeof row?.nis === 'string' ? row.nis.trim() : '';
    let email: string;
    try { email = loginEmail(row?.email); }
    catch { errors.push('Baris ' + (index + 2) + ': email tidak valid.'); continue; }
    if (!studentIds.has(nis)) {
      errors.push('Baris ' + (index + 2) + ': NIS tidak ditemukan.');
      continue;
    }
    if (!imported.has(email)) imported.set(email, new Set());
    imported.get(email)!.add(nis);
    affected.add(nis);
  }
  if (errors.length) throw Error(errors.slice(0, 8).join(' ') +
    (errors.length > 8 ? ' Ada ' + (errors.length - 8) + ' baris lain yang perlu diperiksa.' : ''));

  const current = (state.guardianRoster || {}) as GuardianRoster;
  const next: GuardianRoster = {};
  let removed = 0;
  for (const [email, ids] of Object.entries(current)) {
    const untouched = ids.filter(id => !affected.has(id));
    for (const id of ids) if (affected.has(id) && !imported.get(email)?.has(id)) removed++;
    if (untouched.length) next[email] = untouched;
  }
  let relations = 0;
  for (const [email, ids] of imported) {
    next[email] = [...(next[email] || []), ...ids];
    relations += ids.size;
  }
  return { next, removed, relations, students: affected.size, guardians: Object.keys(next).length };
}
