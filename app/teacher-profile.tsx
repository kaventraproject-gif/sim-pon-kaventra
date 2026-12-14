import {teacherGroups} from '../lib/teacher-profile';
import type {ReactNode} from 'react';

export function TeacherFields({value,children}:{value:Record<string,string>;children?:ReactNode}){
 return <div className="student-profile-sections teacher-profile">
  <small>* Wajib diisi. Isian lainnya opsional.</small>
  {teacherGroups.map(([title,fields])=><fieldset key={title} className="student-profile-group">
   <legend>{title}</legend>
   <div className="student-profile-grid">{fields.map(([key,label,type,choices])=>{
    const props={name:key,defaultValue:value[key]??'',required:key==='name'};
    return <label key={key} className={type==='textarea'?'field full':'field'}>{label}{props.required?' *':''}
     {choices?<select {...props}><option value="">Belum diisi</option>{choices.map(v=><option key={v}>{v}</option>)}</select>:
      type==='textarea'?<textarea {...props} rows={2} placeholder="Belum diisi"/>:
      <input {...props} type={type||'text'} dir={key==='nameArabic'?'rtl':undefined} placeholder="Belum diisi"/>}
    </label>;
   })}</div>
  </fieldset>)}
  {children}
 </div>;
}

export function TeacherDetails({value}:{value?:Record<string,string>}){
 if(!value)return <p>Data pengajar tidak ditemukan.</p>;
 return <div className="student-profile-sections student-details-body teacher-profile">
  <section className="glass padding family-identity-header"><div><h2>{value.name}</h2><p>{value.subject||'Bidang pengajaran belum diisi'}</p></div></section>
  <div className="family-identity-grid">{teacherGroups.map(([title,fields])=><section key={title} className="glass padding">
   <h3>{title}</h3><dl className="student-family-details">{fields.map(([key,label,type])=>{
    const raw=value[key]?.trim();
    const date=type==='date'&&raw?new Date(raw+'T00:00:00'):null;
    return <div key={key}><dt>{label}</dt><dd dir="auto">{date&&Number.isFinite(+date)?date.toLocaleDateString('id-ID',{dateStyle:'long'}):raw||'Belum diisi'}</dd></div>;
   })}</dl>
  </section>)}</div>
 </div>;
}
