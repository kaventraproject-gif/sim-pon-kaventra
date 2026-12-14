import { canChangeSubstitute, isAwaitingAdmin, isAwaitingSubstitute, rejectedBySubstitute, waitingForAdmin, waitingForSubstitute } from './teacher-request-status';
import { isActiveStudent } from './student-profile';
export const leaveStatuses = ['Izin keluar', 'Pulang', 'Izin lainnya'] as const;
export const positionStatuses = ['Di pondok', ...leaveStatuses, 'Rumah sakit', 'Belum terkonfirmasi'] as const;
export const violationCategories = ['Ringan', 'Sedang', 'Berat'] as const;

export function violationCategory(record: any) {
  const match = violationCategories.find(category => category.toLowerCase() === String(record.category || '').trim().toLowerCase());
  return match || 'Belum diklasifikasikan';
}

export function disciplinaryPoints(record: any): number {
  return Number.isSafeInteger(record.points) && record.points > 0 ? record.points : 0;
}

export function pointBalance(records: any[]): number {
  return records.reduce((sum, record) => sum + disciplinaryPoints(record) * (record.kind === 'Remisi' ? -1 : 1), 0);
}

const attendancePercentFormat = new Intl.NumberFormat('id-ID', { style: 'percent', maximumFractionDigits: 1 });

export function attendanceSummary(records: readonly { status: string }[]) {
  const present = records.filter(record => record.status === 'Hadir').length;
  const total = records.length;
  return {
    rate: total ? attendancePercentFormat.format(present / total) : '—',
    description: total ? present + ' hadir dari ' + total + ' sesi' : 'Belum ada sesi tercatat',
  };
}

export function validDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

