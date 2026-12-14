'use client';

import { useState } from 'react';
import { attendanceSummary, validDate } from '../lib/operations';
import { CalendarCheck, CalendarClock, CircleMinus, HeartPulse } from 'lucide-react';

const summaries = [
  { label: 'Izin', icon: CalendarClock, tone: 'permission' },
  { label: 'Sakit', icon: HeartPulse, tone: 'sick' },
  { label: 'Alfa', icon: CircleMinus, tone: 'absent' },
] as const;
type HistoryRow = { id: string; date: string; status: string; assignmentId: string; note?: string };
type Assignment = { id: string; subjectId: string; time?: string };
type Subject = { id: string; name: string };
const dateFormat = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' });
const statusLabel = (status: string) => /^(alfa|alpha)$/i.test(status) ? 'Alfa' : status;

export default function FamilyAttendance({ student, records, assignments, subjects }: {
  student?: { id: string; name: string };
  records: HistoryRow[];
  assignments: Assignment[];
  subjects: Subject[];
}) {
  const [filter, setFilter] = useState('');
  const sessionById = new Map(assignments.map(row => [row.id, row]));
  const subjectById = new Map(subjects.map(row => [row.id, row.name]));
  const attendance = attendanceSummary(records);
  const history = records.filter(row => {
    const status = statusLabel(row.status);
    return status !== 'Hadir' && (!filter || filter === status);
  })
    .sort((a, b) => b.date.localeCompare(a.date) ||
      (sessionById.get(a.assignmentId)?.time || '').localeCompare(sessionById.get(b.assignmentId)?.time || ''));
  return <div className="stack family-attendance">
    <section className="glass padding" aria-labelledby="family-attendance-title">
      <div className="section-heading"><div><h2 id="family-attendance-title">Absensi Santri</h2>
        <p>{student ? student.name + ' · Rekap seluruh sesi yang tercatat' : 'Belum ada santri yang terhubung.'}</p></div></div>
      <div className="family-attendance-summary">
        {summaries.map(({ label, icon: Icon, tone }) => <button type="button" className="family-attendance-stat" data-tone={tone}
          key={label} aria-pressed={filter === label} onClick={() => setFilter(filter === label ? '' : label)}>
          <Icon size={19} aria-hidden="true"/><span>Total {label}</span>
          <strong>{records.filter(row => statusLabel(row.status) === label).length}</strong>
        </button>)}
        <div className="family-attendance-stat family-attendance-rate">
          <CalendarCheck size={19} aria-hidden="true"/><span>Persentase Kehadiran</span>
          <strong>{attendance.rate}</strong>
          <small>{attendance.description}</small>
        </div>
      </div>
    </section>
    <section className="glass padding" aria-labelledby="family-attendance-history">
      <div className="section-heading"><div><h2 id="family-attendance-history">Riwayat Ketidakhadiran</h2>
        <p>{filter ? 'Menampilkan catatan ' + filter.toLowerCase() : 'Sesi saat santri tidak hadir'}</p></div>
        {filter && <button className="btn" onClick={() => setFilter('')}>Semua ketidakhadiran</button>}
      </div>
      {history.length ? <ul className="family-attendance-list">{history.map(row => {
        const session = sessionById.get(row.assignmentId);
        const subject = session && subjectById.get(session.subjectId);
        const status = statusLabel(row.status);
        return <li key={row.id}><div><b>{subject || 'Sesi pembelajaran'}</b>
          <small><time dateTime={row.date}>{validDate(row.date) ? dateFormat.format(new Date(row.date + 'T00:00:00Z')) : row.date}</time>
            {session?.time && ' · ' + session.time + ' WIB'}</small>
          {row.note && <p>{row.note}</p>}
        </div><span className={'pill ' + (status === 'Sakit' ? 'blue' : status === 'Alfa' || status === 'Izin' ? 'amber' : '')}>{status}</span></li>;
      })}</ul> : <p className="empty">{filter ? 'Belum ada catatan ' + filter.toLowerCase() + '.' : records.length ? 'Tidak ada catatan ketidakhadiran.' : 'Belum ada sesi absensi yang tercatat.'}</p>}
    </section>
  </div>;
}
