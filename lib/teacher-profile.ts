export type ProfileField = [key:string,label:string,type?:string,choices?:string[]];
export const teacherGroups: [string,ProfileField[]][] = [
 ['Data diri', [
  ['name','Nama lengkap'],['nameArabic','Nama Arab'],['birthPlace','Tempat lahir'],['birth','Tanggal lahir','date'],
  ['gender','Jenis kelamin','select',['Laki-laki','Perempuan']],['phone','Nomor telepon','tel']
 ]],
 ['Pendidikan dan riwayat kepegawaian', [
  ['education','Pendidikan terakhir'],['institution','Lembaga pendidikan'],['subject','Bidang pengajaran'],
  ['startDate','Tanggal mulai mengajar','date'],['employmentHistory','Riwayat mengajar dan kepegawaian','textarea']
 ]],
 ['Data keluarga', [
  ['emergencyContact','Nama kontak darurat'],['emergencyRelation','Hubungan keluarga'],['emergencyPhone','Telepon darurat','tel']
 ]],
 ['Alamat', [
  ['address','Alamat lengkap','textarea'],['village','Desa / Kelurahan'],['district','Kecamatan'],['city','Kabupaten / Kota'],['province','Provinsi']
 ]],
 ['Data administrasi', [
  ['nip','NIP / identitas'],['registrationDate','Tanggal pendataan','date'],
  ['administrationStatus','Status administrasi','select',['Belum lengkap','Lengkap','Menunggu verifikasi','Sudah diverifikasi']]
 ]]
];

export function teacherProfileError(item:Record<string,unknown>,validDate:(v:string)=>boolean){
 for(const [,fields] of teacherGroups)for(const [key,label,type,choices] of fields){
  const value=item[key];
  if(key==='name'&&(typeof value!=='string'||!value.trim()))return 'Nama lengkap wajib diisi.';
  if(value==null||value==='')continue;
  if(typeof value!=='string'||(type==='date'&&!validDate(value))||(choices&&!choices.includes(value)))return 'Periksa isian '+label+'.';
 }
}
