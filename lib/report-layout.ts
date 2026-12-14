export const reportFields = ['student','nis','className','year','semester','average','fan','book','score','kkm','note','index','general','total','generalTotal','generalAverage','roll','conduct','sick','excused','other','alfa','alfaLabel','absent','presence','issueDate','classTeacher','dzuriyahLeftSignature','dzuriyahRightSignature','chairSignature','guardianSignature','studentLabel','rollLabel','nisLabel','classLabel','semesterLabel','yearLabel'] as const;
export type Box = [number, number, number, number];
export type ReportLayout = { rows: number; step: number; fields: Partial<Record<typeof reportFields[number], Box>> };
export const defaultLayout: ReportLayout = {rows:14,step:29,fields:{
 student:[306,104,168,23],nis:[46,104,178,23],className:[306,134,168,23],year:[46,134,178,23],
 semester:[306,164,168,23],average:[47,647,255,26],
 fan:[448,221,103,27],book:[299,221,147,27],score:[244,221,52,27],kkm:[190,221,51,27],note:[44,221,144,27],
}};
export const gradeFields = ['fan','book','score','kkm','note','index','general'] as const;
export function validateLayout(input: any, width: number, height: number): ReportLayout {
 if(!input||!Number.isInteger(input.rows)||input.rows<1||input.rows>40||!Number.isFinite(input.step)||input.step<10||!input.fields||typeof input.fields!=='object'||Array.isArray(input.fields))throw Error('Konfigurasi baris atau kolom template tidak valid.');
 if(Object.keys(input.fields).some(k=>!reportFields.includes(k as any))||!['student','nis','book','score'].every(k=>Object.hasOwn(input.fields,k)))throw Error('Koordinat student, nis, book, dan score wajib ada.');
 for(const [key,box] of Object.entries(input.fields)){
  if(!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))throw Error('Format koordinat tidak valid: '+key);
  const [x,y,w,h]=box, row=gradeFields.includes(key as any);
  if(x<0||y<0||w<15||h<10||x+w>width+0.01||y+h+(row?(input.rows-1)*input.step:0)>height+0.01||row&&h>input.step)throw Error('Koordinat melewati area template: '+key);
 }
 return { rows:input.rows,step:input.step,fields:input.fields };
}
