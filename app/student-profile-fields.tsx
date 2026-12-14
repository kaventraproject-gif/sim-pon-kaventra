'use client';
import { classLabel } from './class-label';

import type { ChangeEvent, ReactNode } from 'react';
import {
  administrationStatuses, formalSchoolStatuses, membershipStatuses, isCommitteeMember,
  studentProfileTextLimits, type StudentProfileDetails,
} from '../lib/student-profile';

type StudentValue = StudentProfileDetails & {
  id?: string; name?: string; nameArabic?: string; gender?: string; classId?: string;
  room?: string; status?: string; rollNumber?: string | number;
  guardianLoginUsername?: string; guardianLoginStatus?: string;
  importSource?:string; officialNisp?:string; sourceNisp?:string; sourceClassName?:string; sourceInitialClassName?:string; sourceNote?:string; sourceRegistry?:string;
};

function Group({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset className="student-profile-group">
    <legend>{title}</legend>
    <div className="student-profile-grid">{children}</div>
  </fieldset>;
}

export default function StudentProfileFields({ value, classes, rooms, today, presence, onPhoto }: {
  value: StudentValue;
  classes: readonly { id: string; name: string }[];
  rooms: readonly { name: string }[];
  today: string;
  presence: string;
  onPhoto: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const registered = Boolean(value.id);
  const text = (label: string, name: keyof typeof studentProfileTextLimits, type = 'text') =>
    <label className="field">{label}<input name={name} type={type}
      defaultValue={value[name]} maxLength={studentProfileTextLimits[name]}/></label>;
  const date = (label: string, name: 'birth' | 'enrollmentDate' | 'registrationDate') =>
    <label className="field">{label}<input name={name} type="date"
      defaultValue={value[name] || (!registered && name === 'registrationDate' ? today : '')}/></label>;
  const options = (label: string, name: string, choices: readonly string[], selected = '', required = false) =>
    <label className="field">{label}<select name={name} defaultValue={selected} required={required}>
      <option value="" disabled={required}>Pilih {label.toLowerCase()}</option>
      {selected && !choices.includes(selected) && <option value={selected}>{selected}</option>}
      {choices.map(choice => <option key={choice}>{choice}</option>)}
    </select></label>;
  const classroom = (label: string, name: 'initialClassId' | 'classId', required = false) =>
    <label className="field">{label}<select name={name} defaultValue={value[name] || ''} required={required}>
      <option value="" disabled={required}>{required ? 'Pilih kelas' : 'Belum diisi'}</option>
      {value[name] && !classes.some(row => row.id === value[name]) &&
        <option value={value[name]}>{value[name]} (kelas lama)</option>}
      {classes.map(row => <option key={row.id} value={row.id}>{classLabel(row.name)}</option>)}
    </select></label>;

  return <div className="student-profile-sections">
    <Group title="Identitas Santri">
      <label className="field">NIK santri<input name="nik" inputMode="numeric" pattern="[0-9]{16}"
        maxLength={16} defaultValue={value.nik}/></label>
      {value.importSource&&/^putr[ai]-temp-/.test(value.id||'') ? <label className="field">NISP<input name="officialNisp" defaultValue={value.officialNisp} placeholder="Belum diisi" maxLength={95}/></label> : <label className="field">NISP<input name="nim" defaultValue={value.id} readOnly={registered} required
        minLength={3} maxLength={100} pattern="[A-Za-z0-9_.\-]{3,100}"/></label>}
      <label className="field">Nama lengkap santri<input name="name" defaultValue={value.name} maxLength={160} required/></label>
      {options('Jenis kelamin', 'gender', ['Laki-laki', 'Perempuan'], value.gender || 'Laki-laki', true)}
      {text('Tempat lahir', 'birthPlace')}
      {date('Tanggal lahir', 'birth')}
      {text('Nomor HP santri', 'studentPhone', 'tel')}
      {date('Tanggal masuk pondok', 'enrollmentDate')}
      {classroom('Kelas awal masuk pondok', 'initialClassId')}
      <label className="field">Foto santri<input type="file" accept="image/png,image/jpeg,image/webp" onChange={onPhoto}/></label>
    </Group>
    <Group title="Data Pendidikan">
      {classroom('Kelas pondok saat ini', 'classId', !value.importSource)}
      <label className="field">Nomor absen di kelas<input name="rollNumber" defaultValue={value.rollNumber} inputMode="numeric" maxLength={12}/></label>
      {value.importSource&&<>
       <label className="field">Kelas dari Excel<input name="sourceClassName" defaultValue={value.sourceClassName} maxLength={160}/></label>
       <label className="field">Kelas awal dari Excel<input name="sourceInitialClassName" defaultValue={value.sourceInitialClassName} maxLength={160}/></label>
      </>}
      {text('Kelas formal', 'formalClass')}
      {text('Nama sekolah formal', 'formalSchool')}
      <label className="field">Status sekolah formal
        <select name="formalSchoolStatus" defaultValue={formalSchoolStatuses.find(status => status === value.formalSchoolStatus) ?? ''}>
          <option value="" disabled hidden>Pilih status sekolah formal</option>
          {formalSchoolStatuses.map(status => <option key={status} value={status}>{status}</option>)}
        </select>
      </label>
    </Group>
    <Group title="Data Orang Tua">
      {text('Nama ayah', 'fatherName')}{text('Pekerjaan ayah', 'fatherOccupation')}
      {text('Nama ibu', 'motherName')}{text('Pekerjaan ibu', 'motherOccupation')}
    </Group>
    <Group title="Data Wali Santri">
      {text('Nama wali', 'guardian')}{text('Status hubungan wali', 'guardianRelation')}
      {text('Nomor telepon wali', 'phone', 'tel')}{text('Pekerjaan wali', 'guardianOccupation')}
    </Group>
    <Group title="Alamat Santri">
      {text('RT', 'rt')}{text('RW', 'rw')}{text('Dusun', 'hamlet')}{text('Desa / Kelurahan', 'village')}
      {text('Kecamatan', 'district')}{text('Kabupaten / Kota', 'city')}{text('Provinsi', 'province')}
      <label className="field full">Alamat lengkap<textarea name="address" defaultValue={value.address} maxLength={600} rows={2}/></label>
    </Group>
    <Group title="Data Administrasi">
      {date('Tanggal pendataan', 'registrationDate')}
      {value.importSource&&<>
       {value.sourceNisp&&<div className="field">NISP dari Excel<output>{value.sourceNisp}</output></div>}
       {value.sourceRegistry&&<div className="field">Nomor/tahun dari Excel<output>{value.sourceRegistry}</output></div>}
       <label className="field full">Keterangan dari Excel<textarea name="sourceNote" defaultValue={value.sourceNote} maxLength={600}/></label>
      </>}
      {options('Status administrasi', 'administrationStatus', administrationStatuses, value.administrationStatus || (!registered ? 'Belum lengkap' : ''))}
    </Group>
    <Group title="Status Santri">
      <label className="field">Status pengurus
        <select name="committeeStatus" defaultValue={isCommitteeMember(value) ? 'Pengurus' : ''}>
          <option value="">Bukan pengurus</option>
          <option value="Pengurus">Pengurus</option>
        </select>
      </label>
      <label className="field">Status mengajar
        <select name="teachingStatus" defaultValue={value.teachingStatus || ''}>
          <option value="">Tidak mengajar</option>
          <option value="Pengajar">Pengajar</option>
        </select>
      </label>
      {options('Status keanggotaan', 'status', membershipStatuses, value.status || 'Aktif', true)}
      <div className="field">Status keberadaan <output>{presence}</output></div>
    </Group>
    <Group title="Data Rapor, Kamar, dan Akun">
      <label className="field">Nama Arab<input dir="rtl" name="nameArabic" maxLength={160} defaultValue={value.nameArabic}/></label>
      {options('Kamar', 'room', rooms.map(room => room.name), value.room, rooms.length > 0 && !value.importSource)}
      <label className="field">{registered ? 'Password baru (opsional)' : 'Password login santri'}
        <input name="password" type="password" autoComplete="new-password" minLength={10} required={!registered}/>
      </label>
    </Group>
    <Group title="Login Orang Tua / Wali">
      {value.guardianLoginStatus==='Kelola di Manajemen Akun' ? <p>{value.guardianLoginStatus}</p> : <>
        <label className="field">Username wali<input name="guardianLoginUsername"
          placeholder={value.guardianLoginUsername||'Bawaan: NISP santri'} maxLength={95}/></label>
        <label className="field">Password baru wali<input name="guardianLoginPassword" type="password"
          autoComplete="new-password" minLength={10}/></label>
        <small className="full">Bawaan akun baru: NISP dan tanggal lahir santri (DDMMYYYY). Kosongkan isian untuk mempertahankan pengaturan.</small>
      </>}
    </Group>
  </div>;
}
