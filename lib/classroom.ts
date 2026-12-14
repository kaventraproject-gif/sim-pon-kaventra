export function isClassMember(student: { classId: string; status?: string }, classId: string) {
  return student.classId === classId && student.status !== 'Alumni' && student.status !== 'Boyong';
}

type RollMember = {id:string;name:string;classId:string;rollNumber?:string|number};
const rollValue=(value:RollMember['rollNumber'])=>Number(value)||0;

export function nextRollNumber(students: readonly RollMember[], classId:string, exceptId='') {
 return String(students.reduce((max,row)=>row.classId===classId&&row.id!==exceptId?Math.max(max,rollValue(row.rollNumber)):max,0)+1);
}

export function initializeRollNumbers(students:RollMember[], classId:string, exceptId='') {
 if(!classId)return;
 let next=Number(nextRollNumber(students,classId,exceptId));
 const missing=students.filter(row=>row.classId===classId&&row.id!==exceptId&&!rollValue(row.rollNumber))
  .sort((a,b)=>a.name.localeCompare(b.name,'id',{sensitivity:'base'})||a.id.localeCompare(b.id,'id',{numeric:true}));
 for(const member of missing)member.rollNumber=String(next++);
}

export function duplicateRollNumber(students:readonly RollMember[], student:RollMember) {
 const value=rollValue(student.rollNumber);
 return value>0&&students.some(row=>row.id!==student.id&&row.classId===student.classId&&rollValue(row.rollNumber)===value);
}
