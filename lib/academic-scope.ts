import {isClassMember} from './classroom';
import {reportCategory} from './report-signatures';

type Term = {year:string;semester:string};
type Window = {start:string;end:string};
type Learner = {id:string;classId:string;status?:string;gender?:string};
type GradeLink = Term & {studentId:string;classId?:string;subjectId:string};
type AcademicSettings = Term & {reportPeriods?:Record<string,Window>};

export function academicTerms(settings:AcademicSettings, grades:readonly Term[]) {
  const terms=new Map<string,Term>();
  const add=({year,semester}:Term)=>{
    if(typeof year==='string'&&year&&typeof semester==='string'&&semester)terms.set(JSON.stringify([year,semester]),{year,semester});
  };
  add(settings);
  for(const grade of grades)add(grade);
  for(const key of Object.keys(settings.reportPeriods||{})){
    try { const value=JSON.parse(key);if(Array.isArray(value))add({year:value[0],semester:value[1]}); }
    catch {}
  }
  return [...terms.values()].sort((a,b)=>b.year.localeCompare(a.year,'id')||a.semester.localeCompare(b.semester,'id'));
}

export function academicWindow(settings:AcademicSettings, term:Term): Window|null {
  const configured=settings.reportPeriods?.[JSON.stringify([term.year,term.semester])];
  if(configured&&/^\d{4}-\d{2}-\d{2}$/.test(configured.start)&&/^\d{4}-\d{2}-\d{2}$/.test(configured.end)&&
    configured.start<=configured.end)return {start:configured.start,end:configured.end};
  const year=/^(\d{4})\s*[/\-]\s*(\d{4})$/.exec(term.year);
  if(!year||Number(year[2])!==Number(year[1])+1)return null;
  if(term.semester==='Ganjil')return {start:year[1]+'-07-01',end:year[1]+'-12-31'};
  if(term.semester==='Genap')return {start:year[2]+'-01-01',end:year[2]+'-06-30'};
  return null;
}

export function academicMonths(window:Window|null) {
  if(!window)return [];
  const months:string[]=[];
  const cursor=new Date(window.start.slice(0,7)+'-01T12:00:00Z');
  while(months.length<24&&Number.isFinite(+cursor)&&cursor.toISOString().slice(0,7)<=window.end.slice(0,7)){
    months.push(cursor.toISOString().slice(0,7));
    cursor.setUTCMonth(cursor.getUTCMonth()+1);
  }
  return months;
}

export function academicScope<T extends Learner>(
  settings:AcademicSettings, term:Term, category:string, month:string, students:readonly T[], grades:readonly GradeLink[],
) {
  const current=term.year===settings.year&&term.semester===settings.semester;
  const eligible=new Map(students.filter(s=>!category||reportCategory(s.gender)===category).map(s=>[s.id,s]));
  const members=new Map<string,Map<string,T>>();
  function add(classId:string, student:T){
    const roster=members.get(classId)||new Map<string,T>();
    roster.set(student.id,student);
    members.set(classId,roster);
  }
  if(current)for(const student of eligible.values()){
    if(student.classId&&isClassMember(student,student.classId))add(student.classId,student);
  }
  const historicalSubjects=new Set<string>();
  if(!current)for(const grade of grades){
    if(grade.year!==term.year||grade.semester!==term.semester)continue;
    const student=eligible.get(grade.studentId);
    if(!student)continue;
    historicalSubjects.add(grade.subjectId);
    if(grade.classId)add(grade.classId,student);
  }
  const window=academicWindow(settings,term);
  return {
    current,historicalSubjects,members,
    admitsClass:(id:string)=>(current&&!category)||members.has(id),
    admitsDate:(date:string)=>!!window&&date>=window.start&&date<=window.end&&(!month||date.startsWith(month+'-')),
  };
}
