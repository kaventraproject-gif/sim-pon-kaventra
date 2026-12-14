import { termKey } from './report-data';
import { assignedClasses, canSeeStudent, classGuardianId, guardianClasses } from './roles';
import { canManageAttendance, leaveStatuses } from './operations';

const studentRecords = ['attendance', 'grades', 'payments', 'achievements', 'violations', 'positions'];

export function scopedData(state: any, account: any, role: string) {
  const students = state.students.filter((student: any) => canSeeStudent(state, account, student));
  const visibleIds = new Set(students.map((student: any) => student.id));
  const security = role === 'PIC Keamanan';
  const teacher = role === 'Pengajar';
  const family = role === 'Orang Tua' || role === 'Santri';
  const waliClassIds = guardianClasses(state, account);
  const classes = new Set<string>([...students.map((s: any) => s.classId), ...assignedClasses(state, account), ...waliClassIds]);
  const assignments = security ? [] : state.assignments.filter((a: any) => classes.has(a.classId) && (!teacher || a.teacherId === account.teacherId ||
    state.teacherRequests?.some((r: any) => r.assignmentId === a.id && r.substituteId === account.teacherId && r.status === 'Disetujui')));
  const assignmentsById = new Set(assignments.map((a: any) => a.id));
  const teacherIds = new Set(assignments.map((a: any) => a.teacherId));
  for(const request of state.teacherRequests||[]) if(request.substituteId && request.status==='Disetujui' && assignmentsById.has(request.assignmentId))teacherIds.add(request.substituteId);
  const subjectIds = new Set(assignments.map((a: any) => a.subjectId));
  const data: any = {
    settings: state.settings, demo: state.demo,
    students: students.map((s: any) => {
      if (family) {
        const safe = { ...s, history: s.history || [] };
        delete safe.password;
        delete safe.username;
        return safe;
      }
      const { id, name, classId, status, room, position, gender, photo } = s;
      return { id, name, classId, status, room, position, gender, photo, ...(['Pengajar','Wali Kelas'].includes(role)?{nameArabic:s.nameArabic,rollNumber:s.rollNumber,reportConduct:s.reportConduct}:{}) };
    }),
    teachers: state.teachers.filter((t: any) => teacherIds.has(t.id) || (teacher && t.id === account.teacherId))
      .map((t: any) => ({ id: t.id, name: t.name })),
    classes: state.classes.filter((c: any) => classes.has(c.id))
      .map(({ leaderStudentId, ...classroom }: any) => classroom),
    subjects: state.subjects.filter((s: any) => subjectIds.has(s.id) || (family && state.grades.some((g: any) => visibleIds.has(g.studentId) && g.subjectId === s.id))),
    assignments, accounts: [], audit: [],
    rooms: ['Wali Kelas','Ketua Kamar'].includes(role) ? state.rooms.filter((r: any) => students.some((s: any) => s.room === r.name)) : [],
    holidays: state.holidays.filter((h: any) => h.classId === 'all' || classes.has(h.classId)),
    teacherAttendance: teacher || ['Wali Kelas', 'Ketua Kamar'].includes(role)
      ? state.teacherAttendance.filter((a: any) => assignmentsById.has(a.assignmentId)) : [],
  };
  data.fans = (state.fans || []).filter((f: any) => data.subjects.some((s: any) => s.fanId === f.id));
  for (const key of studentRecords) {
    data[key] = state[key].filter((x: any) => visibleIds.has(x.studentId));
    if(family&&key==='positions')data[key]=data[key].map(({recorderName,recorderRole,recordedBy,updatedBy,...visible}:any)=>visible);
    if(family&&key==='violations')data[key]=data[key].map(({actor,actorId,actorRole,updatedBy,...visible}:any)=>visible);
  }
  if(role==='Orang Tua'){
    data.classes=data.classes.map((room:{id:string;name:string;wali?:string;waliTeacherId?:string})=>({
      ...room,wali:state.teachers.find((teacher:{id:string})=>teacher.id===classGuardianId(state,room))?.name||room.wali||'',
    }));
    const classNames=new Map(state.classes.map((room:{id:string;name:string})=>[room.id,room.name]));
    const studentClasses=new Map(students.map((student:{id:string;classId:string})=>[student.id,student.classId]));
    data.grades=data.grades.map((grade:typeof data.grades[number])=>{
      const key=termKey(grade);
      const archive=state.classArchives?.[key];
      const archived=grade.classId?archive?.find((room:{id:string})=>room.id===grade.classId):
        archive?.find((room:{members:{id:string}[]})=>room.members.some(member=>member.id===grade.studentId));
      const reportClassName=archived?.name||(grade.classId?classNames.get(grade.classId):
        key===termKey(state.settings)?classNames.get(studentClasses.get(grade.studentId)||''):undefined);
      return {...grade,reportClassName};
    });
  }
  const canSeePosition = security || (family && state.settings.familyPositionVisible !== false);
  data.positionEvents = canSeePosition ? (state.positionEvents || []).filter((event: any) => visibleIds.has(event.studentId))
    .map((event: any) => {
      if (!family) return event;
      const { actorId, actor, ...visible } = event;
      return visible;
    }) : [];
  if (family && !canSeePosition) {
    data.positions = [];
    for (const student of data.students) delete student.position;
  }
  if (!family) data.payments = [];
  if (security) for (const key of ['attendance', 'grades', 'achievements']) data[key] = [];
  if (teacher) {
    data.teacherId = account.teacherId;
    data.waliClassIds = waliClassIds;
    data.allTeacherSchedules = state.assignments.map((a: any) => ({
      id: a.id, teacher: state.teachers.find((t: any) => t.id === a.teacherId)?.name,
      subject: state.subjects.find((s: any) => s.id === a.subjectId)?.name,
      className: state.classes.find((c: any) => c.id === a.classId)?.name, day: a.day, time: a.time, end: a.end,
    }));
    data.teacherRequests = (state.teacherRequests || []).filter((r: any) => Boolean(account.teacherId) &&
      (r.teacherId === account.teacherId || r.substituteId === account.teacherId))
      .map(({ submittedBy, reviewedBy, substituteRespondedBy, ...request }: any) => request);
    data.sessionOverrides=(state.teacherRequests||[]).filter((r:any)=>r.status==='Disetujui'&&assignmentsById.has(r.assignmentId)).map(({assignmentId,date,status,substituteId}:any)=>({assignmentId,date,status,substituteId}));
    data.attendance = state.attendance.filter((x: any) => canManageAttendance(state, account, x, 'attendance'));
    data.teacherAttendance = state.teacherAttendance.filter((x: any) => canManageAttendance(state, account, x, 'teacherAttendance'));
    data.grades = data.grades.filter((x: any) => x.teacherId === account.teacherId);
    data.achievements = [];
    data.violations = [];
    data.positions = [];
  }
  return data;
}

export function overduePermissions(state: any, today: string) {
  const latest = new Map<string, any>();
  for (const entry of state.positions) {
    const previous = latest.get(entry.studentId);
    if (!previous || entry.date >= previous.date) latest.set(entry.studentId, entry);
  }
  return [...latest.values()].filter(entry => leaveStatuses.some(status=>status===entry.status) && entry.returnDate && entry.returnDate < today);
}
