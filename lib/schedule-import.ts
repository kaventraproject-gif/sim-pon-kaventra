type Entry = {id:string; name:string; nameArabic?:string; fanId?:string};
type Session = {id:string; teacherId:string; classId:string; subjectId:string; day:number; time:string; end:string; combinedGroup?:string};
type State = {teachers:Entry[]; classes:Entry[]; subjects:Entry[]; fans:Entry[]; assignments:Session[]};
type Row = {source:string; teacher:string; room:string; subject:string; subjectArabic:string; fan:string; fanArabic:string; day:number; time:string; end:string; combinedGroup?:string};

const clean = (s:unknown) => typeof s==='string' ? s.normalize('NFC').trim().replace(/\s+/gu,' ') : '';
const key = (s:unknown) => clean(s).toLowerCase();
const arabic = (s:string) => /\p{Script=Arabic}/u.test(s) && !/\p{Script=Latin}/u.test(s);
const arabicKey = (s:unknown) => key(s).replace(/[\p{Mark}\u0640]/gu,'');
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const sessionKey = (row:Session) => JSON.stringify([row.teacherId,row.classId,row.subjectId,row.day,row.time,row.end]);

function resolve(entries:Entry[],name:string,nameArabic='',fanId?:string) {
 const matches=entries.filter(entry=>(!fanId||entry.fanId===fanId) &&
  (key(entry.name)===key(name)||(nameArabic&&arabicKey(entry.nameArabic)===arabicKey(nameArabic))));
 if(matches.length>1)throw Error('Data induk memiliki lebih dari satu padanan.');
 return matches[0];
}

