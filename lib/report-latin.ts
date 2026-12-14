import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { summarizeKitabGrades } from './grade-summary';
import { reportAttendance, termKey } from './report-data';

export async function makeLatinReport(data: any, student: any) {
  const { settings } = data;
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(.11, .21, .17);
  const green = rgb(.11, .34, .25);
  const muted = rgb(.30, .38, .34);
  const white = rgb(1, 1, 1);
  const tint = rgb(.93, .96, .94);
  const border = rgb(.85, .89, .86);
  const pageSize: [number, number] = [595, 842];
  const left = 42, width = 511, bottom = 57;
  const term = termKey(settings);
  const period = settings.reportPeriods?.[term];
  const { records, average } = summarizeKitabGrades<any>(data.grades, student.id, term);
  const grades = new Map(records.map(grade => [grade.subjectId, grade]));
  const subjects = new Map<string, any>(data.subjects.map((subject: any) => [subject.id, subject]));
  const subjectIds = [...new Set<string>([
    ...(data.assignments || []).filter((row: any) => row.classId === student.classId).map((row: any) => row.subjectId),
    ...grades.keys(),
  ])];
  const studentClass = data.classes.find((entry: any) => entry.id === student.classId);
  const marks = reportAttendance(data.attendance || [], student.id, period);
  let page = doc.addPage(pageSize);
  let y = 792;

  function printable(value: unknown) {
    return Array.from(String(value ?? '—').normalize('NFC').replace(/\s+/gu, ' ')).map(char => {
      try { font.encodeText(char); return char; }
      catch {
        const latin = char.normalize('NFD').replace(/\p{Mark}/gu, '');
        try { font.encodeText(latin); return latin; }
        catch { return '?'; }
      }
    }).join('');
  }

  function wrap(value: unknown, max: number, size: number, face = font) {
    const lines: string[] = [];
    let line = '';
    for (const word of printable(value).split(' ')) {
      if (line && face.widthOfTextAtSize(line + ' ' + word, size) > max) {
        lines.push(line);
        line = '';
      }
      if (line) line += ' ';
      for (const char of word) {
        if (line && face.widthOfTextAtSize(line + char, size) > max) {
          lines.push(line);
          line = '';
        }
        line += char;
      }
    }
    return [...lines, line];
  }

  function draw(text: string, x: number, at: number, size = 10, face = font, color = ink) {
    page.drawText(text, { x, y: at, size, font: face, color });
  }

  function band(height: number, color = tint) {
    page.drawRectangle({ x: left, y: y - height, width, height, color });
  }

  function ensure(height: number) {
    if (y - height >= bottom) return false;
    page = doc.addPage(pageSize);
    y = 792;
    page.drawLine({ start: { x: left, y }, end: { x: left + width, y }, thickness: 2, color: green });
    y -= 21;
    draw('Laporan Hasil Belajar Santri · Lanjutan', left, y, 11, bold, green);
    y -= 25;
    return true;
  }

  function paragraph(value: unknown, size = 10, face = font, color = ink) {
    for (const line of wrap(value, width, size, face)) {
      ensure(size + 7);
      draw(line, left, y - size, size, face, color);
      y -= size + 6;
    }
  }

  function title(label: string) {
    ensure(54);
    y -= 8;
    paragraph(label, 13, bold, green);
    y -= 4;
  }

  function columnHeader() {
    band(26, green);
    for (const [label, offset] of [['No.', 10], ['Mata Pelajaran / Kitab', 39], ['Nilai Akhir', 325], ['KKM', 400], ['Predikat', 440]] as const)
      draw(label, left + offset, y - 17, 9, bold, white);
    y -= 26;
  }

  page.drawLine({ start: { x: left, y }, end: { x: left + width, y }, thickness: 3, color: green });
  y -= 16;
  paragraph(settings.pondok, 11, bold, green);
  paragraph('Laporan Hasil Belajar Santri', 23, bold);
  y -= 8;
  paragraph(student.name, 14, bold);
  paragraph('NISP ' + student.id + '   |   Kelas ' + (studentClass?.name || '—'), 10, font, muted);
  paragraph('Tahun ajaran ' + settings.year + '   |   Semester ' + settings.semester, 10, font, muted);
  if (period?.issueDate) paragraph('Tanggal terbit ' + period.issueDate.split('-').reverse().join('/'), 10, font, muted);

  ensure(82);
  title('Mata Pelajaran dan Kitab');
  if (subjectIds.length) columnHeader();
  else paragraph('Belum ada mata pelajaran atau nilai untuk semester ini.', 10, font, muted);
  subjectIds.forEach((id, index) => {
    const subject = subjects.get(id);
    const grade = grades.get(id);
    const kkm = grade?.kkm ?? subject?.kkm;
    const final = grade?.final;
    const labels = wrap(subject?.name || id, 277, 10, bold);
    const details = grade?.scores ? Object.entries(grade.scores).map(([label, value]) => label + ': ' + value).join('  ·  ') : '';
    const lines = [
      ...labels.map(text => ({ text, face: bold, size: 10 })),
      ...(details ? wrap(details, 277, 8.5).map(text => ({ text, face: font, size: 8.5 })) : []),
      ...(grade?.note ? wrap('Catatan: ' + grade.note, 277, 8.5).map(text => ({ text, face: font, size: 8.5 })) : []),
    ];
    if (ensure(36)) columnHeader();
    for (const [i, line] of lines.entries()) {
      if (ensure(16)) columnHeader();
      if (index % 2 === 0) band(16);
      if (i === 0) {
        draw(String(index + 1), left + 10, y - 11, 9);
        draw(final?.toFixed(1) ?? '—', left + 325, y - 11, 10, bold);
        draw(String(kkm ?? '—'), left + 400, y - 11, 9);
        draw(final == null || kkm == null ? '—' : final >= kkm ? 'Tuntas' : 'Belum tuntas', left + 440, y - 11, 8.5);
      }
      draw(line.text, left + 39, y - 11, line.size, line.face);
      y -= 16;
    }
    page.drawLine({ start: { x: left, y }, end: { x: left + width, y }, thickness: .5, color: border });
  });
  if (!records.length && subjectIds.length) {
    y -= 8;
    paragraph('Nilai belum tercatat untuk periode ini.', 10, font, muted);
  }

  title('Ringkasan Hasil Belajar');
  paragraph('Rata-rata / Nilai Umum: ' + (average?.toFixed(1) ?? '—') + '   |   Akhlak: ' + (student.reportConduct?.[term] || '—'));
  title('Kehadiran Semester');
  if (marks) {
    paragraph('Kehadiran: ' + marks.presence + '%   |   Sakit: ' + marks.sick + '   |   Izin: ' + marks.excused +
      '   |   Alfa: ' + marks.alfa + '   |   Dispensasi: ' + marks.dispensation);
  } else paragraph('Data kehadiran untuk periode rapor belum tersedia.', 10, font, muted);
  const pages = doc.getPages();
  pages.forEach((sheet, index) => {
    const label = 'Halaman ' + (index + 1) + ' / ' + pages.length;
    sheet.drawLine({ start: { x: left, y: 43 }, end: { x: left + width, y: 43 }, thickness: .6, color: border });
    sheet.drawText('Si PESAT  ·  E-Rapor Latin', { x: left, y: 29, font, size: 8, color: muted });
    sheet.drawText(label, { x: left + width - font.widthOfTextAtSize(label, 8), y: 29, font, size: 8, color: muted });
  });

  return {
    bytes: await doc.save(),
    filename: ['E-Raport-Latin', student.name, student.id, settings.year, settings.semester]
      .join('_').replace(/[<>:"/\\|?*\x00-\x1f]/g, '-') + '.pdf',
  };
}
