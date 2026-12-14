export const membershipStatuses = [
  'Santri Baru', 'Calon Santri', 'Aktif', 'Ketua Pondok', 'Pengurus', 'Nduduk', 'Ndalem', 'Dispen',
  'Ngaju', 'Santren', 'Sawah', 'Non Aktif', 'Boyong', 'Alumni', 'Dikeluarkan', 'Nonaktif Sementara', 'Meninggal Dunia',
] as const;
export const administrationStatuses = ['Lengkap', 'Belum lengkap', 'Menunggu verifikasi', 'Sudah diverifikasi'] as const;
export const formalSchoolStatuses = ['Belum lulus', 'Lulus'] as const;

export const studentProfileTextLimits = {
  nik: 16, registryNumber: 30, birthPlace: 120, studentPhone: 40, formalClass: 80, formalSchool: 160,
  fatherName: 160, fatherOccupation: 160, motherName: 160, motherOccupation: 160,
  guardianRelation: 80, rt: 10, rw: 10, hamlet: 120, village: 120, district: 120,
  city: 120, province: 120, guardian: 160, guardianOccupation: 160, phone: 40, address: 600,
} as const;

export type StudentProfileDetails = Partial<Record<keyof typeof studentProfileTextLimits |
  'birth' | 'enrollmentDate' | 'registrationDate' | 'initialClassId' |
  'formalSchoolStatus' | 'administrationStatus' | 'teachingStatus' | 'committeeStatus', string>>;

// Existing Pengurus memberships count until an admin explicitly overrides the flag.
export function isCommitteeMember(student: {status?: string; committeeStatus?: string}) {
  return (student.committeeStatus ?? student.status) === 'Pengurus';
}

export function updateStudentProfile(
  item: Record<string, unknown>,
  previous: StudentProfileDetails | undefined,
  classes: readonly { id: string }[],
  validateDate: (value: unknown) => boolean,
  previousMembership?: string,
) {
  for (const key of Object.keys(studentProfileTextLimits) as (keyof typeof studentProfileTextLimits)[]) {
    const value = item[key];
    if (value === undefined) {
      if (previous?.[key] !== undefined) item[key] = previous[key];
      continue;
    }
    if (typeof value !== 'string' || value.trim().length > studentProfileTextLimits[key])
      return 'Periksa panjang isian biodata, alamat, atau kontak.';
    item[key] = value.trim().normalize('NFC');
  }
  if (item.committeeStatus === undefined) {
    if (previous?.committeeStatus !== undefined) item.committeeStatus = previous.committeeStatus;
  } else if (item.committeeStatus !== 'Pengurus' && item.committeeStatus !== '') {
    return 'Pilih status pengurus yang tersedia.';
  }
  if (item.teachingStatus === undefined) {
    if (previous?.teachingStatus !== undefined) item.teachingStatus = previous.teachingStatus;
  } else if (item.teachingStatus !== 'Pengajar' && item.teachingStatus !== '') {
    return 'Pilih status mengajar yang tersedia.';
  }
  if (item.nik && (typeof item.nik !== 'string' || !/^\d{16}$/.test(item.nik)))
    return 'NIK santri harus 16 digit.';
  for (const key of ['birth', 'enrollmentDate', 'registrationDate'] as const) {
    const value = item[key];
    if (value === undefined) {
      if (previous?.[key] !== undefined) item[key] = previous[key];
    } else if (value !== '' && !validateDate(value)) {
      return 'Gunakan tanggal lahir, masuk pondok, atau pendataan yang valid.';
    }
  }
  for (const [key, options] of [
    ['formalSchoolStatus', formalSchoolStatuses], ['administrationStatus', administrationStatuses],
  ] as const) {
    const value = item[key];
    if (value === undefined) {
      if (previous?.[key] !== undefined) item[key] = previous[key];
    } else if (value !== '' && !options.some(option => option === value)) {
      return 'Pilih status sekolah dan kelengkapan administrasi yang tersedia.';
    }
  }
  if (item.initialClassId === undefined) {
    if (previous?.initialClassId !== undefined) item.initialClassId = previous.initialClassId;
  } else if (item.initialClassId !== '' && item.initialClassId !== previous?.initialClassId &&
             !classes.some(row => row.id === item.initialClassId)) {
    return 'Kelas awal masuk harus dipilih dari Data Kelas.';
  }
  item.status ??= previousMembership || 'Aktif';
  if (item.status !== previousMembership && !membershipStatuses.some(status => status === item.status))
    return 'Pilih status keanggotaan santri yang tersedia.';
  return '';
}

export function isInactiveStudent(status?: string) {
  return status === 'Non Aktif' || status === 'Nonaktif Sementara';
}

export function isActiveStudent(status?: string) {
  return status === 'Aktif' || status === 'Ketua Pondok' || status === 'Pengurus';
}

export function canAttendClass(status?: string) {
  return status === 'Santri Baru' || isActiveStudent(status);
}

export function studentPresenceLabel(position?: string) {
  if (!position || position === '—' || position === 'Belum terkonfirmasi') return 'Tidak Diketahui';
  if (position.toLowerCase() === 'di pondok') return 'Berada di Pondok';
  if (position === 'Pulang') return 'Izin Pulang';
  if (position === 'Izin keluar') return 'Izin Keluar';
  if (position === 'Rumah sakit') return 'Dirawat di Rumah Sakit';
  return position;
}
