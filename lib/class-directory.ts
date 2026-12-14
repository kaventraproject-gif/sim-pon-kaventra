import { isClassMember, initializeRollNumbers, nextRollNumber } from './classroom';
import { classGuardianId } from './roles';
import { reportCategory } from './report-signatures';
import { isActiveStudent } from './student-profile';
import { termKey } from './report-data';

export type Term = {year:string;semester:string};
export type Member = {id:string;name:string;gender?:string;classId:string;status?:string;room?:string;rollNumber?:string|number;history?:{date:string;classId?:string;room?:string;newClassId?:string;newRoom?:string;year?:string;semester?:string;action?:string}[]};
export type Classroom = {id:string;name:string;wali?:string;waliTeacherId?:string;leaderStudentId?:string};
type Roster = {id:string;name:string;guardian:string;leader:string;members:Member[]};
export type DirectoryState = {
 settings:Term & {reportPeriods?:Record<string,{start:string;end:string}>}; classes:Classroom[]; students:Member[]; teachers:{id:string;name:string}[];
 grades:(Term & {studentId:string;classId?:string})[];
 classArchives?:Record<string,Roster[]>;
};
export const promotable = (student:Member) => isActiveStudent(student.status);

function liveRosters(state:DirectoryState):Roster[] {
 const members=new Map<string,Member[]>();
 for(const student of state.students){
  if(!student.classId||!isClassMember(student,student.classId))continue;
  const list=members.get(student.classId)||[];
  list.push({id:student.id,name:student.name,gender:student.gender,classId:student.classId,rollNumber:student.rollNumber});
  members.set(student.classId,list);
 }
 const teachers=new Map(state.teachers.map(teacher=>[teacher.id,teacher.name]));
 return state.classes.map(room=>{
  const roster=members.get(room.id)||[];
  initializeRollNumbers(roster,room.id);
  return {id:room.id,name:room.name,guardian:teachers.get(classGuardianId(state,room)||'')||room.wali||'',
   leader:roster.find(student=>student.id===room.leaderStudentId)?.name||'',members:roster};
 });
}

export function archiveClassTerm(state:DirectoryState) {
 const key=termKey(state.settings);
 if(!key)return;
 state.classArchives??={};
 state.classArchives[key]=liveRosters(state);
}

export function classDirectory(state:DirectoryState,term:Term,category:string) {
 const key=termKey(term), current=key===termKey(state.settings);
 const archive=state.classArchives?.[key];
 let rosters=current?liveRosters(state):archive;
 if(!rosters){
  const students=new Map(state.students.map(student=>[student.id,student]));
  const rooms=new Map(state.classes.map(room=>[room.id,room]));
  const byClass=new Map<string,Map<string,Member>>();
  for(const grade of state.grades){
   if(!grade.classId||termKey(grade)!==key)continue;
   const student=students.get(grade.studentId);
   if(!student)continue;
   const list=byClass.get(grade.classId)||new Map<string,Member>();
   list.set(student.id,{id:student.id,name:student.name,gender:student.gender,classId:grade.classId});
   byClass.set(grade.classId,list);
  }
  rosters=[...byClass].map(([id,members])=>({id,name:rooms.get(id)?.name||id,guardian:'',leader:'',members:[...members.values()]}));
 }
 const rows=rosters.map(row=>({...row,members:row.members.filter(member=>!category||reportCategory(member.gender)===category)}))
  .filter(row=>!category||row.members.length).sort((a,b)=>a.name.localeCompare(b.name,'id',{numeric:true}));
 return {rows,current,fromGrades:!current&&!archive};
}

export function nextSchoolYear(year:string) {
 const match=/^(\d{4})\s*[/\-]\s*(\d{4})$/.exec(year);
 if(!match||Number(match[2])!==Number(match[1])+1||Number(match[2])>=9999)return '';
 return match[2]+'/'+(Number(match[2])+1);
}