export function planScheduleImport(state:State,input:unknown,makeId=()=>crypto.randomUUID(),priorSources=new Set<string>()) {
 if(!Array.isArray(input)||!input.length||input.length>500)throw Error('Jumlah baris impor harus antara 1 dan 500.');
 const next:State={teachers:[...state.teachers],classes:[...state.classes],fans:[...state.fans],subjects:[...state.subjects],assignments:state.assignments.map(row=>({...row}))};
 const report={added:0,corrected:0,duplicates:0,held:[] as {source:string;reason:string}[],accepted:[] as string[]};
 const keys=new Set(state.assignments.map(sessionKey));
 const rows=input.map((row:Row|null)=>{
  const source=clean(row?.source).slice(0,180)||'Baris tanpa referensi';
  const teacher=clean(row?.teacher), room=clean(row?.room), subject=clean(row?.subject), fan=clean(row?.fan);
  const subjectArabic=clean(row?.subjectArabic), fanArabic=clean(row?.fanArabic);
  const day=row?.day??-1, time=clean(row?.time), end=clean(row?.end);
  const combinedGroup=clean(row?.combinedGroup).slice(0,100);
  const item={source,teacher,room,subject,fan,subjectArabic,fanArabic,day,time,end,combinedGroup};
  const valid=[teacher,room,subject,fan].every(name=>name.length>0&&name.length<=160)&&subjectArabic.length<=160&&fanArabic.length<=160;
  const reason=!valid?'Data induk tidak lengkap.':!Number.isInteger(day)||day<0||day>6||!timePattern.test(time)||!timePattern.test(end)||time>=end?'Jam atau hari perlu konfirmasi.':
   /^(?:ust\.?\s*)?(?:atha|atta)$/i.test(teacher)?'Nama Atha/Atta perlu konfirmasi.':/^[23]$/.test(room)?'Pemetaan kelas 2 atau 3 perlu konfirmasi.':'';
  return {...item,reason};
 });
 for(const row of rows) {
  try {
   if(row.reason)throw Error(row.reason);
   const room=resolve(next.classes,row.room);
   if(!room)throw Error('Kelas belum tersedia.');
   const teacher=resolve(next.teachers,row.teacher);
   const fan=resolve(next.fans,row.fan,row.fanArabic);
   const part = /(?:\b(?:I{1,3}|awal|tsani)\b|juz\s+\d+)/i.test(row.subject);
   const subject=fan&&resolve(next.subjects,row.subject,part?'':row.subjectArabic,fan.id);
   const previousSubject=part&&fan&&next.subjects.find(entry=>entry.fanId===fan.id&&arabicKey(entry.nameArabic)===arabicKey(row.subjectArabic));
   const candidate={id:'',teacherId:teacher?.id||'',classId:room.id,subjectId:subject?.id||'',day:row.day,time:row.time,end:row.end};
   if(keys.has(sessionKey(candidate))){report.duplicates++;continue;}
   const overlap=(other:{day:number;time:string;end:string})=>other.day===row.day&&other.time<row.end&&row.time<other.end;
   const sameSlot=(other:{day:number;time:string;end:string})=>other.day===row.day&&other.time===row.time&&other.end===row.end;
   const sharesCombinedGroup=(other:{combinedGroup?:string;day:number;time:string;end:string})=>
    Boolean(row.combinedGroup&&other.combinedGroup===row.combinedGroup&&sameSlot(other));
   const correction=priorSources.has(row.source)&&teacher&&previousSubject&&next.assignments.find(other=>
    other.teacherId===teacher.id&&other.classId===room.id&&other.subjectId===previousSubject.id&&
    other.day===row.day&&other.time===row.time&&other.end===row.end);
   if(correction&&(state as State & {attendance?:{assignmentId:string}[];teacherAttendance?:{assignmentId:string}[]}).attendance?.some(record=>record.assignmentId===correction.id))
    throw Error('Penugasan berkaitan dengan absensi dan perlu ditinjau.');
   if(next.assignments.some(other=>other!==correction&&overlap(other)&&(other.classId===room.id||(teacher&&other.teacherId===teacher.id&&
      !(sharesCombinedGroup(other)&&subject?.id===other.subjectId)))))
    throw Error('Jadwal bentrok dengan penugasan yang sudah tercatat.');
   if(rows.some(other=>other!==row&&!other.reason&&overlap(other)&&
      (key(other.room)===key(row.room)||key(other.teacher)===key(row.teacher))&&
      !(key(other.teacher)===key(row.teacher)&&key(other.subject)===key(row.subject)&&sameSlot(other)&&
        (key(other.room)===key(row.room)||sharesCombinedGroup(other)))))
    throw Error('Jadwal bertumpuk dalam file sumber.');
   if(!fan&&!arabic(row.fanArabic))throw Error('Nama Arab Fan Ilmu belum tersedia.');
   if(!subject&&!arabic(row.subjectArabic))throw Error('Nama Arab kitab belum tersedia.');
   const teacherEntry=teacher||{id:makeId(),name:row.teacher};
   const fanEntry=fan||{id:makeId(),name:row.fan,nameArabic:row.fanArabic};
   const uniqueArabic=part&&next.subjects.some(entry=>entry.fanId===fanEntry.id&&arabicKey(entry.nameArabic)===arabicKey(row.subjectArabic))
    ? row.subjectArabic+' '+(row.subject.match(/II\s*&\s*III/i)?'الجزآن الثاني والثالث':/\b(?:III|3)\b/i.test(row.subject)?'الجزء الثالث':/\b(?:II|2|tsani)\b/i.test(row.subject)?'الجزء الثاني':'الجزء الأول')
    : row.subjectArabic;
   const subjectEntry=subject||{id:makeId(),name:row.subject,nameArabic:uniqueArabic,fanId:fanEntry.id,kkm:75,
    components:[{name:'Harian',weight:30},{name:'UTS',weight:30},{name:'UAS',weight:40}]};
   if(!teacher)next.teachers.push(teacherEntry);
   if(!fan)next.fans.push(fanEntry);
   if(!subject)next.subjects.push(subjectEntry);
   const session={...candidate,id:makeId(),teacherId:teacherEntry.id,subjectId:subjectEntry.id,...(row.combinedGroup?{combinedGroup:row.combinedGroup}:{})};
   if(correction){
    keys.delete(sessionKey(correction));
    correction.subjectId=subjectEntry.id;
    report.corrected++;
   }else{
    next.assignments.push(session);
    report.added++;
   }
   keys.add(sessionKey(session));
   report.accepted.push(row.source);
  }catch(error){report.held.push({source:row.source,reason:(error as Error).message});}
 }
 return {next,report};
}
