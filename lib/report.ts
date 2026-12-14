import { rgb } from 'pdf-lib';
import { academicWindow } from './academic-scope';
import { classSubjectAverages, summarizeKitabGrades } from './grade-summary';
import { defaultArabicPrintPlace, formatArabicPrintDate, resolveReportSignature } from './report-signatures';
import {gradeFields,validateLayout,type Box} from './report-layout';

import {arabicConduct,pondokLayout,reportAttendance,reportTerm,termKey} from './report-data';

const digits=(value:unknown)=>String(value??'').replace(/[0-9]/g,n=>'٠١٢٣٤٥٦٧٨٩'[Number(n)]);
export async function makeReport(d:any,selection:any){
 const students = Array.isArray(selection) ? selection : selection ? [selection] : [];
 if(!students.length)throw Error('Pilih santri terlebih dahulu.');
 const res=await fetch('/api/report-template',{cache:'no-store'});
 if(!res.ok)throw Error('Template E-Rapor tidak dapat dibaca.');
 const template:any=await res.json();
 const {PDFDocument}=await import('pdf-lib');
 const doc=await PDFDocument.create();
 const usePondok=!template.configured;
 const source=template.configured?await PDFDocument.load(template.pdf):await fetch('/template-rapor-pondok.pdf').then(r=>{
  if(!r.ok)throw Error('Template pondok tidak dapat dibaca.');
  return r.arrayBuffer().then(bytes=>PDFDocument.load(bytes));
 });
 const size=source.getPage(0).getSize();
 const layout=validateLayout(template.layout||pondokLayout,size.width,size.height);
 const base=await doc.embedPage(source.getPage(0));
 await Promise.all([document.fonts.load('12px "Noto Naskh Arabic"','تقرير'),document.fonts.load('bold 12px "Noto Naskh Arabic"','تقرير')]);
 const canv=document.createElement('canvas'), segmenter=new Intl.Segmenter('ar',{granularity:'grapheme'});
 const render=async (page:any,value:unknown,[x,y,w,h]:Box,font=12,strong=false,placement:'right'|'center'='right')=>{
  const text=String(value??'').replace(/[\r\n\t]+/g,' ').trim();if(!text)return;
  canv.width=Math.ceil(w*3);canv.height=Math.ceil(h*3);
  const ctx=canv.getContext('2d');if(!ctx)throw Error('Browser tidak mendukung pembuatan PDF.');
  ctx.scale(3,3);ctx.direction=/\p{Script=Arabic}/u.test(text)?'rtl':'ltr';ctx.textAlign=placement;ctx.textBaseline='middle';ctx.fillStyle=usePondok?'#000':'#153c2b';
  const family='"Noto Naskh Arabic","Segoe UI",Arial,sans-serif';
  const apply=(n:number)=>{ctx.font=(strong?'bold ':'')+n+'px '+family;};
  let n=font;
  const wrap=()=>{
   const lines:string[]=[];let line='';
   for(const word of text.split(/\s+/u)){
    if(line&&ctx.measureText(line+' '+word).width>w-5){lines.push(line);line='';}
    if(ctx.measureText(word).width>w-5){
     for(const {segment} of segmenter.segment(word)){
      if(line&&ctx.measureText(line+segment).width>w-5){lines.push(line);line='';}
      line+=segment;
     }
    }else line+=line?' '+word:word;
   }
   if(line)lines.push(line);return lines;
  };
  apply(n);let lines=wrap();
  while(lines.length*n*1.35>h-1&&n>6){apply(--n);lines=wrap();}
  if(lines.length*n*1.35>h-1)throw Error('Isian terlalu panjang untuk kolom E-Rapor: '+text.slice(0,40));
  lines.forEach((line,i)=>ctx.fillText(line,placement==='right'?w-2:w/2,h/2+(i-(lines.length-1)/2)*n*1.35));
  const png=await doc.embedPng(canv.toDataURL('image/png'));
  page.drawImage(png,{x,y:size.height-y-h,width:w,height:h});
 };
 const ar=(value:string,kind?:'fan'|'book')=>reportTerm(d.settings,value,kind);
 const term=termKey(d.settings);
 const academicPeriod=d.settings.reportPeriods?.[term];
 const attendancePeriod=academicWindow(d.settings,d.settings)||undefined;
 const classAverages=classSubjectAverages(d.grades,d.students||students,term);
 for(const student of students){
  const sign=resolveReportSignature(d.settings,student,academicPeriod);
  if(template.configured&&((sign.dzuriyahLeft&&!layout.fields.dzuriyahLeftSignature)||
    (sign.dzuriyahRight&&!layout.fields.dzuriyahRightSignature)||(sign.chair&&!layout.fields.chairSignature)||
    (sign.guardian&&(sign.dzuriyahLeft||sign.dzuriyahRight||sign.chair)&&!layout.fields.guardianSignature)))
   throw Error('Lengkapi koordinat tanda tangan Dzuriyah, Ketua Pondok, dan orang tua/wali pada template PDF Arab.');
  if(template.configured&&sign.place&&!layout.fields.issueDate)
   throw Error('Tambahkan koordinat issueDate pada template PDF Arab untuk tempat dan tanggal cetak.');
  const issuePlace=sign.place||(sign.issueDate&&layout.fields.issueDate?defaultArabicPrintPlace:'');
  const issueDate=formatArabicPrintDate(sign.issueDate,sign.issueYear,issuePlace);
  const studentClass=d.classes.find((c:any)=>c.id===student.classId);
  const grades=summarizeKitabGrades<any>(d.grades.filter((g:any)=>!g.classId||g.classId===student.classId),student.id,term).records;
  const subjectAverages=classAverages.get(student.classId);
  const records=new Map<string,any>();
  if(usePondok)for(const assignment of d.assignments||[]){
   if(assignment.classId===student.classId)records.set(assignment.subjectId,{subjectId:assignment.subjectId});
  }
  for(const grade of grades)records.set(grade.subjectId,grade);
  const rows=[...records.values()];
  const attendance=reportAttendance(d.attendance||[],student.id,attendancePeriod);
  const shown=(value:unknown)=>value==null?'—':digits(value);
  const scoreTotal=grades.reduce((sum:number,g:any)=>sum+g.final,0);
  const generalGrades=rows.map(row=>subjectAverages?.get(row.subjectId)).filter((value):value is number=>value!==undefined);
  const studentTerm=student.reportConduct?.[term];
  const summary:Record<string,unknown>={
   student:student.nameArabic||student.name, nis:student.id, roll:shown(student.rollNumber||null),
   className:studentClass?.nameArabic||ar(studentClass?.name||'—'), year:digits(d.settings.year),
   semester:ar(d.settings.semester), total:grades.length?digits(Number(scoreTotal.toFixed(2))):'—',
   average:grades.length?digits((scoreTotal/grades.length).toFixed(2)):'—',
   generalTotal:generalGrades.length?digits(Number(generalGrades.reduce((sum,value)=>sum+value,0).toFixed(2))):'—',
   generalAverage:generalGrades.length?digits((generalGrades.reduce((sum,value)=>sum+value,0)/generalGrades.length).toFixed(2)):'—',
   conduct:studentTerm?(arabicConduct(studentTerm)||ar(studentTerm)):'—', sick:shown(attendance?.sick), excused:shown(attendance?.excused),
   other:shown(attendance?.other), alfa:shown(attendance?.alfa), alfaLabel:'بلا عذر', absent:shown(attendance?.absent),
   presence:attendance?digits(attendance.presence)+'٪':'—',
   classTeacher:usePondok&&sign.chair?'':studentClass?.wali?ar(studentClass.wali):'',
   dzuriyahLeftSignature:sign.dzuriyahLeft, dzuriyahRightSignature:sign.dzuriyahRight,
   chairSignature:sign.chair, guardianSignature:sign.guardian,
   issueDate,
   studentLabel:ar('Nama'), rollLabel:ar('No. Absen'), nisLabel:ar('NISP'),
   classLabel:ar('Kelas'), semesterLabel:ar('Semester'), yearLabel:ar('Tahun Pelajaran'),
  };
  for(let offset=0;offset<Math.max(1,rows.length);offset+=layout.rows){
   const page=doc.addPage([size.width,size.height]);
   page.drawPage(base,{x:0,y:0,width:size.width,height:size.height});
   if(usePondok)page.drawRectangle({x:294,y:size.height-585.8,width:34.4,height:20.6,color:rgb(1,1,1)});
   if(usePondok&&layout.fields.guardianSignature){
    // The default PDF already contains a dotted placeholder at the old position.
    page.drawRectangle({x:107,y:size.height-823,width:147,height:24,color:rgb(1,1,1)});
    if(!sign.guardian){
     const [x,y,w,h]=layout.fields.guardianSignature;
     page.drawLine({start:{x:x+16,y:size.height-y-h/2},end:{x:x+w-16,y:size.height-y-h/2},
      dashArray:[1,2],thickness:.6,color:rgb(.2,.2,.2)});
    }
   }
   for(const [k,value] of Object.entries(summary)){const box=layout.fields[k as keyof typeof layout.fields];if(box)await render(page,value,box,usePondok?10.5:12,false,/^(?:sick|excused|other|alfa|alfaLabel|absent|presence|conduct|total|generalTotal|generalAverage|average|classTeacher)$/.test(k)||k.endsWith('Signature')?'center':'right');}
   for(const [i,grade] of rows.slice(offset,offset+layout.rows).entries()){
    const subject=d.subjects.find((x:any)=>x.id===grade.subjectId),fan=d.fans?.find((x:any)=>x.id===subject?.fanId);
    const values={fan:fan?.nameArabic||ar(fan?.name||'','fan'),book:subject?.nameArabic||ar(subject?.name||'—','book'),
     score:Number.isFinite(grade.final)?digits(Number(grade.final.toFixed(2))):'—',
     general:subjectAverages?.has(grade.subjectId)?digits(Number(subjectAverages.get(grade.subjectId)!.toFixed(2))):'—',index:digits(offset+i+1),
     kkm:digits(grade.kkm??subject?.kkm),note:grade.note};
    for(const k of gradeFields){const box=layout.fields[k];if(box)await render(page,values[k],[box[0],box[1]+layout.step*i,box[2],box[3]],11,false,['score','kkm','general','index'].includes(k)?'center':'right');}
   }
  }
 }
 const bytes=await doc.save();
 const identity=students.length===1?[students[0].name,students[0].id]:['Kelas',d.classes.find((c:any)=>c.id===students[0].classId)?.name||students[0].classId];
 return {bytes,filename:['E-Raport',...identity,d.settings.year,d.settings.semester].join('_').replace(/[<>:"/\\|?*\x00-\x1f]/g,'-')+'.pdf'};
}
export async function downloadReport(d:any,student:any,print=false,latin=false){
 const viewer=print?window.open('about:blank','_blank'):null;
 if(print&&!viewer)throw Error('Izinkan jendela baru untuk membuka PDF cetak.');
 if(viewer)viewer.opener=null;
 try{
  const {bytes,filename}=latin
    ? await import('./report-latin').then(({makeLatinReport}) => makeLatinReport(d, student))
    : await makeReport(d,student);
  const url=URL.createObjectURL(new Blob([bytes as BlobPart],{type:'application/pdf'}));
  if(viewer)viewer.location.replace(url);
  else {const a=document.createElement('a');a.href=url;a.download=filename;a.click();}
  setTimeout(()=>URL.revokeObjectURL(url),120000);
 }catch(e){viewer?.close();throw e;}
}
