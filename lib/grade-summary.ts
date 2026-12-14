export type GradeForAverage = {
  id?: string;
  studentId: string;
  subjectId: string;
  year: string;
  semester: string;
  final: number;
};

export function summarizeKitabGrades<T extends GradeForAverage>(
  grades: readonly T[], studentId: string, period: string,
) {
  const bySubject = new Map<string, T>();
  for (const grade of grades) {
    if (grade.studentId !== studentId || JSON.stringify([grade.year, grade.semester]) !== period ||
        !grade.subjectId || !Number.isFinite(grade.final) || grade.final < 0 || grade.final > 100) continue;
    const canonicalId = [grade.studentId, grade.subjectId, grade.year, grade.semester].join(':');
    const previous = bySubject.get(grade.subjectId);
    // Prefer the canonical record over a legacy duplicate. Otherwise use the last stored valid value.
    if (!previous || previous.id !== canonicalId || grade.id === canonicalId) {
      bySubject.set(grade.subjectId, grade);
    }
  }
  const records = [...bySubject.values()];
  const average = records.length ? records.reduce((total, grade) => total + grade.final, 0) / records.length : null;
  return {records, average};
}

type ClassGrade = GradeForAverage & {classId?:string};
type GradeStudent = {id:string;classId:string};

export function classSubjectAverages(grades:readonly ClassGrade[], students:readonly GradeStudent[], period:string) {
  const studentClasses=new Map(students.map(student=>[student.id,student.classId]));
  const byClass=new Map<string,Map<string,ClassGrade[]>>();
  for(const grade of grades){
    const classId=grade.classId||studentClasses.get(grade.studentId);
    if(!classId||JSON.stringify([grade.year,grade.semester])!==period)continue;
    const members=byClass.get(classId)||new Map<string,ClassGrade[]>();
    const entries=members.get(grade.studentId)||[];
    entries.push(grade);
    members.set(grade.studentId,entries);
    byClass.set(classId,members);
  }
  const output=new Map<string,Map<string,number>>();
  for(const [classId,members] of byClass){
    const totals=new Map<string,{sum:number;count:number}>();
    for(const [studentId,entries] of members){
      for(const grade of summarizeKitabGrades(entries,studentId,period).records){
        const value=totals.get(grade.subjectId)||{sum:0,count:0};
        value.sum+=grade.final;
        value.count++;
        totals.set(grade.subjectId,value);
      }
    }
    output.set(classId,new Map([...totals].map(([subjectId,{sum,count}])=>[subjectId,sum/count])));
  }
  return output;
}
