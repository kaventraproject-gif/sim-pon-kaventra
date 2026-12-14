import reference from './report-reference.json';
import type { ReportLayout } from './report-layout';

export const pondokLayout: ReportLayout = {
  rows: 8, step: 21.8,
  fields: {
    student: [141, 154, 177, 16], roll: [141, 171, 177, 16], nis: [141, 188, 177, 16],
    className: [418, 154, 132, 16], semester: [418, 171, 132, 16], year: [418, 188, 132, 16],
    studentLabel: [60, 154, 76, 16], rollLabel: [60, 171, 76, 16], nisLabel: [60, 188, 76, 16],
    classLabel: [325, 154, 87, 16], semesterLabel: [325, 171, 87, 16], yearLabel: [325, 188, 87, 16],
    index: [521, 274, 32, 19], book: [402, 274, 115, 19], fan: [234, 274, 163, 19],
    score: [144, 274, 85, 19], general: [56, 274, 85, 19],
    total: [144, 449, 85, 19], generalTotal: [56, 449, 85, 19], generalAverage: [56, 471, 85, 19], average: [144, 471, 85, 19],
    sick: [232, 522, 59, 19], excused: [232, 544, 59, 19], alfa: [232, 566, 59, 19], alfaLabel: [294, 566, 34, 18],
    absent: [331, 558, 66, 22], presence: [402, 547, 152, 35], conduct: [56, 528, 174, 48],
    issueDate: [304, 609, 205, 24], classTeacher: [336, 831, 184, 30],
    dzuriyahLeftSignature: [82, 700, 194, 31], dzuriyahRightSignature: [330, 700, 196, 31],
    chairSignature: [336, 831, 184, 30], guardianSignature: [100, 831, 158, 30],
  },
};

export const reportTerms: Record<string, string> = {
  Nama: 'اسم الطالب', 'No. Absen': 'رقم الحضور', NISP: 'رقم القيد', Kelas: 'الفصل',
  Semester: 'الفصل الدراسي', 'Tahun Pelajaran': 'العام الدراسي',
  Ganjil: 'الأول', Genap: 'الثاني', A: 'أ', B: 'ب', C: 'ج', D: 'د', E: 'هـ',
};

export const termKey = (settings: any) => JSON.stringify([settings.year, settings.semester]);
export function termLabel(key: string) {
  try {
    const [year, semester] = JSON.parse(key);
    if (typeof year === 'string' && typeof semester === 'string' && year && semester)
      return `Semester ${semester} · ${year}`;
  } catch {}
  return '';
}
export const conductGrades = { A: 'أ', B: 'ب', C: 'ت' } as const;

export function arabicConduct(grade: string) {
  return conductGrades[grade as keyof typeof conductGrades];
}

export const hasArabic = (value: unknown) => typeof value === 'string' && /\p{Script=Arabic}/u.test(value);
export function reportAttendance(records: any[], studentId: string, period?: {start: string; end: string}) {
  if (!period?.start || !period.end) return null;
  const entries = new Map<string, string>();
  for (const item of records) {
    if (item.studentId === studentId && item.date >= period.start && item.date <= period.end &&
        ['Hadir','Sakit','Izin','Alfa','Dispensasi'].includes(item.status)) {
      entries.set(JSON.stringify([item.date, item.assignmentId]), item.status);
    }
  }
  const values = [...entries.values()];
  if (!values.length) return null;
  const sick = values.filter(s => s === 'Sakit').length;
  const excused = values.filter(s => s === 'Izin').length;
  const present = values.filter(s => s === 'Hadir').length;
  return { sick, excused, alfa: values.filter(s => s === 'Alfa').length,
    dispensation: values.filter(s => s === 'Dispensasi').length, other: values.length - present - sick - excused,
    absent: values.length - present, presence: Math.round(1000 * present / values.length) / 10 };
}

export function reportTerm(settings: any, value: string, kind?: 'book' | 'fan') {
  const key = value.trim().toLowerCase().replace(/\s+/gu, ' ');
  const terms = settings.reportTerms || {};
  const override = Object.entries(terms).reverse().find(([name]) => name.trim().toLowerCase().replace(/\s+/gu, ' ') === key)?.[1];
  const dictionary = kind ? reference[kind] as Record<string, string> : undefined;
  return String(override || dictionary?.[key] || reportTerms[value] || value);
}
