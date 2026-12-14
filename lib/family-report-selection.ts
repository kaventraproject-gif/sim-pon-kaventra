import {academicTerms,academicWindow} from './academic-scope';
import {summarizeKitabGrades} from './grade-summary';
import {termKey} from './report-data';

type Term={year:string;semester:string};
type FamilyGrade=Term & {studentId:string;subjectId:string;classId?:string;reportClassName?:string;final:number;kkm?:number;scores?:Record<string,number>;note?:string};
type Student={id:string;classId:string};
type Classroom={id:string;name:string};

export function familyReportTerms(settings:Parameters<typeof academicTerms>[0],grades:FamilyGrade[],studentId:string) {
 return academicTerms(settings,grades.filter(grade=>grade.studentId===studentId));
}

export function familyReportSelection<T extends FamilyGrade,S extends Student>(
 data:{settings:Parameters<typeof academicTerms>[0];grades:T[];classes:Classroom[]},student:S|undefined,term:Term,
) {
 const {records,average}=summarizeKitabGrades(data.grades,student?.id||'',termKey(term));
 const active=termKey(data.settings)===termKey(term);
 const historicalNames=[...new Set(records.map(grade=>grade.reportClassName).filter((name):name is string=>Boolean(name)))];
 const className=active?data.classes.find(room=>room.id===student?.classId)?.name:
  historicalNames.length?historicalNames.join(', '):undefined;
 return {records,average,active,className,window:academicWindow(data.settings,term)};
}
