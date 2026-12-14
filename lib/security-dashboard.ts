import { jakartaDate, leaveStatuses, positionTrips, violationCategory } from './operations';
import { isActiveStudent } from './student-profile';

type Student={id:string;name:string;status?:string;position?:string};
type Position={id?:string;studentId:string;date:string;status:string;detail?:string;returnDate?:string};
type Violation={studentId:string;date:string;kind?:string;category?:string;type?:string;title?:string;detail?:string};
export type SecurityData={students:Student[];positions:Position[];positionEvents?:Parameters<typeof positionTrips>[0];violations:Violation[]};
export type SecurityPeriod={date:string;mode:'date'|'month'};

export function securityPeriodStart({date,mode}:SecurityPeriod) {
 return mode==='month'?date.slice(0,7)+'-01':date;
}

export function securitySummary(data:SecurityData,period:SecurityPeriod) {
 const roster=new Map(data.students.map(student=>[student.id,student]));
 const latestPosition=new Map<string,Position>();
 const daily=new Map<string,number>();
 const start=securityPeriodStart(period);
 const home=new Map<string,{id:string;name:string;date:string;detail:string}>();
 for(const row of data.positions){
  const student=roster.get(row.studentId);
  if(!student)continue;
  if(!latestPosition.has(row.studentId)||latestPosition.get(row.studentId)!.date<=row.date)latestPosition.set(row.studentId,row);
  if(!leaveStatuses.some(status=>status===row.status))continue;
  daily.set(row.date,(daily.get(row.date)||0)+1);
  if(row.status==='Pulang'&&row.date>=start&&row.date<=period.date&&(!home.has(student.id)||home.get(student.id)!.date<=row.date))
   home.set(student.id,{id:student.id,name:student.name,date:row.date,detail:[row.detail,row.returnDate&&'Batas kembali '+row.returnDate].filter(Boolean).join(' · ')});
 }
 const trips=positionTrips(data.positionEvents||[]);
 const latestTrip=new Map<string,typeof trips[number]>();
 for(const trip of trips)if(!latestTrip.has(trip.studentId))latestTrip.set(trip.studentId,trip);
 const openTrips=[...latestTrip.values()].filter(trip=>!trip.returned&&roster.has(trip.studentId));
 const active=data.students.filter(student=>isActiveStudent(student.status));
 let onLeave=0,inside=0;
 for(const student of active){
  const trip=latestTrip.get(student.id), latest=latestPosition.get(student.id);
  const eventDate=trip?jakartaDate(trip.returned?.at||trip.at):'';
  const status=trip&&(!latest||(trip.returned?eventDate>=latest.date:eventDate>latest.date))?(trip.returned?'Di pondok':'Di luar pondok'):
   latest?.status||student.position;
  if(status?.toLowerCase()==='di pondok')inside++;
  if(leaveStatuses.some(leave=>leave===status)||(status?.toLowerCase()==='izin pulang'))onLeave++;
 }
 const violations={Ringan:0,Sedang:0,Berat:0};
 for(const row of data.violations){
  if(row.kind==='Remisi'||row.date<start||row.date>period.date)continue;
  const category=violationCategory(row);
  if(category==='Ringan'||category==='Sedang'||category==='Berat')violations[category]++;
 }
 return {
  boyong:data.students.filter(student=>student.status==='Boyong').map(student=>({id:student.id,name:student.name,date:'',detail:'Status administrasi Boyong'})),
  home:[...home.values()].sort((a,b)=>b.date.localeCompare(a.date)),
  outside:openTrips.map(trip=>({id:trip.studentId,name:roster.get(trip.studentId)!.name,date:jakartaDate(trip.at),
   detail:[trip.destination,trip.reason,trip.note].filter(Boolean).join(' · ')})),
  violations,daily,total:roster.size,onLeave,inside,
 };
}

const dayMs=86400000;
export function permissionTrend(daily:Map<string,number>,period:SecurityPeriod) {
 const end=Date.parse(period.date+'T12:00:00Z');
 const start=period.mode==='month'?Date.parse(securityPeriodStart(period)+'T12:00:00Z'):end-6*dayMs;
 const days=Array.from({length:Math.max(0,Math.round((end-start)/dayMs)+1)},(_,i)=>{
  const date=new Date(start+i*dayMs).toISOString().slice(0,10);
  return {date,izin:daily.get(date)||0};
 });
 const previousDate=new Date(end-dayMs).toISOString().slice(0,10);
 const today=daily.get(period.date)||0, yesterday=daily.get(previousDate)||0;
 const max=Math.max(0,...days.map(row=>row.izin));
 return {days,previousDate,today,yesterday,max,peak:days.filter(row=>max>0&&row.izin===max).map(row=>row.date)};
}
