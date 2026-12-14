import {membershipStatuses, studentProfileTextLimits, updateStudentProfile} from './student-profile';
import {validDate} from './operations';

type ImportState = {students:Record<string,any>[];classes:{id:string;name:string}[];trash?:{records?:{students?:Record<string,any>[]}}[]};
const text=(value:unknown)=>typeof value==='string'?value.trim().normalize('NFC'):'';
const key=(value:unknown)=>text(value).toLowerCase();
const nispPattern=/^[a-z0-9_.-]{3,95}$/i;
export const temporaryStudentId=(id:string)=>/^(?:putri|putra)-temp-[a-z0-9-]+$/i.test(id);

export function planStudentImport(state:ImportState,input:unknown) {
 if(!Array.isArray(input)||!input.length||input.length>500)throw Error('Jumlah baris impor harus antara 1 dan 500.');
 const known=[...state.students,...(state.trash||[]).flatMap(entry=>entry.records?.students||[])];
 const ids=new Set(known.flatMap(row=>[key(row.id),key(row.officialNisp)].filter(Boolean)));
 const sources=new Set(known.map(row=>key(row.importSource)).filter(Boolean));
 const identities=new Set(known.filter(row=>row.birth).map(row=>JSON.stringify([key(row.name),row.birth])));
 const added:Record<string,any>[]=[];
 const missingNisp:string[]=[], unresolvedClass:string[]=[], held:{source:string;reason:string}[]=[];
 let existing=0;
 for(const inputRow of input){
  const source=text(inputRow?.source);
  const name=text(inputRow?.name), rawNisp=text(inputRow?.nisp), birth=text(inputRow?.birth);
  const official=nispPattern.test(rawNisp)&&!temporaryStudentId(rawNisp)?rawNisp:'';
  const male=/^putra-2026-induk-[1-9]\d{0,4}$/.test(source);
  const id=official||(male?'putra-temp-':'putri-temp-')+source.replace(/[^a-z0-9-]/gi,'').toLowerCase();
  const identity=JSON.stringify([key(name),birth]);
  const status=text(inputRow?.status);
  if((!male&&!/^putri-2026-(?:aktif|baru|alumni)-[1-9]\d{0,4}$/.test(source))||!name||name.length>160||
   !(male?membershipStatuses.some(value=>value===status):['Aktif','Santri Baru','Alumni'].includes(status))){
   held.push({source:source||'Referensi kosong',reason:'Identitas atau status sumber tidak valid.'});continue;
  }
  if(ids.has(key(id))||sources.has(key(source))){
   existing++;continue;
  }
  if(birth&&identities.has(identity)){
   held.push({source,reason:'Nama dan tanggal lahir cocok dengan data lain.'});continue;
  }
  const classSource=text(inputRow.classSource).slice(0,160), initialClassSource=text(inputRow.initialClassSource).slice(0,160);
  const room=state.classes.filter(c=>!(male&&/^\d+$/.test(classSource))&&key(c.name)===key(classSource));
  const initial=state.classes.filter(c=>key(c.name)===key(initialClassSource));
  const student:Record<string,any>={id,name,gender:male?'Laki-laki':'Perempuan',status,classId:room.length===1?room[0].id:'',
   importSource:source,sourceClassName:classSource,sourceInitialClassName:initialClassSource,
   sourceNote:text(inputRow.sourceNote).slice(0,600),sourceNisp:official?'':rawNisp.slice(0,120),
   sourceRegistry:text(inputRow.sourceRegistry).slice(0,80),
   initialClassId:initial.length===1?initial[0].id:'',position:'Belum terkonfirmasi',room:'',birth,
   enrollmentDate:text(inputRow.enrollmentDate),registrationDate:text(inputRow.registrationDate),
   ...(official?{}:{officialNisp:''})};
  for(const [field,limit] of Object.entries(studentProfileTextLimits)){
   if(field==='nik'||field==='registryNumber')continue;
   const value=text(inputRow[field]);
   if(value.length>limit){held.push({source,reason:'Kolom '+field+' melebihi panjang yang didukung.'});break;}
   if(value)student[field]=value;
  }
  if(held.at(-1)?.source===source)continue;
  const error=updateStudentProfile(student,undefined,state.classes,validDate);
  if(error){held.push({source,reason:error});continue;}
  if(!official)missingNisp.push(source);
  if(!student.classId)unresolvedClass.push(source);
  added.push(student);ids.add(key(id));sources.add(key(source));if(birth)identities.add(identity);
 }
 return {added,report:{added:added.length,existing,missingNisp:missingNisp.length,unresolvedClass:unresolvedClass.length,held}};
}

const importedClassNames:Record<string,string>={
 'ibtida a':'1A','ibtida b':'1B','ibtida c':'1C',
 'tsani a':'2A','tsani b':'2B',
 'tsalis a':'3A','tsalis b':'3B','tsalist a':'3A','tsalist b':'3B',
 'robi a':'4A','robi b':'4B','khomis':'5',
};

const importedPutraClassNames:Record<string,string>={
 '1':'1 Tsanawiyah','2':'2 Tsanawiyah','3':'3tsanawiyah','4':'4','5':'5',
};

export function planImportedStudentClasses(state:ImportState,category:'Putra'|'Putri') {
 const putra=category==='Putra';
 const classNames=putra?importedPutraClassNames:importedClassNames;
 const matches:{studentId:string;classId:string;className:string}[]=[];
 const groups=new Map<string,{source:string;target:string;count:number}>();
 let waiting=0;
 for(const student of state.students){
  const sourceId=student.importSource||'';
  const eligible=putra
   ? student.gender==='Laki-laki'&&/^putra-2026-induk-\d+$/.test(sourceId)
   : student.gender==='Perempuan'&&/^putri-2026-(?:aktif|baru)-\d+$/.test(sourceId)&&
      (student.status==='Aktif'||student.status==='Santri Baru');
  if(student.classId||!eligible)continue;
  const source=text(student.sourceClassName)||'Kelas kosong di Excel';
  const label=classNames[key(source).replace(/['’]/g,'')];
  const targets=label?state.classes.filter(room=>key(room.name)===key(label)):[];
  if(targets.length===1)matches.push({studentId:student.id,classId:targets[0].id,className:targets[0].name});
  else waiting++;
  const target=targets.length===1?targets[0].name:'';
  const group=groups.get(source)||{source,target,count:0};
  group.count++;groups.set(source,group);
 }
 return {matches,waiting,groups:[...groups.values()].sort((a,b)=>(a.target||'~').localeCompare(b.target||'~','id',{numeric:true})||a.source.localeCompare(b.source,'id'))};
}