export function jakartaDate(value: string | number | Date) {
  return new Date(value).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

function localTime(value: unknown) {
  if (typeof value !== 'string' || !validDate(value.slice(0, 10)) || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  return new Date(value + ':00+07:00').toISOString();
}

export function positionTrips(events: any[]) {
  const returns = new Map(events.filter(event => event.kind === 'Kembali').map(event => [event.tripId, event]));
  return events.filter(event => event.kind === 'Keluar').map(event => ({ ...event, returned: returns.get(event.id) }))
    .sort((a, b) => b.at.localeCompare(a.at));
}

export function permissionFrequency(permissions: { studentId: string; date: string; status: string }[], start: string, end: string) {
  const counts = new Map<string, { exits: number; home: number }>();
  const days = new Map<string, { date: string; exits: number; home: number }>();
  for (const { studentId, date, status } of permissions) {
    if (date < start || date > end || (status !== 'Izin keluar' && status !== 'Pulang')) continue;
    const key = status === 'Pulang' ? 'home' : 'exits';
    const person = counts.get(studentId) ?? { exits: 0, home: 0 };
    const day = days.get(date) ?? { date, exits: 0, home: 0 };
    person[key]++;
    day[key]++;
    counts.set(studentId, person);
    days.set(date, day);
  }
  return { counts, days: [...days.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

export function recordMovement(state: any, action: string, item: any, actorId: string, actor: string) {
  const student = state.students.find((person: any) => person.id === item?.studentId);
  const at = localTime(item?.at);
  if (!student || !at || +new Date(at) > Date.now() + 60000) return 'Santri atau waktu transaksi tidak valid.';
  state.positionEvents ??= [];
  const trips = positionTrips(state.positionEvents).filter(trip => trip.studentId === student.id);
  const latest = trips[0];
  const base = { id: crypto.randomUUID(), studentId: student.id, at, actorId, actor, studentName: student.name,
    room: student.room || '', classId: student.classId, recordedAt: new Date().toISOString() };
  if (action === 'position_exit') {
    const expectedAt = localTime(item.expectedAt);
    if (!isActiveStudent(student.status)) return 'Pilih santri aktif.';
    if (latest && !latest.returned) return 'Santri masih di luar pondok.';
    if (latest?.returned && at < latest.returned.at) return 'Waktu keluar mendahului transaksi terakhir.';
    if (!expectedAt || expectedAt <= at || !validNote(item.destination, 200) || !validNote(item.reason, 500)) {
      return 'Tujuan, alasan, dan perkiraan kembali wajib diisi dengan benar.';
    }
    state.positionEvents.push({ ...base, kind: 'Keluar', destination: item.destination.trim(), reason: item.reason.trim(), expectedAt });
  } else {
    if (!latest || latest.returned || latest.id !== item.tripId) return 'Transaksi keluar sudah ditutup atau tidak ditemukan.';
    if (at < latest.at || (item.note && !validNote(item.note, 500))) return 'Waktu kembali atau keterangan tidak valid.';
    state.positionEvents.push({ ...base, kind: 'Kembali', tripId: latest.id, note: item.note?.trim() || '' });
  }
  return null;
}

function validNote(value: unknown, limit: number): value is string {
  return typeof value === 'string' && Boolean(value.trim()) && value.length <= limit;
}

export function effectiveTeacher(state: any, assignment: any, date: string) {
  return (state.sessionOverrides || state.teacherRequests || []).find((request: any) => request.status === 'Disetujui' &&
    request.assignmentId === assignment.id && request.date === date && request.substituteId)?.substituteId || assignment.teacherId;
}

export type MovementRecord={id:string;kind:string;studentId:string;at:string;tripId?:string;expectedAt?:string;destination?:string;reason?:string;note?:string};

export function validMovementTimeline(events:MovementRecord[],studentIds:ReadonlySet<string>) {
 const relevant=events.filter(event=>studentIds.has(event.studentId));
 const departures=new Map<string,MovementRecord>();
 const returns=new Map<string,MovementRecord>();
 const seen=new Set<string>();
 for(const event of relevant){
  if(seen.has(event.id))return false;
  seen.add(event.id);
  if(event.kind==='Keluar')departures.set(event.id,event);
  else if(event.kind==='Kembali'&&event.tripId&&!returns.has(event.tripId))returns.set(event.tripId,event);
  else return false;
 }
 for(const [id,back] of returns){
  const exit=departures.get(id);
  if(!exit||exit.studentId!==back.studentId||back.at<exit.at)return false;
 }
 const endByStudent=new Map<string,string>();
 const ordered=[...departures.values()].sort((a,b)=>a.at.localeCompare(b.at)||
  (returns.get(a.id)?.at??'9999').localeCompare(returns.get(b.id)?.at??'9999'));
 for(const exit of ordered){
  if((endByStudent.get(exit.studentId)||'')>exit.at)return false;
  endByStudent.set(exit.studentId,returns.get(exit.id)?.at??'9999');
 }

 return true;
}

export function reviseMovement<T extends MovementRecord>(events:T[],item:Record<string,unknown>) {
 const exit=events.find(row=>row.id===item.id&&row.kind==='Keluar');
 if(!exit)return {error:'Transaksi keluar tidak ditemukan.'} as const;
 const returned=events.find(row=>row.kind==='Kembali'&&row.tripId===exit.id);
 const at=localTime(item.at),expectedAt=localTime(item.expectedAt),returnedAt=returned?localTime(item.returnedAt):null;
 if(!at||+new Date(at)>Date.now()+60000||!expectedAt||expectedAt<=at||
  !validNote(item.destination,200)||!validNote(item.reason,500)||
  (returned&&(!returnedAt||returnedAt<at||+new Date(returnedAt)>Date.now()+60000))||
  (item.note&&!validNote(item.note,500)))return {error:'Waktu keluar, kembali, tujuan, atau keterangan tidak valid.'} as const;
 const next=events.map(row=>row.id===exit.id?{...row,at,expectedAt,destination:item.destination as string,reason:item.reason as string}:
  row.id===returned?.id&&returnedAt?{...row,at:returnedAt,note:typeof item.note==='string'?item.note.trim():''}:row);
 if(!validMovementTimeline(next,new Set([exit.studentId])))return {error:'Waktu yang dipilih bertabrakan dengan transaksi santri lainnya.'} as const;
 return {next,studentId:exit.studentId} as const;
}

export function canManageAttendance(state: any, account: any, record: any, collection: string) {
  if (account?.role !== 'Pengajar') return false;
  const assignment = state.assignments.find((row: any) => row.id === record.assignmentId);
  return Boolean(assignment && effectiveTeacher(state, assignment, record.date) === account.teacherId &&
    (collection !== 'teacherAttendance' || record.teacherId === account.teacherId));
}

export function teacherRequest(state: any, body: any, account: any, admin: boolean, actorId: string) {
  state.teacherRequests ??= [];
  const requests = state.teacherRequests;
  if(body.action==='teacher_request_change_substitute'){
    const request=requests.find((row:{id:string})=>row.id===body.id);
    if(!request||!canChangeSubstitute(request)||(!admin&&request.teacherId!==account?.teacherId))
      return 'Pengajuan tidak dapat diubah oleh akun ini.';
    const substitute=state.teachers.find((teacher:{id:string;name:string})=>teacher.id===body.item?.substituteId&&
      teacher.id!==request.teacherId&&teacher.id!==request.substituteId);
    if(!substitute)return 'Pilih pengajar lain dari data induk.';
    Object.assign(request,{substituteId:substitute.id,substituteName:substitute.name,status:waitingForSubstitute,
      substituteResponse:undefined,substituteRespondedAt:undefined,substituteRespondedBy:undefined,acknowledgedAt:undefined});
    return null;
  }
  if (body.action === 'teacher_request_response') {
    const request = requests.find((row: any) => row.id === body.id);
    if (account?.role !== 'Pengajar' || !account.teacherId || !request ||
        request.substituteId !== account.teacherId || !isAwaitingSubstitute(request) ||
        (body.decision !== 'Terima' && body.decision !== 'Tolak')) {
      return 'Konfirmasi pengganti tidak tersedia untuk akun ini.';
    }
    Object.assign(request, { substituteResponse: body.decision, substituteRespondedAt: new Date().toISOString(),
      substituteRespondedBy: actorId, status: body.decision === 'Terima' ? waitingForAdmin : rejectedBySubstitute });
    return null;
  }
  if (body.action === 'teacher_request_ack') {
    const request = requests.find((row: any) => row.id === body.id);
    if (account?.role !== 'Pengajar' || !request || request.status !== 'Disetujui' ||
        request.substituteId !== account.teacherId) return 'Penugasan pengganti tidak tersedia untuk akun ini.';
    request.acknowledgedAt ??= new Date().toISOString();
    return null;
  }
  if (body.action === 'teacher_request_review') {
    const request = requests.find((row: any) => row.id === body.id);
    if (!request || (!isAwaitingAdmin(request) && !(body.status === 'Ditolak' && isAwaitingSubstitute(request))) ||
        !['Disetujui', 'Ditolak'].includes(body.status)) return 'Pengajuan tidak dapat ditinjau.';
    if (body.status === 'Disetujui' && request.type === 'Guru pengganti') {
      const assignment = state.assignments.find((row: any) => row.id === request.assignmentId);
      const substitute = state.teachers.find((teacher: any) => request.substituteId
        ? teacher.id === request.substituteId : teacher.name === request.substituteName &&
          state.teachers.filter((candidate: any) => candidate.name === request.substituteName).length === 1);
      if (!substitute || substitute.id === request.teacherId || !assignment || assignment.teacherId !== request.teacherId ||
          !validDate(request.date) || new Date(request.date + 'T12:00Z').getUTCDay() !== assignment.day ||
          state.holidays.some((holiday: any) => holiday.date === request.date && ['all', assignment.classId].includes(holiday.classId))) {
        return 'Penugasan atau identitas pengganti sudah tidak sesuai.';
      }
      const conflict = state.assignments.some((other: any) => other.day === assignment.day &&
        other.time < assignment.end && assignment.time < other.end &&
        (other.id === assignment.id ? effectiveTeacher(state, other, request.date) !== assignment.teacherId
          : effectiveTeacher(state, other, request.date) === substitute.id));
      if (conflict) return 'Pengajar pengganti atau sesi sudah memiliki jadwal yang bentrok.';
      request.substituteId = substitute.id;
      request.substituteName = substitute.name;
    }
    Object.assign(request, { status: body.status, reviewedBy: actorId, reviewedAt: new Date().toISOString() });
    return null;
  }
  const { type, assignmentId, date, note, substituteId, detail } = body.item || {};
  if(type!=='Guru pengganti'||typeof substituteId!=='string'||!substituteId.trim())
    return 'Pilih pengajar pengganti sebelum mengirim pengajuan.';
  const assignment = state.assignments.find((row: any) => row.id === assignmentId && (admin || row.teacherId === account?.teacherId));
  const substitute = state.teachers.find((teacher: any) => teacher.id === substituteId && teacher.id !== assignment?.teacherId);
  if (!assignment || !validDate(date) || new Date(date + 'T12:00Z').getUTCDay() !== assignment.day ||
      !validNote(note, 500) ||
      (detail && !validNote(detail, 1000)) || !substitute) {
    return 'Jadwal, tanggal, alasan, atau pengajar pengganti tidak valid.';
  }
  if (requests.some((row: any) => row.assignmentId === assignmentId && row.date === date && row.type === type && !['Ditolak', rejectedBySubstitute].includes(row.status))) {
    return 'Pengajuan untuk sesi ini sudah tercatat.';
  }
  requests.push({ id: crypto.randomUUID(), teacherId: assignment.teacherId, assignmentId, date, type,
    note: note.trim(), detail: detail?.trim() || '', substituteId: substitute?.id,
    substituteName: substitute?.name, teacherName: state.teachers.find((t: any) => t.id === assignment.teacherId)?.name,
    subjectName: state.subjects.find((s: any) => s.id === assignment.subjectId)?.name,
    className: state.classes.find((c: any) => c.id === assignment.classId)?.name, time: assignment.time, end: assignment.end,
    submittedBy: actorId, submittedAt: new Date().toISOString(), status: waitingForSubstitute });
  return null;
}
