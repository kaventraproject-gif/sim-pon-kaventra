export const reportCategories = ['Putra', 'Putri'] as const;
export type ReportCategory = typeof reportCategories[number];

export type ReportSignature = {
  dzuriyahLeft: string;
  dzuriyahRight: string;
  chair: string;
  place: string;
};
export type ReportSignatures = Partial<Record<ReportCategory, ReportSignature>>;
export type ReportIssueDates = Partial<Record<ReportCategory, string>>;
export type ReportSignatureForm = Record<ReportCategory, ReportSignature & { issueDate: string; issueYear?: string }>;

export const defaultArabicPrintPlace = 'واتوچونغول';
const arabicDigits='٠١٢٣٤٥٦٧٨٩';

export const signatureNameFields = ['dzuriyahLeft', 'dzuriyahRight', 'chair'] as const;
const signatureFields = [...signatureNameFields, 'place'] as const;

export function reportCategory(gender?: string): ReportCategory | undefined {
  switch (gender?.trim().toLowerCase()) {
    case 'laki-laki': case 'putra': return 'Putra';
    case 'perempuan': case 'putri': return 'Putri';
  }
}

export function readReportSignatureForm(input: unknown, validDate: (value: string) => boolean) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return null;
  const signatures: ReportSignatures = {};
  const signatureDates: ReportIssueDates = {};
  const signatureYears: ReportIssueDates = {};
  for (const category of reportCategories) {
    const value = (input as Partial<Record<ReportCategory, unknown>>)[category];
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const row = value as Record<string, unknown>;
    const issueDate = row.issueDate;
    const year = row.issueYear;
    if (year !== undefined && (typeof year !== 'string' || !/^(?:[0-9٠-٩۰-۹]{4})?$/.test(year.trim()))) return null;
    if (typeof year === 'string') signatureYears[category] = year.trim();
    if (typeof issueDate !== 'string' || (issueDate && !validDate(issueDate))) return null;

    const signature: ReportSignature = { dzuriyahLeft: '', dzuriyahRight: '', chair: '', place: '' };
    for (const key of signatureFields) {
      const text = row[key];
      if (typeof text !== 'string' || text.trim().length > 120 || /[\r\n\t]/u.test(text)) return null;
      signature[key] = text.trim().normalize('NFC');
    }
    signatures[category] = signature;
    signatureDates[category] = issueDate;
  }
  return { signatures, signatureDates, signatureYears };
}

export function resolveReportSignature(
  settings: { reportSignatures?: ReportSignatures },
  student: { gender?: string; guardian?: string; fatherName?: string; motherName?: string },
  period?: { issueDate?: string; signatureDates?: ReportIssueDates; signatureYears?: ReportIssueDates },
) {
  const category = reportCategory(student.gender);
  const signature = category ? settings.reportSignatures?.[category] : undefined;
  return {
    category,
    dzuriyahLeft: signature?.dzuriyahLeft || '',
    dzuriyahRight: signature?.dzuriyahRight || '',
    chair: signature?.chair || '',
    place: signature?.place || '',
    guardian: student.guardian?.trim() || student.fatherName?.trim() || student.motherName?.trim() || '',
    issueDate: (category && period?.signatureDates?.[category]) || period?.issueDate || '',
    issueYear: (category && period?.signatureYears?.[category]) || '',
  };
}

export function formatArabicPrintDate(date: string, overrideYear = '', place = '') {
  if (!date) return place.trim();
  const parsed=new Date(date+'T00:00:00Z');
  if (!Number.isFinite(parsed.getTime())) return place.trim();
  const formatter=new Intl.DateTimeFormat('ar-EG-u-nu-arab',{
    calendar:'gregory',day:'numeric',month:'long',year:'numeric',timeZone:'UTC',
  });
  const year=overrideYear.replace(/[0-9۰-۹]/g,char=>{
    const code=char.charCodeAt(0);
    return arabicDigits[code>=1776?code-1776:code-48];
  });
  const formatted=formatter.formatToParts(parsed).map(part=>part.type==='year'&&year?year:part.value).join('');
  return [place.trim(),formatted].filter(Boolean).join('، ');
}
