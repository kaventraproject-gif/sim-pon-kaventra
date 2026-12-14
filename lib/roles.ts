export const accountRoles = ['Admin', 'Pengajar', 'Orang Tua', 'PIC Keamanan', 'Santri', 'Wali Kelas', 'Ketua Kamar'] as const;
export type Role = typeof accountRoles[number];
export const primaryRoles = accountRoles.slice(0, 5);

const slugs: Record<Role, string> = {
  Admin: 'admin', Pengajar: 'pengajar', 'Orang Tua': 'orang-tua',
  'PIC Keamanan': 'keamanan', Santri: 'santri', 'Wali Kelas': 'wali-kelas', 'Ketua Kamar': 'ketua-kamar',
};

export const preapprovedInvitationRoles = ['Pengajar','Orang Tua','PIC Keamanan','Santri'] as const;

export function delegatedInvitationRole(account: any): string {
  return account?.canInviteOwnRole === true && (account.role === 'Pengajar' || account.role === 'PIC Keamanan')
    ? account.role : '';
}

export const platformLinkRoles = ['Pengajar', 'Orang Tua', 'PIC Keamanan'] as const;

export const identityPortals = { pengajar: 'Pengajar', keamanan: 'PIC Keamanan', santri: 'Santri' } as const;

export function loginIdentity(state: any, account: any): string {
  if (account?.role === 'Pengajar') return String(state.teachers.find((t: any) => t.id === account.teacherId)?.nip || '');
  if (account?.role === 'PIC Keamanan') return String(account.nik || '');
  if (account?.role === 'Santri') return account.studentIds?.[0] || '';
  return '';
}

export function dashboardPath(role: string) {
  return primaryRoles.includes(role as Role) ? '/dashboard/' + slugs[role as Role] : '/';
}

export function getAccount(state: any, uid: string) {
  if (uid === state.owner) {
    return { ...state.accounts?.find((account: any) => account.userId === uid),
      userId: uid, name: state.profiles?.[uid]?.name || state.settings.admin, role: 'Admin', studentIds: [], classIds: [] };
  }
  return state.accounts?.find((account: any) => account.userId === uid && !account.deletedAt);
}

export function classGuardianId(state: any, classroom: any): string {
  if (Object.hasOwn(classroom, 'waliTeacherId')) return classroom.waliTeacherId;
  if (!classroom.wali) return '';
  const matches = state.teachers.filter((teacher: any) => teacher.name === classroom.wali);
  return matches.length === 1 ? matches[0].id : '';
}

export function guardianClasses(state: any, account: any): string[] {
  if (account?.role !== 'Pengajar' || !account.teacherId) return [];
  return state.classes.filter((classroom: any) => classGuardianId(state, classroom) === account.teacherId)
    .map((classroom: any) => classroom.id);
}

export function assignedClasses(state: any, account: any): string[] {
  if (!account) return [];
  if (account.role === 'Pengajar') {
    const assignments = new Set((state.teacherRequests || []).filter((r: any) =>
      r.status === 'Disetujui' && r.substituteId === account.teacherId).map((r: any) => r.assignmentId));
    return [...new Set<string>(state.assignments.filter((a: any) => a.teacherId === account.teacherId ||
      assignments.has(a.id)).map((a: any) => a.classId))];
  }
  return account.classIds || [];
}

export function canSeeStudent(state: any, account: any, student: any) {
  switch (account?.role) {
    case 'Admin':
    case 'PIC Keamanan': return true;
    case 'Orang Tua': return account.studentIds?.includes(student.id);
    case 'Santri': return account.studentIds?.length === 1 && account.studentIds[0] === student.id;
    case 'Pengajar': return assignedClasses(state, account).includes(student.classId) || guardianClasses(state, account).includes(student.classId);
    case 'Wali Kelas':
    case 'Ketua Kamar': return assignedClasses(state, account).includes(student.classId);
    default: return false;
  }
}

export function accountCanSignIn(state: any, uid: string) {
  const account = getAccount(state, uid);
  if (!account || account.active === false || account.registrationPending) return false;
  if (account.role === 'Pengajar') return state.teachers.some((t: any) => t.id === account.teacherId);
  if (account.role === 'Santri') return account.studentIds?.length === 1 && state.students.some((s: any) => s.id === account.studentIds[0]);
  if (account.role === 'Orang Tua') return state.students.some((s: any) => account.studentIds?.includes(s.id));
  return primaryRoles.includes(account.role);
}
