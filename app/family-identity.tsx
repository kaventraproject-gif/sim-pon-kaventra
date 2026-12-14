'use client';
import type {StudentProfileDetails} from '../lib/student-profile';
type Child=StudentProfileDetails&{id:string;name:string;nameArabic?:string;gender?:string;status?:string;room?:string;rollNumber?:string|number;photo?:string;classId:string};

type AdminDetails = { initialClass?: string; presence: string };
const localDate=new Intl.DateTimeFormat('id-ID',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
function showDate(value?:string) {
 const time=new Date((value||'')+'T12:00:00Z');
 return Number.isFinite(+time)?localDate.format(time):undefined;
}

export default function FamilyIdentity({student,className,adminDetails}:{student?:Child;className?:string;adminDetails?:AdminDetails}) {
 if(!student)return <section className="glass padding"><p>Belum ada santri yang tertaut ke akun ini.</p></section>;
 const birth=[student.birthPlace,showDate(student.birth)].filter(Boolean).join(', ');
 const locality=[student.rt&&'RT '+student.rt,student.rw&&'RW '+student.rw,student.hamlet,student.village,
  student.district,student.city,student.province].filter(Boolean).join(', ');
 const groups=[
  ['Data diri',[['Nama lengkap',student.name],['Nama Arab',student.nameArabic],['NIS',student.id],
    ...(adminDetails ? [['Tempat lahir',student.birthPlace],['Tanggal lahir',showDate(student.birth)]] : [['Tempat dan tanggal lahir',birth]]),['Jenis kelamin',student.gender],['Telepon santri',student.studentPhone]]],
  ['Pendidikan dan kepesantrenan',[['Kelas',className],['Nomor absen di kelas',student.classId ? student.rollNumber : undefined],['Kamar',student.room],
    ['Status keanggotaan',student.status],['Tanggal masuk',showDate(student.enrollmentDate)],
    ...(adminDetails ? [['Kelas awal masuk pondok',adminDetails.initialClass],['Status keberadaan',adminDetails.presence]] : []),
    ['Sekolah formal',student.formalSchool],['Kelas formal',student.formalClass],['Status sekolah formal',student.formalSchoolStatus]]],
  ['Orang tua dan wali',[['Nama ayah',student.fatherName],['Pekerjaan ayah',student.fatherOccupation],['Nama ibu',student.motherName],
    ['Pekerjaan ibu',student.motherOccupation],['Nama wali',student.guardian],['Hubungan wali',student.guardianRelation],
    ['Pekerjaan wali',student.guardianOccupation],['Telepon orang tua / wali',student.phone]]],
  ['Alamat',[['Alamat santri',student.address],...(adminDetails ? [
    ['RT',student.rt],['RW',student.rw],['Dusun',student.hamlet],['Desa / Kelurahan',student.village],
    ['Kecamatan',student.district],['Kabupaten / Kota',student.city],['Provinsi',student.province],
  ] : [['Wilayah',locality]])]],
  ...(adminDetails ? [
    ['Data administrasi',[['Tanggal pendataan',showDate(student.registrationDate)],['Status administrasi',student.administrationStatus]]],
  ] as const : []),
 ] as const;
 return <div className="stack">
  <section className="glass padding family-identity-header">
   {student.photo&&<img src={student.photo} alt="" width={80} height={80}/>}
   <div><h2>{student.name}</h2><p>NIS {student.id}{className&&' · '+className}</p></div>
  </section>
  <div className="family-identity-grid">{groups.map(([title,fields])=><section key={title} className="glass padding">
   <h3>{title}</h3><dl className="student-family-details">{fields.map(([label,value])=><div key={label}>
    <dt>{label}</dt><dd>{label==='Nama Arab'&&value?<bdi dir="rtl">{value}</bdi>:value === '' ? 'Belum diisi' : value ?? 'Belum diisi'}</dd>
   </div>)}</dl>
  </section>)}</div>
 </div>;
}