function setMembership(state:DirectoryState,student:Member,destination:string,date:string,graduate=false) {
 student.history=[...(student.history||[]),{date,classId:student.classId,room:student.room,newClassId:destination,newRoom:student.room,
  year:state.settings.year,semester:state.settings.semester,action:graduate?'Lulus':destination?'Pindah kelas':'Lepas keanggotaan'}];
 student.classId=destination;
 student.rollNumber='';
 if(graduate)student.status='Alumni';
}

function clearClassLeaders(state:DirectoryState) {
 const students=new Map(state.students.map(student=>[student.id,student]));
 for(const room of state.classes){
  const leader=students.get(room.leaderStudentId||'');
  if(leader&&!isClassMember(leader,room.id))room.leaderStudentId='';
 }
}

export function changeClassMember(state:DirectoryState,input:unknown,date:string) {
 const item=input as {studentId?:unknown;sourceId?:unknown;destinationId?:unknown};
 if(!item||typeof item.studentId!=='string'||typeof item.sourceId!=='string'||typeof item.destinationId!=='string')
  return 'Data keanggotaan tidak valid.';
 const student=state.students.find(row=>row.id===item.studentId);
 if(!student||student.classId!==item.sourceId||!isClassMember(student,student.classId))
  return 'Keanggotaan santri telah berubah atau tidak aktif.';
 if(item.destinationId===item.sourceId||(item.destinationId&&!state.classes.some(room=>room.id===item.destinationId)))
  return 'Pilih kelas tujuan yang valid.';
 initializeRollNumbers(state.students,item.destinationId);
 setMembership(state,student,item.destinationId,date);
 if(item.destinationId)student.rollNumber=nextRollNumber(state.students,item.destinationId,student.id);
 clearClassLeaders(state);
 return '';
}

export function planClassRollover(state:DirectoryState,input:unknown) {
 const item=input as {source?:Term;target?:Term;destinations?:Record<string,string>};
 const year=nextSchoolYear(state.settings.year);
 if(!item?.source||termKey(item.source)!==termKey(state.settings))
  throw Error('Periode aktif berubah. Muat ulang sebelum menyimpan.');
 const target=item.target??{year,semester:'Ganjil'};
 if(!item.target&&(state.settings.semester!=='Genap'||!year))
  throw Error('Pilih periode tujuan untuk kenaikan kelas.');
 if(item.target&&(!state.settings.reportPeriods?.[termKey(target)]||termKey(target)===termKey(state.settings)))
  throw Error('Pilih periode tujuan yang terdaftar dan berbeda dari periode aktif.');
 if(state.classArchives?.[termKey(target)]||(item.target&&state.grades.some(grade=>termKey(grade)===termKey(target))))
  throw Error('Periode tujuan sudah memiliki arsip kelas atau nilai.');
 const raw=item.destinations;
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('Pilih kebijakan untuk setiap kelas.');
 const rooms=new Set(state.classes.map(room=>room.id));
 const eligible=state.students.filter(student=>rooms.has(student.classId)&&promotable(student));
 const sources=new Set(eligible.map(student=>student.classId));
 const destinations=new Map(Object.entries(raw));
 if(destinations.size!==sources.size||[...destinations].some(([source,destination])=>
  !sources.has(source)||typeof destination!=='string'||!(['stay','graduate'].includes(destination)||destination!==source&&destination.startsWith('class:')&&rooms.has(destination.slice(6))&&destination.slice(6)!==source)))
  throw Error('Tentukan tujuan yang valid untuk setiap kelas berisi santri aktif.');
 const moves=eligible.flatMap(student=>{
  const choice=destinations.get(student.classId);
  if(!choice||choice==='stay')return [];
  return [{student,destination:choice==='graduate'?student.classId:choice.slice(6),graduate:choice==='graduate'}];
 });
 return {target,moves,promoted:moves.filter(move=>!move.graduate).length,graduated:moves.filter(move=>move.graduate).length,staying:eligible.length-moves.length};
}

export function applyClassRollover(state:DirectoryState,plan:ReturnType<typeof planClassRollover>,date:string) {
 archiveClassTerm(state);
 for(const move of plan.moves)setMembership(state,move.student,move.destination,date,move.graduate);
 clearClassLeaders(state);
 Object.assign(state.settings,plan.target);
}
