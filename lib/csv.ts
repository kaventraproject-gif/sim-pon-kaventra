import { positionRecorder } from './location-history';
import { disciplinaryPoints, violationCategory } from './operations';

export function csvText(headers: string[], rows: unknown[][]) {
  const escape = (value: unknown) => {
    let text = typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
    if (/^(?:[\t\r\n]|\s*[=+@-])/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + [headers, ...rows].map(row => row.map(escape).join(',')).join('\r\n');
}

export function reportRows(data: any, collection: string, records: any[]) {
  const people = new Map<string,string>((data.students || []).map((student: any) => [student.id, student.name]));
  const fields: Record<string, [string,string][]> = {
    students: [['Kelas','classId'],['Kamar','room'],['Status','status']],
    attendance: [['Tanggal','date'],['Sesi','assignmentId'],['Status','status'],['Keterangan','note']],
    teacherAttendance: [['ID Pengajar','teacherId'],['Nama Pengajar','teacherName'],['Tanggal','date'],['Sesi','assignmentId'],['Status','status'],['Keterangan','note']],
    violations: [['Kategori','category'],['Tanggal','date'],['Keterangan','detail'],['PIC / Petugas Penginput','actor'],['Peran petugas','actorRole'],['Jenis','kind'],['Poin','points']],
    achievements: [['Prestasi','title'],['Kategori','category'],['Tanggal','date'],['Keterangan','detail']],
    positions: [['Posisi','status'],['Tanggal','date'],['Batas kembali','returnDate'],['Keterangan','detail'],['Pemberi izin','approver'],['PIC / Petugas Penginput','positionRecorder'],['Peran petugas','recorderRole']],
    grades: [['Mata pelajaran','subjectId'],['Tahun ajaran','year'],['Semester','semester'],['Nilai akhir','final']],
    payments: [['Bulan','month'],['Tagihan','amount'],['Terbayar','paid'],['Tanggal','date'],['Keterangan','note']],
  };
  const columns = fields[collection] || [];
  const studentReport = collection !== 'teacherAttendance';
  return { headers: ['No.', ...(studentReport ? ['ID Santri','Nama Santri'] : []), ...columns.map(([label]) => label)], rows:
    records.map((record, index) => {
      const studentId = collection === 'students' ? record.id : record.studentId;
      return [index + 1, ...(studentReport ? [studentId, people.get(studentId) || record.studentName || 'Nama tidak tersedia'] : []),
        ...columns.map(([,key]) => {
          if (collection === 'violations') {
            if (key === 'category') return record.kind === 'Remisi' ? '' : violationCategory(record);
            if (key === 'kind') return record.kind || 'Pelanggaran';
            if (key === 'points') return disciplinaryPoints(record) * (record.kind === 'Remisi' ? -1 : 1);
          }
          if (key === 'positionRecorder') return positionRecorder(record);
          if (key === 'teacherName') return data.teachers?.find((teacher: any) => teacher.id === record.teacherId)?.name;
          if (key === 'classId') return data.classes?.find((item: any) => item.id === record[key])?.name || record[key];
          if (key === 'subjectId') return data.subjects?.find((item: any) => item.id === record[key])?.name || record[key];
          if (['date','returnDate'].includes(key) && /^\d{4}-\d{2}-\d{2}$/.test(record[key])) return record[key].split('-').reverse().join('/');
          return record[key];
        })];
    }) };
}

export function movementRows(trips: any[]) {
  const format = (at: string) => at ? new Date(at).toLocaleString('id-ID', { timeZone:'Asia/Jakarta' }) : '';
  return trips.map((trip, index) => [index+1, trip.studentName, trip.studentId, trip.room, trip.destination,
    format(trip.at), format(trip.returned?.at),
    trip.returned ? Math.floor((+new Date(trip.returned.at) - +new Date(trip.at))/60000) : '',
    trip.returned ? 'Di Pondok' : 'Di Luar Pondok', trip.actor, trip.returned?.actor,
    trip.reason, trip.returned?.note, format(trip.expectedAt)]);
}

export const movementHeaders = ['No.','Nama Santri','ID Santri','Kamar','Tujuan','Waktu Keluar','Waktu Kembali','Durasi (menit)','Status','PIC Keluar','PIC Kembali','Alasan','Keterangan Kembali','Perkiraan Kembali'];

export function reportCsv(data: any, collection: string, records: any[]) {
  const {headers, rows} = reportRows(data, collection, records);
  return csvText(headers, rows);
}
