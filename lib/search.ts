export type SearchEntry<T> = { row:T; label:string; detail?:string; ids?:string[]; terms?:unknown[] };

function normalize(value: unknown) {
  return String(value ?? '').normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim().replace(/\s+/gu, ' ');
}

function compactId(value: string) {
  return value.replace(/[\s.\-_/]/gu, '');
}

export function rankSearch<T>(entries: SearchEntry<T>[], input: string) {
  const query = normalize(input);
  if (!query) return entries;
  const tokens = query.split(' ');
  const numeric = /^[0-9\s.\-_/]+$/.test(query) && /\d/.test(query);
  const idQuery = compactId(query);
  return entries.flatMap(entry => {
    const label = normalize(entry.label);
    const ids = (entry.ids || []).map(normalize).filter(Boolean);
    const fields = [label, ...ids, normalize(entry.detail), ...(entry.terms || []).map(normalize)];
    const idValues = ids.map(compactId);
    if (ids.includes(query) || (numeric && idValues.includes(idQuery))) return [{entry, score:0}];
    if (label === query) return [{entry, score:1}];
    if (ids.some(id => id.startsWith(query)) || (numeric && idValues.some(id => id.startsWith(idQuery)))) return [{entry, score:2}];
    if (label.startsWith(query)) return [{entry, score:3}];
    const words = label.split(/[^\p{L}\p{N}]+/u);
    let last = -1;
    if (tokens.every(token => (last = words.findIndex((word,index) => index > last && word.startsWith(token))) >= 0))
      return [{entry, score:4}];
    if (tokens.every(token => words.some(word => word.startsWith(token)))) return [{entry, score:5}];
    if (tokens.every(token => fields.some(field => field.includes(token)))) return [{entry, score:6}];
    return [];
  }).sort((a,b) => a.score-b.score).map(match => match.entry);
}

const lookups = new WeakMap<any, Map<string, Map<string, any>>>();
function find(data:any, collection:string, id:unknown) {
  if (!id) return undefined;
  let indexes = lookups.get(data);
  if (!indexes) { indexes = new Map(); lookups.set(data,indexes); }
  let index = indexes.get(collection);
  if (!index) {
    index = new Map((data[collection] || []).map((entry:any) => [entry.id,entry]));
    indexes.set(collection,index);
  }
  return index.get(String(id));
}

export function recordSearch(data:any, row:any): SearchEntry<any> {
  const student = find(data,'students',row.studentId);
  const teacher = find(data,'teachers',row.teacherId);
  const className = find(data,'classes',(row.classId || student?.classId))?.name;
  const subject = find(data,'subjects',row.subjectId);
  const fan = find(data,'fans',row.fanId);
  const label = row.name || student?.name || teacher?.name || row.title || row.action || row.collection || subject?.name || row.date || String(row.id ?? 'Data');
  const ids = [row.studentId, row.nim, row.nip, row.username, row.nickname, row.registryNumber, student?.nickname, student?.username, student?.registryNumber, row.email, row.id].filter(Boolean).map(String);
  return { row, label, detail:[student?.id || row.nip || row.username || row.email || row.date || row.id, className || row.room].filter(Boolean).join(' · '), ids,
    terms:[row.nameArabic,student?.nameArabic,student?.name,teacher?.name,className,subject?.name,fan?.name,row.subject,row.subjectName,row.className,row.substituteName,row.type,row.title,row.status,row.category,row.date,row.month,row.room,row.guardian,row.chief,row.wali,row.actor,row.detail,row.note,row.email,row.role] };
}
