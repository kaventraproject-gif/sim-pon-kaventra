import { classLabel } from './class-label';
import {reportCategory} from '../lib/report-signatures';
'use client';
import SecurityDirectory from './security-directory';
import {TeacherFields,TeacherDetails} from './teacher-profile';
import StudentProfileFields from './student-profile-fields';
import {isCommitteeMember, canAttendClass, isActiveStudent, isInactiveStudent, studentPresenceLabel} from '../lib/student-profile';
import BackgroundSettings from './background-settings';
import PositionMonitor from './position-monitor';
import LocationFilters from './location-filters';
import {emptyLocationFilters,filterLocationRecords,locationHistoryType,positionRecorder} from '../lib/location-history';
import FamilyAttendance from './family-attendance';
import { reportRows } from '../lib/csv';
import { downloadWorkbook } from '../lib/workbook';
import { attendanceSummary, disciplinaryPoints, effectiveTeacher, leaveStatuses, pointBalance, positionStatuses, positionTrips, violationCategories, violationCategory } from '../lib/operations';
import {useState,useEffect,useRef} from 'react';
import {AnimatePresence, animate, motion, useMotionValue, useReducedMotion, useTransform} from 'motion/react';
import {LayoutDashboard,House,Users,CalendarCheck,Trophy,BookOpen,ShieldAlert,MapPin,GraduationCap,CalendarDays,BedDouble,Wallet,Settings,Search,Bell,ChevronRight,ArrowUpRight,Plus,Download,X,Menu,Check,Leaf,FileText,Eye,ArrowRight,CheckCircle2} from 'lucide-react';
import {bulkVisible} from '../lib/selection';
import AccountManager from './account-manager';
import AccountInvitations from './account-invitations';
import TeacherRequests,{SubstituteActions} from './teacher-requests';
import { isAwaitingAdmin, isAwaitingSubstitute, newestTeacherRequests, teacherRequestNoticeKey, teacherRequestMenu, teacherRequestStatus } from '../lib/teacher-request-status';
import AccountAuth,{GuardianRegistration,PasswordField} from './account-auth';
import SearchBox from './search-box';
import DisciplineStudentSearch from './discipline-student-search';
import {rankSearch,recordSearch} from '../lib/search';
import StudentComposition from './student-composition';
import SecurityDashboard,{SecurityDisciplineSummary} from './security-dashboard';
import {securityPeriodStart,securitySummary,type SecurityPeriod} from '../lib/security-dashboard';
import {scopedData,overduePermissions} from '../lib/data-scope';
import ReportControls from './report-controls';
import FamilyIdentity from './family-identity';
import {familyReportTerms,familyReportSelection} from '../lib/family-report-selection';
import {classGuardianId} from '../lib/roles';
import {isClassMember} from '../lib/classroom';
import {classDirectory} from '../lib/class-directory';
import ClassDatabase from './class-database';
import AcademicFilters,{type AcademicFilterValue} from './academic-filters';
import {academicScope,academicTerms} from '../lib/academic-scope';
import {arabicConduct,conductGrades,termKey,termLabel} from '../lib/report-data';
import SyahriahSummary from './syahriah-summary';
import {paymentBalance,paymentMoney,paymentStatus,summarizePayments} from '../lib/payment-summary';
import {classSubjectAverages,summarizeKitabGrades} from '../lib/grade-summary';
import {ResponsiveContainer,AreaChart,Area,XAxis,YAxis,Tooltip,CartesianGrid} from 'recharts';
const NAV=[['Dashboard',LayoutDashboard],['Data Santri',Users],['Absensi Santri',CalendarCheck],['Data Pengajar',GraduationCap],['Absensi Pengajar',CalendarDays],['E-Rapot',BookOpen],['Input Nilai',BookOpen],['Nilai Akhlak',BookOpen],['Database Nilai',FileText],['Prestasi',Trophy],['Pelanggaran',ShieldAlert],['Posisi Santri',MapPin],['Identitas Anak',Users],['Kalender Akademik',CalendarDays],['Syahriah',Wallet],['Akademik',CalendarDays],['Database Kelas',GraduationCap],['Manajemen Kamar',BedDouble],['Laporan',FileText],['Database Keamanan',ShieldAlert],['Manajemen Akun',Users],[teacherRequestMenu,FileText],['Pengaturan',Settings]] as const;
const roleMenus: Record<string, string[]> = {
  Pengajar: ['Dashboard','Data Santri','Absensi Santri','Absensi Pengajar','Input Nilai','Akademik',teacherRequestMenu],
  'Orang Tua': ['Dashboard','Identitas Anak','Absensi Santri','Prestasi','E-Rapot','Pelanggaran','Posisi Santri','Syahriah','Kalender Akademik'],
  Santri: ['Dashboard','Absensi Santri','Prestasi','E-Rapot','Pelanggaran','Posisi Santri','Syahriah','Akademik'],
  'PIC Keamanan': ['Dashboard','Data Santri','Posisi Santri','Pelanggaran'],
};
const dashboardChoices = [
 {role:'Admin', label:'Admin', portal:'admin', icon:LayoutDashboard},
 {role:'Pengajar', label:'Pengajar', portal:'pengajar', icon:GraduationCap},
 {role:'Orang Tua', label:'Orang Tua', portal:'wali', icon:Users},
 {role:'PIC Keamanan', label:'Keamanan', portal:'keamanan', icon:ShieldAlert},
] as const;
type PreviewRole = Exclude<typeof dashboardChoices[number]['role'], 'Admin'>;
const loginFields: Record<string,string> = {
 pengajar:'Username, NIP, atau email pengajar', keamanan:'NICK, NIK, atau email petugas', santri:'NIS atau email santri', wali:'Username wali (NISP santri)',
};

const roleTheme: Record<string,string> = {Admin:'admin',Pengajar:'teacher','Orang Tua':'parent','PIC Keamanan':'security',Santri:'student'};
const money=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n||0);
const initials=(s:string)=>s?.split(' ').slice(0,2).map(x=>x[0]).join('')||'SP';
const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Jakarta'});
function PositionFields({record,date}: {record:any; date:string}) {
 const [status,setStatus]=useState<string>(record.status||'Izin keluar');
 const requiresReturn=leaveStatuses.some(option=>option===status);
 return <>
  <label className="field">Lokasi atau izin<select name="status" value={status} onChange={event=>setStatus(event.target.value)}>
   {positionStatuses.map(option=><option key={option}>{option}</option>)}
  </select></label>
  <label className="field">Tanggal pencatatan<input name="date" type="date" defaultValue={record.date||date} required/></label>
  {requiresReturn&&<label className="field">Batas kembali<input name="returnDate" type="date" defaultValue={record.returnDate||''} required/></label>}
  <label className="field full">Tujuan atau keterangan<textarea name="detail" defaultValue={record.detail} maxLength={1000} required/></label>
 </>;
}

function DashboardValue({value, reduceMotion}: {value: string | number; reduceMotion: boolean}) {
  const count = useMotionValue(0);
  const displayed = useTransform(count, number => Math.round(number).toLocaleString('id-ID'));
  useEffect(() => {
    if (typeof value !== 'number' || reduceMotion) return;
    const playback = animate(count, value, { duration: 0.65, ease: 'easeOut' });
    return () => playback.stop();
  }, [count, reduceMotion, value]);
  return typeof value === 'number' && !reduceMotion ? <motion.span>{displayed}</motion.span> : value;
}

export default function Page(){
const [source,D]=useState<any>(null),[rev,R]=useState(0),[accountRole,Role]=useState(''),[user,U]=useState(''),[err,E]=useState(''),[page,P]=useState('Dashboard'),[query,Q]=useState(''),[previewRole,setPreviewRole]=useState<PreviewRole|null>(null),[previewScope,setPreviewScope]=useState(''),[child,C]=useState('2024001'),[modal,M]=useState<any>(null),[toast,T]=useState(''),[busy,B]=useState(false),[mobile,MB]=useState(false),[period,PE]=useState('Minggu ini'),[rangeStart,RS]=useState(today().slice(0,7)+'-01'),[date,DT]=useState(today()),[assignment,A]=useState('a1'),[selection,Select]=useState<Record<string,string[]>>({}),[loginBusy,LB]=useState(false),[checked,Checked]=useState(false),[authMethod,AM]=useState('password');
const [queries,setQueries]=useState<Record<string,string>>({});
const [seenRequests,setSeenRequests]=useState<string[]>([]);
const [requestFocus,setRequestFocus]=useState('');
useEffect(()=>{
 try{const seen=JSON.parse(localStorage.getItem('simpon-request-notices:'+user)||'[]');setSeenRequests(Array.isArray(seen)?seen:[]);}
 catch{setSeenRequests([]);}
},[user]);
const [conductClassId,setConductClassId]=useState('');
const [gradeDatabaseTerm,setGradeDatabaseTerm]=useState('');
const [gradeClassId,setGradeClassId]=useState('');
const [gradeCategory,setGradeCategory]=useState('');
const [studentCategory,setStudentCategory]=useState('Putra');
const [studentDirectoryView,setStudentDirectoryView]=useState('Santri');
const [classMap,setClassMap]=useState<{revision:number;ready:number;waiting:number;groups:{source:string;target:string;count:number}[]}|null>(null);
async function previewClassMap() {
 try {
  const response=await fetch('/api/data',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({revision:rev,action:'student_class_map_preview',category:studentCategory})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  setClassMap({...result,revision:rev});
 }catch(error){T((error as Error).message);}
}
const [studentImport,setStudentImport]=useState<{rows:unknown[];result:any;revision:number}|null>(null);
async function previewStudentImport(file:File) {
 try {
  if(file.size>900000)throw Error('File impor terlalu besar.');
  const rows=JSON.parse(await file.text());
  if(!Array.isArray(rows))throw Error('Format data santri tidak valid.');
  const response=await fetch('/api/data',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({revision:rev,action:'student_import_preview',rows})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  setStudentImport({rows,result,revision:rev});
 }catch(error){T((error as Error).message);}
}
const [scheduleImport,setScheduleImport]=useState<{rows:unknown[];preview:any}|null>(null);
async function previewScheduleImport(file:File) {
 try {
  if(file.size>500000)throw Error('File impor terlalu besar.');
  const rows=JSON.parse(await file.text());
  if(!Array.isArray(rows))throw Error('Format daftar jadwal tidak valid.');
  const response=await fetch('/api/data',{method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({revision:rev,action:'schedule_import_preview',rows})});
  const result=await response.json();
  if(!response.ok)throw Error(result.error);
  setScheduleImport({rows,preview:result});
 }catch(error){T((error as Error).message);}
}
const [academicFilter,setAcademicFilter]=useState<AcademicFilterValue|null>(null);
const [locationFilters,setLocationFilters]=useState(emptyLocationFilters);
const [accountTeacher,setAccountTeacher]=useState('');
const [accountSecurity,setAccountSecurity]=useState('');
const [attendanceFilters,setAttendanceFilters]=useState<Record<string,Record<string,string>>>({});
const [openAttendanceGroup,setOpenAttendanceGroup]=useState<string|null>(null);
const [setupToken, setSetupToken] = useState('');
const [loginPortal,setLoginPortal]=useState('admin');
const [accountView,setAccountView]=useState('');
useEffect(()=>{const params=new URLSearchParams(location.search);
const requestedPortal=params.get('portal');
const portal=requestedPortal==='wali-wa'?'wali':requestedPortal;
if(portal&&[...dashboardChoices.map(choice=>String(choice.portal)),'santri'].includes(portal))setLoginPortal(portal);
const view=params.get('akun')||'';
if(['daftar','daftar-wali','verifikasi','lupa','reset'].includes(view))setAccountView(view);},[]);
useEffect(()=>{
 const image=source?.settings?.background;
 const allowed=typeof image==='string'&&/^\/api\/photo\?id=[0-9a-f-]{36}$/.test(image);
 if(allowed)document.body.style.setProperty('--pondok-background', 'url("'+image+'")');
 else document.body.style.removeProperty('--pondok-background');
 return ()=>{document.body.style.removeProperty('--pondok-background');};
},[source?.settings?.background]);
const profile=source?.profile||{name:source?.settings?.admin||'Pengguna',photo:'',fontScale:100,reduceMotion:false,highContrast:false};
useEffect(()=>{document.documentElement.style.setProperty('--reader-scale',String((source?.profile?.fontScale||100)/100));document.body.classList.toggle('high-contrast',Boolean(source?.profile?.highContrast));document.body.classList.toggle('reduce-motion',Boolean(source?.profile?.reduceMotion))},[source?.profile?.fontScale,source?.profile?.highContrast,source?.profile?.reduceMotion]);
const systemReducesMotion=useReducedMotion();
const reduceMotion=profile.reduceMotion||systemReducesMotion;
const panelTransition=reduceMotion?{duration:0}:{type:'spring' as const,stiffness:320,damping:32,mass:0.8};
const editing=useRef(false); editing.current=Boolean(modal&&modal.kind!=='notifications')||page==='Pengaturan';
async function load(){try{const r=await fetch('/api/data');const j:any=await r.json();if(!r.ok){if([401,403].includes(r.status)){D(null);Role('');P('Dashboard');setPreviewRole(null);setPreviewScope('');}throw Error(j.error);}
if(!new URLSearchParams(location.search).has('akun')&&!new URLSearchParams(location.search).has('setup')&&j.dashboard!=='/'&&location.pathname!==j.dashboard){
  history.replaceState(null,'',j.dashboard);P('Dashboard');
}
D(j.data);R(j.revision);Role(j.role);U(j.userId);AM(j.authMethod||'password');E('')}catch(e:any){E(e.message)}finally{Checked(true)}}
useEffect(()=>{const params=new URLSearchParams(location.search);setSetupToken(params.get('setup')||'');load();const id=setInterval(()=>{if(!document.hidden&&!editing.current)load()},5000);return()=>clearInterval(id)},[]);
useEffect(()=>{if(toast){const id=setTimeout(()=>T(''),4500);return()=>clearTimeout(id)}},[toast]);
const canPreview=accountRole==='Admin';
const preview=canPreview?previewRole:null;
const role=preview||accountRole;
let d=source;
if(source&&preview){
 d=scopedData(source,{role:preview,studentIds:[previewScope],teacherId:preview==='Pengajar'?previewScope:undefined},preview);
 if(preview==='PIC Keamanan')d.overduePermissions=overduePermissions(source,today());
}
function switchPreview(next:PreviewRole|null){
 const first=next==='Orang Tua'?source.students[0]:next==='Pengajar'?source.teachers[0]:null;
 setPreviewScope(first?.id||'');
 setPreviewRole(next);
 P('Dashboard');Q('');setQueries({});M(null);Select({});MB(false);
}
const admin=role==='Admin',security=role==='PIC Keamanan',santri=role==='Santri',parent=['Orang Tua','Santri'].includes(role),
dashboardTitle=security?'Keamanan':role||'SIM-PON',
allowedPages=admin?NAV.map(([label])=>label).filter(label=>!['Input Nilai','Nilai Akhlak','Identitas Anak','Kalender Akademik'].includes(label)):role==='Pengajar'&&d?.waliClassIds?.length?[...roleMenus.Pengajar,'Nilai Akhlak']:roleMenus[role]||['Dashboard'],
write=!preview&&(admin||(role==='Pengajar'&&['Absensi Santri','Absensi Pengajar','Input Nilai'].includes(page))||(security&&['Posisi Santri','Pelanggaran'].includes(page)));
function searchRecords(key:string,rows:any[],label:string){
 const value=key==='students'?query:queries[key]||'';
 const entries=rows.map(row=>recordSearch(d,row));
 const setValue=(next:string)=>{
  if(key==='students')Q(next);
  else setQueries(previous=>({...previous,[key]:next}));
  Select(previous=>({...previous,[key]:[]}));
 };
 return {
  input:<SearchBox label={label} entries={entries} value={value} onChange={setValue}
   onSelect={entry=>setValue(String(entry.row.id||entry.label))}/>,
  rows:rankSearch(entries,value).map(entry=>entry.row),
 };
}
const name=(k:string,id:string)=>{const label=d?.[k]?.find((x:any)=>x.id===id)?.name||'—';return k==='classes'?classLabel(label):label;};
const pendingSubstitutions=role==='Pengajar'?(d?.teacherRequests||[]).filter((row:any)=>
 isAwaitingSubstitute(row)&&row.substituteId===d.teacherId):[];
const requestNotices=newestTeacherRequests<any>(d?.teacherRequests||[]);
const urgentRequest=(row:any)=>!preview&&(
 (accountRole==='Admin'&&isAwaitingAdmin(row))||
 (accountRole==='Pengajar'&&row.substituteId===d?.teacherId&&isAwaitingSubstitute(row)));
const unreadRequestCount=requestNotices.filter(row=>!seenRequests.includes(teacherRequestNoticeKey(row))).length;
const urgentRequestCount=requestNotices.filter(urgentRequest).length;
function markRequestRead(row:any){
 const id=teacherRequestNoticeKey(row);
 const next=[id,...seenRequests.filter(key=>key!==id)].slice(0,1000);
 setSeenRequests(next);
 try{localStorage.setItem('simpon-request-notices:'+user,JSON.stringify(next));}catch{}
}
const [allSchedules,showAllSchedules]=useState(false);
const [violationKind,showViolationKind]=useState('');
const [securityPeriod,setSecurityPeriod]=useState<SecurityPeriod>(()=>({date:today(),mode:'month'}));
const [disciplineFocus,setDisciplineFocus]=useState<'history'|'points'|null>(null);
const [familyTerm,setFamilyTerm]=useState<{year:string;semester:string}|null>(null);
useEffect(()=>{
 if(!security||page!=='Pelanggaran'||!disciplineFocus)return;
 const panel=document.getElementById('security-discipline-'+disciplineFocus);
 if(panel instanceof HTMLDetailsElement)panel.open=true;
 panel?.scrollIntoView({block:'start'});
 setDisciplineFocus(null);
},[security,page,disciplineFocus]);
const selected=d?.students?.find((s:any)=>s.id===child)||d?.students?.[0];
const students=parent?(selected?[selected]:[]):d?.students||[];
const scoped=(k:string)=>(d?.[k]||[]).filter((x:any)=>!parent||x.studentId===selected?.id);
const displayPosition=(student:any)=>{const trip=positionTrips(d.positionEvents||[]).find(x=>x.studentId===student.id);return trip?(trip.returned?'Di Pondok':'Di Luar Pondok'):d.positions?.filter((x:any)=>x.studentId===student.id).at(-1)?.status||student.position||'—'};
function openTeacherAccount(teacherId:string){setAccountTeacher(teacherId);go('Manajemen Akun');}
const go=(p:string)=>{if(!allowedPages.includes(p))return;P(p);setRequestFocus('');setOpenAttendanceGroup(null);Q('');setQueries({});Select({});MB(false)};
async function save(collection:string,item:any,action?:string){if(preview)return;B(true);try{const r=await fetch('/api/data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:rev,collection,item,action})});const j:any=await r.json();if(!r.ok)throw Error(j.error);await load();M(null);T('Data berhasil disimpan.')}catch(e:any){T(e.message);if(/berubah/.test(e.message))await load()}finally{B(false)}}
async function mutate(body:any, onResult?:(result:any)=>void){if(preview)return false;B(true);try{const r=await fetch('/api/data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision:rev,...body})});const j:any=await r.json();if(!r.ok)throw Error(j.error);onResult?.(j);await load();Select({});if(modal?.kind!=='notifications')M(null);T(body.action==='teacher_request_review'||body.action==='teacher_request_response'?'Respons pengajuan berhasil disimpan.':'Perubahan tersimpan.');return true}catch(e:any){T(e.message);if(/berubah/.test(e.message))await load();return false}finally{B(false)}}
const [changeRequired,setChangeRequired]=useState(false);
async function login(e:any){e.preventDefault();LB(true);try{const f=Object.fromEntries(new FormData(e.currentTarget)),setup=new URLSearchParams(location.search).get('setup');const r=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...f,...(setup?{action:'setup',token:setup}:{})})});const j:any=await r.json();if(!r.ok)throw Error(j.error);if(j.passwordChangeRequired){setChangeRequired(true);E('Buat password pribadi sebelum masuk.');return}setChangeRequired(false);if(setup){history.replaceState(null,'','/');setSetupToken('');E('Password disimpan. Silakan login.');D(null)}else {if(j.redirect)history.replaceState(null,'',j.redirect);P('Dashboard');await load()}}catch(e:any){E(e.message)}finally{LB(false)}}
function personalProfile(){return <form className="form-grid" onSubmit={e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.currentTarget));mutate({action:'profile',item:{...f,fontScale:Number(f.fontScale),reduceMotion:f.reduceMotion==='on',highContrast:f.highContrast==='on'}})}}>{field('Nama profil pribadi','name',profile.name)}{field('Ukuran tulisan','fontScale',profile.fontScale,[{id:90,name:'Kecil (90%)'},{id:100,name:'Standar (100%)'},{id:110,name:'Nyaman (110%)'},{id:125,name:'Besar (125%)'},{id:140,name:'Sangat besar (140%)'}])}<label className="field">Foto profil pribadi<input type="file" accept="image/*" onChange={e=>upload(e,photo=>D({...d,profile:{...profile,photo}}))}/></label><input type="hidden" name="photo" value={profile.photo}/><label className="check-field"><input type="checkbox" name="reduceMotion" defaultChecked={profile.reduceMotion}/>Kurangi animasi</label><label className="check-field"><input type="checkbox" name="highContrast" defaultChecked={profile.highContrast}/>Kontras tinggi</label><div className="full"><button className="btn primary" disabled={busy}>Simpan profil saya</button></div></form>}
async function csv(k:string,filtered?:any[]){const rows=filtered??(k==='students'?students:scoped(k));if(!rows.length){T('Belum ada data untuk diunduh.');return}try{const report=reportRows(d,k,rows);await downloadWorkbook('SIM-PON-'+k+'.xlsx',report.headers,report.rows)}catch{T('Unduh Excel gagal. Silakan coba lagi.')}}
async function upload(e:any,cb:(s:string)=>void){const f=e.target.files?.[0];if(!f)return;if(f.size>200000||!['image/png','image/jpeg','image/webp'].includes(f.type)){T('Gunakan PNG, JPEG atau WebP maksimal 200 KB.');return}try{const data=new FormData();data.set('file',f);const r=await fetch('/api/photo',{method:'POST',body:data});const j:any=await r.json();if(!r.ok)throw Error(j.error);cb(j.url);T('Foto diunggah. Simpan perubahan untuk menerapkan.')}catch(e:any){T(e.message)}}
const pill=(s:string)=><span className={'pill '+(['Alfa','Belum lunas','Izin keluar'].includes(s)?'amber':['Alumni','Sakit'].includes(s)?'blue':'')}>{s}</span>;
const detailStudent=admin&&modal?.kind==='studentDetails'?d?.students.find((student:{id:string})=>student.id===modal.item?.id):undefined;
const person=(s:{id:string;name:string;photo?:string;officialNisp?:string},onOpen?:()=>void)=>{
 const Tag=onOpen?'button':'div';
 return <Tag className={onOpen?'person student-details-trigger':'person'} onClick={onOpen}
  type={onOpen?'button':undefined} aria-label={onOpen?'Lihat biodata '+s.name:undefined}><span className="avatar">{s.photo?<img src={s.photo} alt={s.name}/>:initials(s.name)}</span><span><b>{s.name}</b><small>{/^putr[ai]-temp-/.test(s.id)?s.officialNisp?'NISP '+s.officialNisp:'NISP belum diisi':'NISP '+s.id}</small></span></Tag>;
};
const edit=(kind:string,item:any,canEdit=write,canSelect=admin)=>canEdit?<span className="row-actions">{canSelect&&<input type="checkbox" aria-label={'Pilih '+(item.name||item.title||item.id)} checked={(selection[kind]||[]).includes(item.id)} onChange={e=>Select({...selection,[kind]:e.target.checked?[...(selection[kind]||[]),item.id]:(selection[kind]||[]).filter(x=>x!==item.id)})}/>}<button className="text-btn" onClick={()=>M({kind,item})}>Edit<ChevronRight size={14}/></button>{(admin||security&&['positions','violations'].includes(kind))&&<button className="text-btn danger" onClick={()=>M({kind:'delete',collection:kind,ids:[item.id]})}>Hapus</button>}</span>:null;
function locationSearchRows(){
 return filterLocationRecords<any>(scoped('positions'),locationFilters,today()).map(row=>({
  ...row,actor:positionRecorder(row),type:locationHistoryType(row.status),
 }));
}
function heading(n:string,s:string,kind?:string,addLabel='Tambah data',visibleIds?:string[]){return <div className="section-heading"><div><h2>{n}</h2><p>{s}</p></div>{admin&&kind&&kind!=='accounts'&&<span className="bulk-toolbar"><button className="btn" onClick={()=>Select({...selection,[kind]:visibleIds??rankSearch<any>(kind==='positions'?locationSearchRows().map(row=>recordSearch(d,row)):bulkVisible(kind,d,'',selected?.id).map((x:any)=>recordSearch(d,x)),kind==='students'?query:queries[kind]||'').map(entry=>entry.row.id)})}>Pilih semua</button>{!!selection[kind]?.length&&<button className="btn danger" onClick={()=>M({kind:'delete',collection:kind,ids:selection[kind]})}>Hapus {selection[kind].length} terpilih</button>}</span>}{write&&kind&&<button className="btn primary" onClick={()=>M({kind,item:{},...(kind==='positions'?{draftId:crypto.randomUUID()}:{})})}><Plus size={16}/>{addLabel}</button>}</div>}
function table(headers:import('react').ReactNode[],rows:any[],extra=''){return <div className={'table-scroll '+extra}><table><thead><tr>{headers.map((h,i)=><th key={i}>{h}</th>)}</tr></thead><tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((v:any,j:number)=><td key={j}>{v}</td>)}</tr>):<tr><td colSpan={headers.length}><div className="empty"><CheckCircle2 size={25}/>Belum ada catatan. Data muncul setelah disimpan.</div></td></tr>}</tbody></table></div>}
function field(label:string,key:string,value:any='',options?:any[],type='text',required=true){return <label className="field" key={key}>{label}{options?<select name={key} defaultValue={value} required={required}>{options.map((v:any)=>typeof v==='string'?<option key={v}>{v}</option>:<option key={v.id} value={v.id}>{key==='classId'?classLabel(v.name):v.name}</option>)}</select>:<input name={key} autoComplete={type==='password'?'new-password':undefined} readOnly={key==='nim'&&Boolean(modal?.item?.id)} defaultValue={value} type={type} required={required} min={type==='number'?0:undefined}/>}</label>}
function submit(e:any){e.preventDefault();const f:any=Object.fromEntries(new FormData(e.target)),k=modal.kind,old=modal.item||{};if(k==='attendanceCorrection'&&modal.collection){save(modal.collection,{id:old.id,status:f.status,note:f.note},'attendance_correction');return;}let item:any={...old,...f,id:old.id||modal.draftId||crypto.randomUUID()};if(k==='students'){item={gender:'Laki-laki',room:'An-Nawawi 01',status:'Aktif',position:'Di pondok',guardian:'',phone:'',photo:'',...item,id:old.id||f.nim.trim()};delete item.nim;
 }if(k==='violations'){if(!old.id&&!f.studentId){T('Pilih santri dari saran pencarian.');return;}item.points=Number(f.points)}if(k==='payments'){item.amount=Number(f.amount);item.paid=Number(f.paid)}if(k==='assignments')item.day=Number(f.day);if(k==='subjects'){try{item.components=JSON.parse(f.components);item.kkm=Number(f.kkm)}catch{T('Format JSON komponen tidak valid.');return}}if(k==='grades'){delete item.classGrade;const sub=d.subjects.find((s:any)=>s.id===item.subjectId);item.scores=Object.fromEntries(sub.components.map((x:any)=>[x.name,Number(f['score_'+x.name])]));item.general=old.general??null;item.year=d.settings.year;item.semester=d.settings.semester}if(k==='accounts'){item.studentIds=String(f.studentIds||'').split(',').map(x=>x.trim()).filter(Boolean);item.classIds=String(f.classIds||'').split(',').map(x=>x.trim()).filter(Boolean)}if(!old.id)item._new=true;save(k,item)}
function form(){const k=modal.kind,v=modal.item||{};return <form className={(k==='students'||k==='teachers')?'student-profile-form':'form-grid'} onSubmit={submit}>
{k==='students'&&<StudentProfileFields
 value={modal.item||!['Pengajar','Pengurus'].includes(studentDirectoryView)?v:{
  ...v,...(studentDirectoryView==='Pengajar'?{teachingStatus:'Pengajar'}:{committeeStatus:'Pengurus'}),
  gender:studentCategory==='Putri'?'Perempuan':'Laki-laki'}} classes={d.classes} rooms={d.rooms} today={today()}
 presence={studentPresenceLabel(v.id?d.students.filter((student:{id:string})=>student.id===v.id).map(displayPosition)[0]:undefined)}
 onPhoto={event=>upload(event,photo=>M({...modal,item:{...v,photo}}))}/> }
{k==='violations'&&!v.id&&<DisciplineStudentSearch key={modal.draftId} entries={d.students.map((student:any)=>({
 ...recordSearch(d,student),detail:['NIS '+student.id,name('classes',student.classId),student.room].filter(value=>value&&value!=='—').join(' · '),
}))}/>}
{(['payments','achievements','positions'].includes(k)||(k==='grades'&&!modal.classGrade))||k==='violations'&&v.id ? field('Santri','studentId',v.studentId||(['violations','positions'].includes(k)?'':selected?.id),
 ['violations','positions'].includes(k)
  ? v.id?d.students.filter((student:any)=>student.id===v.studentId):[{id:'',name:'Pilih santri'},...d.students]
  : d.students):null}
{k==='payments'&&<>{field('Bulan syahriah','month',v.month||date.slice(0,7),undefined,'month')}{field('Tagihan (Rp)','amount',v.amount??250000,undefined,'number')}{field('Sudah dibayar (Rp)','paid',v.paid??0,undefined,'number')}{field('Tanggal pembayaran','date',v.date||date,undefined,'date')}{field('Catatan / nomor bukti','note',v.note,undefined,'text',false)}</>}
{k==='achievements'&&<>{field('Nama prestasi','title',v.title)}{field('Kategori','category',v.category)}{field('Tanggal','date',v.date||date,undefined,'date')}{field('Deskripsi / kronologi','detail',v.detail)}</>}
{k==='violations'&&<><input type="hidden" name="kind" value={v.kind||'Pelanggaran'}/>
{v.kind!=='Remisi'&&field('Kategori','category',violationCategories.includes(v.category)?v.category:'',['',...violationCategories])}
{field(v.kind==='Remisi'?'Tanggal pemberian remisi':'Tanggal kejadian','date',v.date||date,undefined,'date')}
<label className="field">{v.kind==='Remisi'?'Poin yang dikurangi':'Poin pelanggaran'}<input name="points" type="number" min={v.kind==='Remisi'?1:0} max={9999} step={1} required defaultValue={v.points??(v.kind==='Remisi'?1:0)}/></label>
{field(v.kind==='Remisi'?'Alasan remisi':'Keterangan kejadian','detail',v.detail)}</>}
{k==='positions'&&<PositionFields key={v.id||'new-position'} record={v} date={date}/>}
{k==='teachers'&&<TeacherFields value={v}>
 {v.id&&admin&&<div className="full teacher-editor-links">
  <h3>Akun dan penugasan</h3>
  <button type="button" className="btn" onClick={()=>openTeacherAccount(v.id!)}>Kelola akun</button>
  <button type="button" className="btn" onClick={()=>M({kind:'assignments',item:{teacherId:v.id}})}>Tambah penugasan</button>
  {d.assignments.filter((a:any)=>a.teacherId===v.id).map((a:any)=><div key={a.id} className="teacher-assignment-row">
   <span>{name('subjects',a.subjectId)} · {name('classes',a.classId)} · {attendanceDays[a.day]} {a.time}–{a.end}</span>
   <button type="button" className="btn" onClick={()=>M({kind:'assignments',item:a})}>Edit penugasan</button>
  </div>)}
 </div>}</TeacherFields>}
 {k==='attendanceCorrection'&&modal.collection&&<>
  <p className="full">{name(v.studentId?'students':'teachers',v.studentId||v.teacherId||'')} · {v.date}</p>
  {field('Status absensi','status',v.status,attendanceStatuses)}
  <label className="field">Catatan<input name="note" defaultValue={v.note} maxLength={1000}/></label>
 </>}
{k==='classes'&&<>{field('Nama kelas','name',v.name)}<label className="field">Nama kelas Arab<input dir="rtl" name="nameArabic" maxLength={160} defaultValue={v.nameArabic}/></label>{field('Wali kelas','waliTeacherId',classGuardianId(d,v),[{id:'',name:'Belum ditunjuk'},...d.teachers],'text',false)}
{field('Ketua kelas','leaderStudentId',v.leaderStudentId||'',[{id:'',name:'Belum ditunjuk'},...d.students.filter((student:any)=>isClassMember(student,v.id)).map((student:any)=>({id:student.id,name:student.name+' · '+student.id}))],'text',false)}
<p className="muted full">Anggota kelas mengikuti kelas yang dipilih pada Data Santri.</p></>}
{k==='rooms'&&<>{field('Nama kamar','name',v.name)}{field('Ketua kamar','chief',v.chief,d.students.map((x:any)=>x.name))}</>}
{k==='holidays'&&<>{field('Nama hari libur','name',v.name)}{field('Tanggal','date',v.date||date,undefined,'date')}{field('Lingkup kelas','classId',v.classId||'all',[{id:'all',name:'Seluruh pondok'},...d.classes])}</>}
{k==='fans'&&<>{field('Fan Ilmu (Latin)','name',v.name)}<label className="field">Fan Ilmu (Arab)<input dir="rtl" name="nameArabic" maxLength={160} required defaultValue={v.nameArabic}/></label></>}
{k==='subjects'&&<>{field('Nama kitab (Latin)','name',v.name)}<label className="field">Nama kitab (Arab)<input dir="rtl" name="nameArabic" maxLength={160} required={!v.id||!!v.nameArabic} defaultValue={v.nameArabic}/></label>{field('Fan Ilmu','fanId',v.fanId||'',[{id:'',name:'Pilih Fan Ilmu'},...(d.fans||[])],'text',!v.id||!!v.fanId)}{field('KKM','kkm',v.kkm??75,undefined,'number')}<div className="field full">Komponen penilaian dan bobot<div className="components-list">{(v.components||[{name:'Harian',weight:30},{name:'UTS',weight:30},{name:'UAS',weight:40}]).map((c:any,i:number)=><div className="component-row" key={i}><input aria-label={'Nama komponen '+(i+1)} required value={c.name} onChange={e=>{const cs=structuredClone(v.components||[{name:'Harian',weight:30},{name:'UTS',weight:30},{name:'UAS',weight:40}]);cs[i].name=e.target.value;M({...modal,item:{...v,components:cs}})}}/><input aria-label={'Bobot komponen '+(i+1)} type="number" min="0" max="100" required value={c.weight} onChange={e=>{const cs=structuredClone(v.components||[{name:'Harian',weight:30},{name:'UTS',weight:30},{name:'UAS',weight:40}]);cs[i].weight=Number(e.target.value);M({...modal,item:{...v,components:cs}})}}/><span>%</span><button type="button" className="icon-btn" aria-label={'Hapus komponen '+(i+1)} onClick={()=>M({...modal,item:{...v,components:(v.components||[{name:'Harian',weight:30},{name:'UTS',weight:30},{name:'UAS',weight:40}]).filter((_:any,j:number)=>i!==j)}})}><X size={15}/></button></div>)}</div><button type="button" className="btn" onClick={()=>M({...modal,item:{...v,components:[...(v.components||[{name:'Harian',weight:30},{name:'UTS',weight:30},{name:'UAS',weight:40}]),{name:'Komponen baru',weight:0}]}})}><Plus size={14}/>Tambah komponen</button><input type="hidden" name="components" value={JSON.stringify(v.components||[{name:'Harian',weight:30},{name:'UTS',weight:30},{name:'UAS',weight:40}])}/><small>Jumlah bobot wajib 100%. Nilai lama menyimpan aturan saat nilai diterbitkan.</small></div></>}
{k==='assignments'&&<>{field('Pengajar','teacherId',v.teacherId,d.teachers)}{field('Kelas','classId',v.classId,d.classes)}{field('Kitab','subjectId',v.subjectId,d.subjects)}{field('Hari','day',v.day??2,['Ahad','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'].map((name,id)=>({id,name})))}{field('Mulai','time',v.time||'07:00',undefined,'time')}{field('Selesai','end',v.end||'08:30',undefined,'time')}</>}
{k==='grades'&&<>{modal.classGrade?<><input type="hidden" name="studentId" value={v.studentId}/><input type="hidden" name="subjectId" value={v.subjectId}/><p className="full"><strong>{name('students',v.studentId)}</strong> · {name('subjects',v.subjectId)}</p></>:<label className="field">Mata pelajaran<select name="subjectId" value={v.subjectId||d.subjects[0]?.id} onChange={e=>M({...modal,item:{...v,subjectId:e.target.value}})}>{d.subjects.map((x:any)=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>}{(d.subjects.find((s:any)=>s.id===(v.subjectId||d.subjects[0]?.id))?.components||[]).map((x:any)=>field(`${x.name} (${x.weight}%)`,'score_'+x.name,v.scores?.[x.name]??(modal.classGrade?'':80),undefined,'number'))}{field('Catatan nilai','note',v.note,undefined,'text',false)}</>}
{k==='accounts'&&<>{field('ID akun ChatGPT','userId',v.userId)}{field('Nama pengguna','name',v.name)}{field('Identitas pengajar (untuk peran Pengajar)','teacherId',v.teacherId,[{id:'',name:'Bukan pengajar'},...d.teachers], 'text',false)}{field('Peran','role',v.role,['Orang Tua','Santri','Pengajar','Wali Kelas','Ketua Kamar','PIC Keamanan','Admin'])}{field('NIM anak terverifikasi (pisahkan koma)','studentIds',v.studentIds?.join(','),undefined,'text',false)}{field('ID kelas (pisahkan koma)','classIds',v.classIds?.join(','),undefined,'text',false)}<p className="full muted">Verifikasi relasi wali sebelum menautkan akun. Peran operasional melihat kelasnya; input absensi melalui tautan penugasan.</p></>}
<div className="modal-actions full"><button type="button" className="btn" disabled={busy} onClick={()=>M(null)}>Batal</button><button className="btn primary" disabled={busy}>{busy?'Menyimpan…':'Simpan perubahan'}<Check size={16}/></button></div></form>}
function periodStart(){if(period==='Rentang khusus')return rangeStart;if(period==='Hari ini')return date;if(period==='Minggu ini'){const a=new Date(date+'T12:00:00Z');a.setUTCDate(a.getUTCDate()-6);return a.toISOString().slice(0,10)}if(period==='Bulan ini')return date.slice(0,7)+'-01';if(period==='Tahun ajaran')return (Number(date.slice(0,4))-(Number(date.slice(5,7))<7?1:0))+'-07-01';return date.slice(0,5)+(Number(date.slice(5,7))<=6?'01-01':'07-01')}
function inPeriod(dt:string){return dt.slice(0,10)>=periodStart()&&dt.slice(0,10)<=date}
function dashboardPeriodRecords<T extends {date?:string}>(records:T[]) {
 const dated=records.filter(row=>typeof row.date==='string' && row.date.slice(0,10)<=date);
 const matching=dated.filter(row=>inPeriod(row.date!));
 if(matching.length)return {rows:matching,label:'Dalam periode ini'};
 // Show the last recorded day when the selected period has no activity.
 const latest=dated.reduce((max,row)=>row.date!.slice(0,10)>max?row.date!.slice(0,10):max,'');
 if(!latest)return {rows:matching,label:'Belum ada catatan'};
 return {rows:dated.filter(row=>row.date!.slice(0,10)===latest),label:'Terakhir · '+latest.split('-').reverse().join('/')};
}

function disciplinePanel(){
 const canManage=!preview&&(admin||security);
 const showOfficer=admin||security;
 const all=scoped('violations');
 const periodRecords=security?all.filter((row:{date:string})=>row.date>=securityPeriodStart(securityPeriod)&&row.date<=securityPeriod.date):all;
 const records=periodRecords.filter((row:any)=>!violationKind||(row.kind||'Pelanggaran')===violationKind);
 const list=searchRecords('violations',records.slice().sort((a:any,b:any)=>b.date.localeCompare(a.date)),showOfficer?'Cari nama, NIS, petugas, atau keterangan':'Cari nama, NIS, atau keterangan');
 const totals=new Map<string,number>();
 for(const row of all)totals.set(row.studentId,(totals.get(row.studentId)||0)+disciplinaryPoints(row)*(row.kind==='Remisi'?-1:1));
 const people=searchRecords('disciplineTotals',students,'Cari nama atau NIS untuk melihat saldo');
 const selectedIds=new Set(selection.violations||[]);
 const selectedRows=list.rows.filter((row:any)=>selectedIds.has(row.id)).map((row:any)=>row.id);
 const selectableRows=list.rows.slice(0,500).map((row:any)=>row.id);
 const allSelected=selectableRows.length>0&&selectableRows.every((id:string)=>selectedIds.has(id));
 function addDiscipline(kind:'Pelanggaran'|'Remisi'){
  M({kind:'violations',draftId:crypto.randomUUID(),item:{kind}});
 }
 return <section className="glass padding discipline-panel" aria-labelledby="discipline-title">
 <div className="section-heading">
  <div><h2 id="discipline-title">{parent?'Riwayat Pelanggaran dan Remisi':'Pelanggaran dan Remisi'}</h2>
   <p>Poin akhir dihitung dari seluruh pelanggaran dan remisi yang tercatat.</p></div>
  {canManage&&<div className="discipline-primary-actions">
   {security&&page==='Dashboard'&&<button type="button" className="btn" onClick={()=>{go('Posisi Santri');M({kind:'positions',draftId:crypto.randomUUID(),item:{}})}}><MapPin size={16}/>Input posisi / izin</button>}
   <button type="button" className="btn primary" disabled={busy} onClick={()=>addDiscipline('Pelanggaran')}><Plus size={16}/>Tambah pelanggaran</button>
   <button type="button" className="btn" disabled={busy} onClick={()=>addDiscipline('Remisi')}><Plus size={16}/>Tambah remisi</button>
  </div>}
 </div>
 {preview&&security&&<p className="info-strip">Pratinjau hanya baca. Masuk sebagai PIC Keamanan untuk mengelola catatan.</p>}
 {parent&&<div className="summary-row"><div><small>Total poin pelanggaran</small><b>{pointBalance(all)}</b></div></div>}
 <div className="discipline-filters">
  {list.input}
  <select aria-label="Jenis riwayat" value={violationKind} onChange={e=>{showViolationKind(e.target.value);Select({...selection,violations:[]})}}><option value="">Semua riwayat</option><option>Pelanggaran</option><option>Remisi</option></select>
  {canManage&&<button type="button" className="btn" disabled={!list.rows.length} onClick={async()=>{const report=reportRows(d,'violations',list.rows);try{await downloadWorkbook('rekap-pelanggaran',report.headers,report.rows)}catch{T('Unduhan rekap gagal.')}}}><Download size={16}/>Unduh rekap Excel</button>}
 </div>
 {canManage&&!!selectableRows.length&&<div className="discipline-bulk">
  <button type="button" className="btn" disabled={busy} onClick={()=>Select({...selection,violations:allSelected?[]:selectableRows})}>
   {allSelected?'Batalkan pilihan':list.rows.length>500?'Pilih 500 pertama':'Pilih semua'}
  </button>
  {!!selectedRows.length&&<button type="button" className="btn danger" disabled={busy} onClick={()=>M({kind:'delete',collection:'violations',ids:selectedRows})}>Hapus {selectedRows.length} terpilih</button>}
 </div>}
 <div id={security?'security-discipline-history':undefined} className={list.rows.length?"discipline-history":"discipline-history-empty"} tabIndex={list.rows.length?0:undefined} role="region" aria-label="Riwayat pelanggaran dan remisi">
 {list.rows.length?table([...(canManage?['Tindakan']:[]),'Tanggal','Santri','Jenis','Kategori','Poin','Keterangan',...(showOfficer?['PIC / Petugas Penginput']:[])],list.rows.map((row:any)=>[
  ...(canManage?[edit('violations',row,canManage,canManage)]:[]),row.date,name('students',row.studentId),row.kind||'Pelanggaran',row.kind==='Remisi'?'—':pill(violationCategory(row)),
  (row.kind==='Remisi'?'−':'+')+disciplinaryPoints(row),<span key="detail" className="discipline-description">{[row.title,row.detail].filter(Boolean).join(' · ')}</span>,
  ...(showOfficer?[row.actor?<span key="officer" className="discipline-officer"><b>{row.actor}</b>{row.actorRole&&<small>{row.actorRole}</small>}</span>:'Belum tercatat']:[]),
 ]),'discipline-history-table'):<p className="empty"><CheckCircle2 size={25} aria-hidden="true"/>Belum ada catatan yang cocok.</p>}
 </div>
 {!parent&&<details id={security?'security-discipline-points':undefined} className="discipline-summary"><summary>Rekap poin tiap santri</summary>{people.input}
  {table(['NIS','Santri','Poin akhir'],people.rows.map((student:any)=>[student.id,student.name,totals.get(student.id)||0]))}
 </details>}
 </section>
}
function dashboardServices(){
 const query=(queries.dashboardMenu||'').trim().toLocaleLowerCase('id-ID');
 const labels:Record<string,string>={'Identitas Anak':'Biodata Anak','Absensi Santri':'Absensi','E-Rapot':'E-Rapor','Input Nilai':'Nilai & Penilaian'};
 const services=NAV.filter(([label])=>label!=='Dashboard'&&allowedPages.includes(label)&&
  (label+' '+(labels[label]||'')).toLocaleLowerCase('id-ID').includes(query));
 return <section className="glass padding role-dashboard-services" aria-label="Menu layanan" id="menu-layanan">
  <h3>Menu layanan</h3>
  <div className="role-service-grid">{services.map(([label,Icon])=>
   <button className="btn role-service" type="button" key={label} onClick={()=>go(label)}>
    <Icon aria-hidden="true" size={21}/><span>{labels[label]||label}</span>
   </button>)}</div>{!services.length&&<p role="status">Menu tidak ditemukan.</p>}
 </section>;
}
function dashboard(){
const outsideCard = ((admin && !preview) || security) && <button className="stat glass outside-stat" onClick={()=>go('Posisi Santri')}>
 <div className="stat-top"><span>Santri di Luar Pondok</span><span className="stat-icon"><MapPin size={21}/></span></div>
 <strong>{positionTrips(d.positionEvents||[]).filter(trip=>!trip.returned).length}</strong>
 <div className="stat-bottom"><span>Sedang di luar saat ini</span><ArrowUpRight size={16}/></div>
</button>;
if(security){
 const summary=securitySummary(d,securityPeriod);
 return <div className="stack role-security-dashboard">
  <div className="role-home-tiles two">
   <button type="button" className="role-home-tile" onClick={()=>go('Posisi Santri')}><MapPin size={25}/><span>Belum kembali<strong>{summary.outside.length} santri</strong></span></button>
   <button type="button" className="role-home-tile" onClick={()=>go('Pelanggaran')}><ShieldAlert size={25}/><span>Pelanggaran pada periode ini<strong>{summary.violations.Ringan+summary.violations.Sedang+summary.violations.Berat} catatan</strong></span></button>
  </div>
  <section className="role-feature-card"><span className="role-feature-icon"><ShieldAlert size={35}/></span><div><h3>Monitoring Keamanan</h3><p>Pantau posisi santri dan riwayat izin.</p></div>
   <button className="btn primary" type="button" onClick={()=>go('Posisi Santri')}>Lihat Posisi</button>
  </section>
  {dashboardServices()}
  <SecurityDashboard summary={summary} period={securityPeriod} setPeriod={setSecurityPeriod} open={view=>{go('Pelanggaran');setDisciplineFocus(view);}}/>
 </div>;
}
if(role==='Pengajar'){
 const ownSessions=(d.teacherAttendance||[]).filter((row:any)=>inPeriod(row.date));
 const present=ownSessions.filter((row:any)=>row.status==='Hadir').length;
 const attendanceRate=ownSessions.length?new Intl.NumberFormat('id-ID',{style:'percent',maximumFractionDigits:1}).format(present/ownSessions.length):'—';
 const ownAssignments=d.assignments.filter((row:any)=>row.teacherId===d.teacherId);
 const books=[...new Set<string>(ownAssignments.map((row:any)=>name('subjects',row.subjectId)))];
 const selectedDay=new Date(date+'T12:00:00Z').getUTCDay();
 const daySchedule=ownAssignments.filter((row:any)=>row.day===selectedDay).sort((a:any,b:any)=>a.time.localeCompare(b.time));
 const schedule=daySchedule[0];
 const waliClasses=(d.waliClassIds||[]).map((id:string)=>name('classes',id));
 const substitutions=(d.teacherRequests||[]).filter((row:any)=>row.substituteId===d.teacherId&&row.status==='Disetujui')
  .sort((a:any,b:any)=>b.date.localeCompare(a.date));
 return <div className="stack">
 <div className="role-home-tiles two">
  <div className="role-home-tile"><BookOpen size={25}/><span>Kelas mengajar<strong>{new Set(ownAssignments.map((row:any)=>row.classId)).size} kelas</strong></span></div>
  <button type="button" className="role-home-tile" onClick={()=>go('Data Santri')}><Users size={25}/><span>Santri terhubung<strong>{d.students.length} santri</strong></span></button>
 </div>
 <section className="role-home-section"><h3>Jadwal Mengajar {date===today()?'Hari Ini':''}</h3>
  <div className="role-feature-card"><span className="role-feature-icon"><BookOpen size={32}/></span>
   {schedule?<div><span className="role-time-chip">{schedule.time} – {schedule.end}</span><h4>{name('subjects',schedule.subjectId)}</h4><p>{name('classes',schedule.classId)}{daySchedule.length>1&&' · '+(daySchedule.length-1)+' sesi lain'}</p></div>:<div><p>Belum ada jadwal pribadi pada tanggal terpilih.</p></div>}
   <a className="btn primary" href="#jadwal-pengajar">Lihat Jadwal</a>
  </div>
 </section>
 {dashboardServices()}
 <section className="glass padding role-teacher-overview">{heading('Penugasan Pengajar','Ringkasan kehadiran dan penugasan Anda.')}
 <div className="summary-row">
  <div><small>Kehadiran · {period.toLowerCase()}</small><b>{attendanceRate}</b><small>{present} hadir dari {ownSessions.length} sesi tercatat</small></div>
  <div><small>Kitab yang diajar</small><b>{books.join(' · ')||'Belum ada penugasan'}</b></div>
  <div><small>Status</small><b>{waliClasses.length?'Pengajar dan Wali Kelas':'Pengajar'}</b>{waliClasses.length>0&&<small>{waliClasses.join(' · ')}</small>}</div>
 </div>
 {pendingSubstitutions.length>0&&<div className="info-strip"><span>{pendingSubstitutions.length} penugasan pengganti menunggu konfirmasi.</span><button className="btn primary" onClick={()=>go(teacherRequestMenu)}>Lihat penugasan</button></div>}
 </section>
 <section className="glass padding role-teacher-schedules" id="jadwal-pengajar">
 <h3>Jadwal Mengajar</h3>
 <div className="toolbar"><button className="btn" aria-pressed={!allSchedules} onClick={()=>showAllSchedules(false)}>Jadwal pribadi</button><button className="btn" aria-pressed={allSchedules} onClick={()=>showAllSchedules(true)}>Seluruh pengajar</button></div>
 {allSchedules?table(['Pengajar','Hari','Jam','Kelas','Mata pelajaran'],(d.allTeacherSchedules||[]).map((a:any)=>[a.teacher,['Ahad','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'][a.day],a.time+' – '+a.end,classLabel(a.className),a.subject])):table(['Hari','Jam','Kelas','Mata pelajaran'],d.assignments.filter((a:any)=>a.teacherId===d.teacherId).map((a:any)=>[['Ahad','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'][a.day],a.time+' – '+a.end,name('classes',a.classId),name('subjects',a.subjectId)]))}
 {!allSchedules&&substitutions.length>0&&<><h3 className="sub-heading">Jadwal sebagai pengganti</h3>
  {table(['Tanggal','Jam','Kelas','Kitab','Status'],substitutions.map((row:any)=>[
   row.date,row.time+' – '+row.end,classLabel(row.className),row.subjectName,row.substituteResponse==='Terima'||row.acknowledgedAt?'Dikonfirmasi':'Disetujui admin',
  ]))}</>}
 {waliClasses.length>0&&<div className="account-categories"><button className="btn" onClick={()=>go('Nilai Akhlak')}>Isi nilai akhlak</button></div>}</section></div>;
}
const childAttendance=scoped('attendance');
const attendance=childAttendance.filter((x:any)=>inPeriod(x.date)),
 parentAttendance=attendanceSummary(role==='Orang Tua'?childAttendance:attendance),payments=scoped('payments'),{amount:total,paid,remaining}=summarizePayments(payments);
const violations=dashboardPeriodRecords(scoped('violations').filter(row=>row.kind!=='Remisi'));
const permissions=dashboardPeriodRecords(scoped('positions').filter(row=>leaveStatuses.some(status=>status===row.status)));
const teacherSessions=dashboardPeriodRecords(scoped('teacherAttendance'));
const teacherRate=teacherSessions.rows.length
 ? Math.round(100*teacherSessions.rows.filter(row=>row.status==='Hadir').length/teacherSessions.rows.length)+'%'
 : '—';
const stats=parent?[['Kehadiran',parentAttendance.rate,CalendarCheck,'Absensi Santri',parentAttendance.description],['Prestasi',scoped('achievements').length,Trophy,'Prestasi','Pencapaian membanggakan'],['Rata-rata nilai',scoped('grades').length?(scoped('grades').reduce((n:number,x:any)=>n+x.final,0)/scoped('grades').length).toFixed(1):'—',BookOpen,'E-Rapot','Semester '+d.settings.semester],['Sisa syahriah',paymentMoney(remaining),Wallet,'Syahriah','Informasi pembayaran anak'],['Total poin pelanggaran',pointBalance(scoped('violations')),ShieldAlert,'Pelanggaran','Setelah pengurangan remisi']]:[['Santri aktif',students.filter((x:any)=>isActiveStudent(x.status)).length,Users,'Data Santri',`${d.classes.length} kelas terhubung`],['Pelanggaran',violations.rows.length,ShieldAlert,'Pelanggaran',violations.label],['Izin santri',permissions.rows.length,CalendarDays,'Posisi Santri',permissions.label],['Kehadiran pengajar',teacherRate,GraduationCap,'Absensi Pengajar',teacherSessions.rows.length ? teacherSessions.rows.length+' sesi · '+teacherSessions.label : teacherSessions.label]];const days=Math.max(1,Math.min(366,Math.floor((new Date(date+'T12:00:00Z').getTime()-new Date(periodStart()+'T12:00:00Z').getTime())/86400000)+1));const chart=Array.from({length:days},(_,i)=>{const dt=new Date(date+'T12:00:00');dt.setDate(dt.getDate()-days+1+i);const r=attendance.filter((x:any)=>x.date===dt.toLocaleDateString('en-CA'));return {name:dt.toLocaleDateString('id-ID',days<=7?{weekday:'short'}:{day:'numeric',month:'short'}),...Object.fromEntries(['Hadir','Izin','Sakit','Alfa'].map(s=>[s,r.filter((x:any)=>x.status===s).length]))}});const percentage=total?Math.min(100,paid/total*100):0;
return <div className="reference-dashboard"><section className="welcome glass">{role==='Orang Tua'&&selected?<div className="role-child-card">
 <span className="role-child-photo">{selected.photo?<img src={selected.photo} alt=""/>:<Users aria-hidden="true" size={30}/>}</span>
 <div className="role-child-identity min-w-0"><small>Ananda</small><h2>{selected.name}</h2><p>{name('classes',selected.classId)}</p></div>
 <div className="role-child-actions flex min-w-0 flex-wrap items-center gap-2">
  <button className="btn primary" type="button" onClick={()=>go('Identitas Anak')}>Lihat Biodata<ArrowUpRight size={16}/></button>
  <button className="btn" type="button" onClick={()=>go('E-Rapot')}>Buka E-Rapor</button>
 </div>
 </div>:<div><span className="eyebrow"><i/>{d.settings.name}</span><h1>{parent?(santri?'Perkembangan saya':'Perkembangan anak'):'Ringkasan pondok'}</h1><p>{d.settings.pondok}</p><button className="btn primary" onClick={()=>go(parent?'E-Rapot':'Data Santri')}>{parent?'Buka E-Rapot':'Lihat data santri'}<ArrowUpRight size={16}/></button></div>}</section>{role==='Orang Tua'&&<section className="role-home-section">
 <h3>Informasi Putra / Putri</h3>
 <div className="role-home-tiles three">
  <button type="button" className="role-home-tile" onClick={()=>go('Identitas Anak')}><Users size={23}/><span><strong>{d.students.length}</strong>Anak tertaut</span></button>
  <button type="button" className="role-home-tile" onClick={()=>go('Absensi Santri')}><CalendarCheck size={23}/><span><strong>{parentAttendance.rate}</strong>Kehadiran</span></button>
  <button type="button" className="role-home-tile" onClick={()=>go('Prestasi')}><Trophy size={23}/><span><strong>{scoped('achievements').length}</strong>Prestasi</span></button>
 </div></section>}
 {role==='Orang Tua'&&dashboardServices()}
 <div className="stats">{(role==='Orang Tua'?stats.slice(2):stats).map(([label,value,Icon,dest,desc]:any,i)=><button className={'stat glass stat-'+i} key={label} onClick={()=>go(dest)}><div className="stat-top"><span>{label}</span><span className="stat-icon"><Icon size={21}/></span></div><strong><DashboardValue value={value} reduceMotion={Boolean(reduceMotion)}/></strong><div className="stat-bottom"><span>{desc}</span><ArrowUpRight size={16}/></div></button>)}{outsideCard}</div>
<div className={'dashboard-grid'+(!admin&&!parent?' dashboard-no-composition':'')}><section className="glass chart-panel"><div className="card-heading"><div><h3>Tren Kehadiran Santri</h3><small>{period} · hingga {date}</small></div><button className="icon-btn" onClick={()=>go('Absensi Santri')} aria-label="Rincian absensi"><ArrowUpRight size={19}/></button></div><div className="legend">{['Hadir','Izin','Sakit','Alfa'].map((x,i)=><span key={x}><i style={{background:['#148b69','#e3ae50','#72a9c2','#cf8585'][i]}}/>{x}</span>)}</div><div className="chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chart}><defs><linearGradient id="green" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#22a77a" stopOpacity={.23}/><stop offset="100%" stopColor="#22a77a" stopOpacity={0}/></linearGradient></defs><CartesianGrid vertical={false} stroke="#e5ede8" strokeDasharray="4 4"/><XAxis dataKey="name" axisLine={false} tickLine={false} tick={{fontSize:12,fontWeight:500,fill:'#8a9a93'}}/><YAxis allowDecimals={false} axisLine={false} tickLine={false} width={30} tick={{fontSize:12,fontWeight:500,fill:'#8a9a93'}}/><Tooltip/>{['Hadir','Izin','Sakit','Alfa'].map((x,i)=><Area key={x} type="monotone" dataKey={x} stroke={['#188b6d','#e3ae50','#72a9c2','#cf8585'][i]} fill={i?'transparent':'url(#green)'} strokeWidth={i?2:3} isAnimationActive={!reduceMotion}/>)}</AreaChart></ResponsiveContainer></div>{!attendance.length&&<small className="chart-note">Belum ada absensi. Grafik terisi setelah pencatatan.</small>}</section>
{admin?<StudentComposition students={d.students}/>:parent&&<section className="glass status-panel">
 <div className="card-heading"><div><h3>Syahriah Santri</h3><small>Ringkasan pembayaran</small></div><Users size={18}/></div>
 <div className="donut" style={{background:`conic-gradient(#168569 0% ${percentage}%,#d5b977 0% 100%)`}}><div><strong>{Math.round(percentage)}%</strong><small>Terbayar</small></div></div>
 <div className="status-legend">{[['Terbayar',paymentMoney(paid)],['Sisa tagihan',paymentMoney(remaining)]].map(([label,value],i)=><div key={label}><span><i style={{background:i?'#d5b977':'#168569'}}/>{label}</span><b>{value}</b></div>)}</div>
</section>}
<section className="glass santri-panel"><div className="card-heading"><div><h3>{parent?(santri?'Profil Saya':'Identitas Anak'):'Santri dalam Perhatian'}</h3><small>Ringkasan identitas dan keberadaan santri</small></div>{!parent&&<button className="text-btn" onClick={()=>go('Data Santri')}>Lihat semua<ArrowRight size={14}/></button>}{role==='Orang Tua'&&<button className="btn" onClick={()=>go('Identitas Anak')}>Lihat identitas lengkap</button>}</div>{table(['Santri','Kelas','Status','Posisi'],students.slice(0,4).map((s:any)=>[person(s),name('classes',s.classId),pill(s.status),<span className="location"><MapPin size={13}/>{displayPosition(s)}</span>]))}
</section>
<section className="glass activity-panel"><div className="card-heading"><div><h3>Agenda Mengaji</h3><small>Hari ini · {date}</small></div><CalendarDays size={18}/></div><div className="agenda-list">{d.assignments.filter((a:any)=>a.day===new Date(date+'T12:00:00').getDay()&&(!parent||a.classId===selected?.classId)).map((a:any)=><button className="agenda" key={a.id} onClick={()=>{A(a.id);go(parent?'Absensi Santri':'Absensi Pengajar')}}><span className="agenda-time">{a.time}<small>{a.end}</small></span><span><b>{name('subjects',a.subjectId)}</b><small>{name('teachers',effectiveTeacher(d,a,date))}<br/>{name('classes',a.classId)}</small></span><ChevronRight size={15}/></button>)}{!d.assignments.some((a:any)=>a.day===new Date(date+'T12:00:00').getDay())&&<div className="empty">Tidak ada jadwal hari ini.</div>}</div><div className="gentle-note"><Leaf size={20}/><p>Ilmu yang bermanfaat dimulai<br/>dari langkah kecil yang istiqamah.</p></div></section></div></div>}
async function batchAttendance(a:any){const teacherForm=document.getElementById('teacher-session') as HTMLFormElement;const teacherValues=teacherForm?Object.fromEntries(new FormData(teacherForm)):{status:'Hadir'};const items:any[]=[{collection:'teacherAttendance',item:{teacherId:effectiveTeacher(d,a,date),assignmentId:a.id,date,...teacherValues}}];for(const student of students.filter((x:any)=>x.classId===a.classId&&canAttendClass(x.status))){const form=document.getElementById('f'+student.id) as HTMLFormElement;if(form)items.push({collection:'attendance',item:{studentId:student.id,assignmentId:a.id,date,...Object.fromEntries(new FormData(form))}})}await mutate({action:'attendance_batch',items})}
const attendanceStatuses=['Hadir','Izin','Sakit','Alfa','Dispensasi'];
const attendanceDays=['Ahad','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
function attendance(teacher=false){
 const staff=role==='Pengajar', collection=teacher?'teacherAttendance':'attendance';
 const assignments=d.assignments.filter((row:any)=>!staff||row.teacherId===d.teacherId||effectiveTeacher(d,row,date)===d.teacherId);
 const filters=attendanceFilters[collection]||{};
 const inputAssignments=assignments.filter((row:any)=>
  (!filters.teacher||effectiveTeacher(d,row,date)===filters.teacher)&&
  (!filters.classId||row.classId===filters.classId)&&
  (!filters.subject||row.subjectId===filters.subject));
 const a=inputAssignments.find((row:any)=>row.id===assignment)||inputAssignments[0];
 const byAssignment=new Map<string,any>(assignments.map((row:any)=>[row.id,row]));
 const collapsibleHistory=admin&&!teacher;
 const groupedBy=collapsibleHistory?filters.groupBy||'class':'class';
 const category=groupedBy==='teacher'?'Pengajar':groupedBy==='subject'?'Kitab':'Kelas';
 const history=searchRecords(collection,(scoped(collection) as any[]).flatMap(row=>{
  const session=byAssignment.get(row.assignmentId);
  const classId=session?.classId||'';
  const subjectId=session?.subjectId||'';
  const teacherId=session?effectiveTeacher(d,session,row.date)||'':'';
  if ((filters.historyClass&&classId!==filters.historyClass)||
      (filters.historySubject&&subjectId!==filters.historySubject)||
      (collapsibleHistory&&filters.historyTeacher&&teacherId!==filters.historyTeacher)) return [];
  return [{...row,classId,subjectId,...(teacher?{}:{teacherId}),className:name('classes',classId),
   subjectName:name('subjects',subjectId),sessionTeacherName:name('teachers',teacherId)}];
 }).sort((left,right)=>right.date.localeCompare(left.date)),
 collapsibleHistory?'Cari nama, NIS, pengajar, kitab, atau tanggal':'Cari nama, NIS, kitab, status, atau tanggal');
 const groups=new Map<string,{label:string;records:typeof history.rows}>();
 for(const record of history.rows){
  const key=groupedBy==='teacher'?record.teacherId||'':groupedBy==='subject'?record.subjectId:record.classId;
  const group=groups.get(key);
  if(group)group.records.push(record);
  else groups.set(key,{
   label:(groupedBy==='teacher'?record.sessionTeacherName:groupedBy==='subject'?record.subjectName:record.className)
    .replace(/^—$/,category+' belum tersedia'),
   records:[record],
  });
 }
 function filterAttendance(key:string,value:string){
  if(key==='groupBy'||key.startsWith('history'))setOpenAttendanceGroup(null);
  setAttendanceFilters(previous=>({...previous,[collection]:{...previous[collection],[key]:value}}));
 }
 function filterControl(label:string,key:string,options:{id:string;name:string}[],all:string){
  return <label className="field">{label}<select value={filters[key]||''} onChange={e=>filterAttendance(key,e.target.value)}>
   <option value="">{all}</option>{options.map(option=><option key={option.id} value={option.id}>{(key==='classId'||key==='historyClass') ? classLabel(option.name) : option.name}</option>)}
  </select></label>;
 }
 const currentTeacher=a?effectiveTeacher(d,a,date):null;
 const holiday=a&&d.holidays?.some((h:any)=>h.date===date&&(h.classId==='all'||h.classId===a.classId));
 const scheduled=a&&new Date(date+'T12:00:00Z').getUTCDay()===a.day;
 const canWrite=Boolean(a&&write&&scheduled&&!holiday&&(!staff||currentTeacher===d.teacherId));
 const canArchive=write&&(admin||staff);
 const rows=!a?[]:teacher?d.teachers.filter((t:any)=>t.id===currentTeacher):students.filter((s:any)=>s.classId===a.classId&&canAttendClass(s.status));
 const teacherRecord=d.teacherAttendance?.find((row:any)=>row.teacherId===currentTeacher&&row.assignmentId===a?.id&&row.date===date);
 const statuses=attendanceStatuses;
 function archive(row:any){
  M({kind:'delete',collection,ids:[row.id]});
 }
 function historyTable(records:typeof history.rows){
  return table(['Tanggal','Nama',...(collapsibleHistory?['Kelas','Pengajar']:[]),'Kitab','Status','Catatan',...(canArchive?['Tindakan']:[])],records.map(row=>[
   row.date,name(teacher?'teachers':'students',(teacher?row.teacherId:row.studentId)||''),
   ...(collapsibleHistory?[row.className,row.sessionTeacherName]:[]),row.subjectName,pill(row.status),row.note||'—',
   ...(canArchive?[<div key="actions" className="row-actions">
    <button className="btn" onClick={()=>{if(admin)M({kind:'attendanceCorrection',collection,item:row});else{A(row.assignmentId);DT(row.date);window.scrollTo({top:0})}}}>{admin?'Edit':'Edit sesi'}</button>
    <button className="text-btn danger" disabled={busy} onClick={()=>archive(row)}>Hapus</button>
   </div>]:[]),
  ]));
 }
 return <section className="glass padding">
  {heading(teacher?'Absensi Pengajar':'Absensi Santri','Kehadiran per sesi, kelas, dan kitab.')}
  <h3 className="sub-heading">Input {teacher?'absensi pengajar':'absensi santri'}</h3>
  {admin&&<div className="attendance-filters">
   {filterControl('Pengajar sesi','teacher',d.teachers,'Semua pengajar')}
   {filterControl('Kelas sesi','classId',d.classes,'Semua kelas')}
   {filterControl('Kitab sesi','subject',d.subjects,'Semua kitab')}
  </div>}
  <div className="toolbar">
   <select aria-label="Penugasan" value={a?.id||''} onChange={e=>A(e.target.value)}>
    {!a&&<option value="">Tidak ada sesi yang cocok</option>}
    {inputAssignments.map((row:any)=><option key={row.id} value={row.id}>{name('classes',row.classId)} · {name('subjects',row.subjectId)} · {attendanceDays[row.day]} {row.time} · {name('teachers',effectiveTeacher(d,row,date)||'')}</option>)}
   </select>
   <input aria-label="Tanggal absensi" type="date" value={date} onChange={e=>{if(e.target.value)DT(e.target.value)}}/>

  </div>
  {a&&<>
   <div className="info-strip"><BookOpen size={18}/>{name('subjects',a.subjectId)} · {name('teachers',currentTeacher)} · {name('classes',a.classId)} · {a.time}–{a.end}</div>
   {holiday?<p className="warning">Hari libur. Pencatatan dinonaktifkan.</p>:!scheduled?<p className="muted">Pilih tanggal sesuai hari dalam jadwal penugasan.</p>:staff&&currentTeacher!==d.teacherId?<p className="muted">Sesi ini dipegang pengajar pengganti.</p>:null}
   {!teacher&&canWrite&&<div className="teacher-session">
    <div><b>{name('teachers',currentTeacher)}</b><small>Kehadiran pengajar untuk sesi ini</small></div>
    <form id="teacher-session" key={a.id+date+(teacherRecord?.time||'')}>
     <select name="status" aria-label="Kehadiran pengajar sesi" defaultValue={teacherRecord?.status||'Hadir'}>{statuses.map(x=><option key={x}>{x}</option>)}</select>
     <input name="note" placeholder="Materi / catatan mengajar" aria-label="Catatan mengajar" defaultValue={teacherRecord?.note||''}/>
    </form>
    <button className="btn primary" disabled={busy} onClick={()=>batchAttendance(a)}>Simpan pengajar & seluruh siswa</button>
   </div>}
   {table([teacher?'Pengajar':'Santri','Status','Keterangan','Tindakan'],rows.map((personRow:any)=>{
    const key=teacher?'teacherId':'studentId';
    const record=d[collection]?.find((x:any)=>x[key]===personRow.id&&x.assignmentId===a.id&&x.date===date);
    const formId='f'+personRow.id, sessionKey=date+a.id+personRow.id+(record?.time||'');
    return [
     teacher?<b>{personRow.name}</b>:person(personRow),
     canWrite?<select key={sessionKey} aria-label={'Status '+personRow.name} form={formId} name="status" defaultValue={record?.status||'Hadir'}>{statuses.map(x=><option key={x}>{x}</option>)}</select>:pill(record?.status||'Belum dicatat'),
     canWrite?<input key={sessionKey} aria-label={'Catatan '+personRow.name} form={formId} name="note" defaultValue={record?.note||''} placeholder="Opsional"/>:record?.note||'—',
     canWrite?<form id={formId} className="row-actions" onSubmit={e=>{e.preventDefault();save(collection,{id:record?.id||crypto.randomUUID(),[key]:personRow.id,assignmentId:a.id,date,...Object.fromEntries(new FormData(e.currentTarget)),time:new Date().toISOString()})}}>
      <button disabled={busy} className={'btn '+(record?'':'primary')}>{record?'Perbarui':'Simpan'}</button>
      {record&&canArchive&&<button type="button" className="text-btn danger" disabled={busy} onClick={()=>archive(record)}>Hapus</button>}
     </form>:'—',
    ];
   }),'attendance-entry')}
  </>}
  <h3 className="sub-heading">Riwayat {teacher?'Absensi Pengajar':'Absensi Santri'}</h3>
  {admin&&<div className="attendance-filters">
   {collapsibleHistory&&<label className="field">Kelompokkan riwayat
    <select value={groupedBy} onChange={e=>filterAttendance('groupBy',e.target.value)}>
     <option value="class">Kelas</option><option value="teacher">Pengajar</option><option value="subject">Kitab</option>
    </select>
   </label>}
   {collapsibleHistory&&filterControl('Pengajar riwayat','historyTeacher',d.teachers,'Semua pengajar')}
   {filterControl('Kelas riwayat','historyClass',d.classes,'Semua kelas')}
   {filterControl('Kitab riwayat','historySubject',d.subjects,'Semua kitab')}
  </div>}
  <div className="toolbar">{history.input}<button className="btn attendance-export" disabled={!history.rows.length} onClick={()=>csv(collection,history.rows)}><Download size={15}/>Rekap Excel (.xlsx)</button></div>
  <div className={'attendance-history'+(collapsibleHistory?' attendance-group-list':'')} tabIndex={groups.size?0:undefined} role="region" aria-label={'Riwayat absensi per '+category.toLowerCase()}>
   {!groups.size&&<p className="empty">Tidak ada catatan yang cocok.</p>}
   {Array.from(groups.entries()).sort(([,left],[,right])=>left.label.localeCompare(right.label,'id')).map(([key,{label,records}],index)=>{
    const expanded=!collapsibleHistory||openAttendanceGroup===key;
    const buttonId='attendance-group-'+index, panelId=buttonId+'-panel';
    return <section key={key} aria-label={label}>
     {collapsibleHistory?<button id={buttonId} type="button" className="attendance-group-trigger" aria-expanded={expanded} aria-controls={panelId}
      onClick={()=>setOpenAttendanceGroup(expanded?null:key)}>
      <span>{label}</span><small>{records.length} catatan</small><ChevronRight size={16} aria-hidden="true"/>
     </button>:<h4>{label} <small>· {records.length} catatan</small></h4>}
     {collapsibleHistory?<div id={panelId} hidden={!expanded} aria-labelledby={buttonId}>
      {expanded&&historyTable(records)}
     </div>:historyTable(records)}
    </section>;
   })}
  </div>
 </section>;
}
function content(){
if(!allowedPages.includes(page))return dashboard();
if(page==='Database Keamanan'&&admin)return <SecurityDirectory rows={d.securityStaff||[]} accounts={d.accounts} busy={busy} save={mutate}
 openAccount={id=>{setAccountSecurity(id);go('Manajemen Akun');}}/>;
if(page==='Manajemen Akun'&&admin)return <AccountManager data={d} user={user} busy={busy} mutate={mutate} refresh={()=>load()} initialSecurity={accountSecurity} onInitialSecurityHandled={()=>setAccountSecurity('')} initialTeacher={accountTeacher} onInitialTeacherHandled={()=>setAccountTeacher('')}/>;
if((page==='Database Nilai'&&admin)||(page==='Input Nilai'&&role==='Pengajar')){
 const activeTerm=termKey(d.settings);
 const terms=[...new Set<string>([activeTerm,...d.grades.map(termKey),
  ...students.flatMap((row:any)=>Object.keys(row.reportConduct||{})),...Object.keys(d.settings.reportPeriods||{})])].filter(key=>termLabel(key));
 const period=admin&&terms.includes(gradeDatabaseTerm)?gradeDatabaseTerm:activeTerm;
 const [year,semester]=JSON.parse(period);
 const current=period===activeTerm;
 const ownAssignments=admin?d.assignments:d.assignments.filter((row:any)=>row.teacherId===d.teacherId);
 const scopedClassIds=new Set(ownAssignments.map((row:any)=>row.classId));
 const directory=classDirectory(d,{year,semester},gradeCategory).rows
  .filter(row=>admin||scopedClassIds.has(row.id));
 const room=directory.find(row=>row.id===gradeClassId);
 const categories=admin?(gradeCategory?[gradeCategory]:['Putra','Putri']):[];
 const classGroups=categories.map(category=>({
  category,
  classes:gradeCategory===category?directory:classDirectory(d,{year,semester},category).rows,
  pending:current?students.filter((student:any)=>!student.classId&&student.status!=='Alumni'&&
   student.status!=='Boyong'&&reportCategory(student.gender)===category):[],
 }));
 const chooseGradeClass=(id:string,category?:string)=>{
  if(category!==undefined)setGradeCategory(category);
  setGradeClassId(id);
  setQueries(previous=>({...previous,gradeClassStudents:''}));
 };
 const studentById=new Map<string,any>(students.map((row:any)=>[row.id,row]));
 const gradesByStudent=new Map<string,any[]>();
 for(const grade of d.grades){
  if(termKey(grade)!==period||!room||(grade.classId&&grade.classId!==room.id))continue;
  const rows=gradesByStudent.get(grade.studentId)||[];
  rows.push(grade);
  gradesByStudent.set(grade.studentId,rows);
 }
 const subjects=room?[...new Set<string>([
  ...(current?ownAssignments.filter((row:any)=>row.classId===room.id).map((row:any)=>row.subjectId):[]),
  ...room.members.flatMap(member=>(gradesByStudent.get(member.id)||[]).map(row=>row.subjectId)),
 ])]:[];
 const benchmarks=admin&&room?classSubjectAverages(d.grades,d.students,period).get(room.id):undefined;
 const roster=room?searchRecords('gradeClassStudents',room.members.map(member=>({...studentById.get(member.id),...member})),
  'Cari nama atau NIS di kelas ini'):null;
 const numberFormat=new Intl.NumberFormat('id-ID',{maximumFractionDigits:2});
 const format=(n:number)=>numberFormat.format(n);
 return <section className="glass padding grade-class-panel">
  {heading(admin?'Database Nilai':'Input Nilai Santri','Pilih kelas untuk melihat daftar santri dan nilai.')}
  <div className="toolbar grade-class-filters">
   <label className="field">Putra / Putri<select value={gradeCategory} onChange={e=>{setGradeCategory(e.target.value);setGradeClassId('');}}>
    <option value="">Semua</option><option>Putra</option><option>Putri</option></select></label>
   {admin?<label className="field">Tahun ajaran / semester<select value={period} onChange={e=>{setGradeDatabaseTerm(e.target.value);setGradeClassId('');}}>
    {terms.map(key=><option key={key} value={key}>{termLabel(key)}</option>)}</select></label>:<p>{termLabel(period)}</p>}
  </div>
  {admin?<div className="grade-category-list">{classGroups.map(group=>{
   const pendingBySource=new Map<string,number>();
   for(const student of group.pending){
    const label=student.sourceClassName?.trim()||'Kelas belum diisi';
    pendingBySource.set(label,(pendingBySource.get(label)||0)+1);
   }
   return <section className="grade-category-group" key={group.category} aria-label={'Kelas '+group.category}>
    <h3>{group.category}</h3>
    {group.classes.length>0?<div className="grade-class-list">
     {group.classes.map(row=><button type="button" className="btn" key={row.id}
      aria-pressed={room?.id===row.id&&gradeCategory===group.category} onClick={()=>chooseGradeClass(row.id,group.category)}>
      <strong>{classLabel(row.name)}</strong><span>{row.members.length} santri</span>
     </button>)}
    </div>:<p>Belum ada anggota yang terdaftar di kelas resmi.</p>}
    {group.pending.length>0&&<details className="grade-unmapped">
     <summary>{group.pending.length} santri belum masuk kelas</summary>
     <p>Nama kelas di bawah berasal dari Data Santri. Tetapkan kelas resmi dari menu Data Santri sebelum mengisi nilai.</p>
     <ul>{[...pendingBySource].sort(([a],[b])=>a.localeCompare(b,'id',{numeric:true})).map(([label,count])=>
      <li key={label}><span>{label}</span><strong>{count} santri</strong></li>)}</ul>
     <button type="button" className="btn" onClick={()=>go('Data Santri')}>Buka Data Santri</button>
    </details>}
   </section>;
  })}</div>:<>
   <div className="grade-class-list" aria-label="Daftar kelas">
    {directory.map(row=><button type="button" className="btn" key={row.id} aria-pressed={room?.id===row.id}
     onClick={()=>chooseGradeClass(row.id)}>
     <strong>{classLabel(row.name)}</strong><span>{row.members.length} santri</span>
    </button>)}
   </div>
   {!directory.length&&<p role="status">Belum ada kelas dengan anggota pada pilihan ini.</p>}
  </>}
  {room&&roster&&<div className="grade-class-content">
   <h3>{classLabel(room.name)}</h3>
   {!current&&<p>Nilai kitab pada periode arsip tersedia untuk dilihat.</p>}
   {roster.input}
   {table(['No. Absen','Nama Santri / NIS',...subjects.map(id=>benchmarks?.has(id)?<span>{name('subjects',id)}<small className="grade-benchmark">Umum {format(benchmarks.get(id)!)}</small></span>:name('subjects',id)),'Rata-Rata',...(admin?['Akhlak']:[])],
    [...roster.rows].sort((a:any,b:any)=>Number(a.rollNumber||Infinity)-Number(b.rollNumber||Infinity)||a.name.localeCompare(b.name,'id'))
     .map((student:any)=>{
      const result=summarizeKitabGrades(gradesByStudent.get(student.id)||[],student.id,period);
      const bySubject=new Map(result.records.map((row:any)=>[row.subjectId,row]));
      const average=result.average==null?'—':format(result.average);
      const conduct=student.reportConduct?.[period];
      return [
       student.rollNumber||'—',<div className="grade-student-name"><strong>{student.name}</strong><small>{student.id}</small></div>,
       ...subjects.map(subjectId=>{
        const grade:any=bySubject.get(subjectId);
        const canInput=current&&write&&ownAssignments.some((row:any)=>row.classId===room.id&&row.subjectId===subjectId)&&
         (admin||!grade||grade.teacherId===d.teacherId);
        const score=Number.isFinite(grade?.final)?format(grade.final):'—';
        return canInput?<button type="button" className="btn grade-cell-edit"
         aria-label={(grade?'Edit':'Isi')+' nilai '+student.name+' · '+name('subjects',subjectId)}
         onClick={()=>M({kind:'grades',item:{...grade,studentId:student.id,subjectId},classGrade:true})}>{grade?score:'Isi nilai'}</button>:grade?<details className="grade-cell-detail"><summary>{score}</summary>
         <div>{Object.entries(grade.scores||{}).map(([component,value])=><small key={component}>{component}: {String(value)}</small>)}
         {grade.kkm!=null&&<small>KKM {grade.kkm}</small>}{grade.note&&<small>{grade.note}</small>}</div>
        </details>:score;
       }),average,
       ...(admin?[preview||!studentById.has(student.id)||(!current&&!conduct&&!result.records.length)?<span>{conduct||'—'}</span>:<form className="class-roll-edit"
        key={student.id+period+conduct} onSubmit={e=>{e.preventDefault();const grade=new FormData(e.currentTarget).get('grade');
         mutate({action:'save_conduct',item:{studentId:student.id,classId:studentById.get(student.id).classId,grade,term:period}});
        }}>
        <select name="grade" aria-label={'Akhlak '+student.name} required defaultValue={conduct||''}>
         <option value="">Pilih</option>{Object.entries(conductGrades).map(([letter,arabic])=><option key={letter} value={letter}>{letter} · {arabic}</option>)}
         {conduct&&!Object.hasOwn(conductGrades,conduct)&&<option value={conduct} disabled>{conduct} (nilai lama)</option>}</select>
        <button type="submit" className="btn" disabled={busy}>Simpan</button>
       </form>]:[]),
      ];
     }),'grade-class-table')}
  </div>}
 </section>;
}
if(page==='Nilai Akhlak'&&role==='Pengajar'){
 const key=termKey(d.settings);
 const classes=d.classes.filter((row:any)=>d.waliClassIds.includes(row.id));
 const classId=classes.some((row:any)=>row.id===conductClassId)?conductClassId:'';
 const entries=searchRecords('conduct',students.filter((row:any)=>d.waliClassIds.includes(row.classId)&&(!classId||row.classId===classId)),'Cari nama atau NIS santri');
 return <section className="glass padding">{heading('Nilai Akhlak','Semester '+d.settings.semester+' · '+d.settings.year)}
  <div className="toolbar grade-database-filters">
   {entries.input}
   <label className="field">Kelas
    <select value={classId} onChange={e=>setConductClassId(e.target.value)}>
     <option value="">Semua kelas binaan</option>
     {classes.map((row:any)=><option key={row.id} value={row.id}>{classLabel(row.name)}</option>)}
    </select>
   </label>
  </div>
  {table(['Santri','Kelas','Predikat'],entries.rows.map((row:any)=>[person(row),name('classes',row.classId),
   preview?row.reportConduct?.[key]||'—':<form className="toolbar" key={key+row.id+(row.reportConduct?.[key]||'')} onSubmit={e=>{e.preventDefault();const grade=new FormData(e.currentTarget).get('grade');mutate({action:'save_conduct',item:{studentId:row.id,grade,term:key}})}}>
    <select name="grade" aria-label={'Predikat akhlak '+row.name} required defaultValue={row.reportConduct?.[key]||''}>
     <option value="" disabled>Pilih predikat</option>
     {Object.entries(conductGrades).map(([letter,arabic])=><option value={letter} key={letter}>{letter} · {arabic}</option>)}
     {['D','E'].includes(row.reportConduct?.[key])&&<option value={row.reportConduct[key]} disabled>{row.reportConduct[key]} (nilai lama)</option>}
    </select><button type="submit" className="btn primary" disabled={busy}>Simpan</button>
   </form>,
  ]))}
 </section>;
}
if(page===teacherRequestMenu)return <TeacherRequests data={d} admin={admin} readOnly={Boolean(preview)} busy={busy} mutate={mutate} focusId={requestFocus}/>;
if(page==='Dashboard')return dashboard();
if(page==='Absensi Santri'&&role==='Orang Tua')return <FamilyAttendance key={selected?.id} student={selected}
 records={scoped('attendance')} assignments={d.assignments} subjects={d.subjects}/>;
if(page==='Absensi Santri')return attendance();if(page==='Absensi Pengajar')return attendance(true);
if(page==='Data Santri'){
 const categories=['Putra','Putri'];
 if(students.some((student:any)=>!reportCategory(student.gender)))categories.push('Belum diatur');
 const studentDirectoryGroup=(student:{status:string;gender?:string;importSource?:string})=>{
  if(student.status==='Alumni')return 'Alumni';
  if(isInactiveStudent(student.status))return 'Non Aktif';
  if(['Ndalem','Sawah','Santren'].includes(student.status))return 'Abdi Ndalem Pondok';
  return reportCategory(student.gender)==='Putri'&&/^putri-2026-baru-\d+$/.test(student.importSource||'')?'Lare Enggal':'Santri';
 };
 const directoryViews=['Santri','Non Aktif','Alumni','Abdi Ndalem Pondok','Pengajar','Pengurus',...(studentCategory==='Putri'?['Lare Enggal']:[])];
 const filteredStudents=admin?students.filter((student:any)=>
  (reportCategory(student.gender)||'Belum diatur')===studentCategory&&
  (studentDirectoryView==='Pengurus'?isCommitteeMember(student):
   studentDirectoryView==='Pengajar'?student.teachingStatus==='Pengajar':studentDirectoryGroup(student)===studentDirectoryView)):students;
 const list=searchRecords('students',filteredStudents.map((student:any)=>({...student,detail:[student.officialNisp,student.sourceClassName].filter(Boolean).join(' ')})),'Cari nama, NISP, kelas, atau kamar');
 const selectedInactive=admin&&write&&studentDirectoryView==='Non Aktif'
  ? list.rows.filter((student:any)=>isInactiveStudent(student.status)&&(selection.students||[]).includes(student.id))
  : [];
 const prepareBulk=(target:'Aktif'|'Alumni')=>M({kind:'studentMembership',target,items:selectedInactive.map((student:any)=>
  ({id:student.id,name:student.name,status:student.status}))});
 const intake=admin&&write&&<details>
  <summary>Impor Data Induk Santri</summary>
  <label className="field">File data induk JSON<input type="file" accept=".json,application/json" onChange={event=>{
   const file=event.target.files?.[0];setStudentImport(null);if(file)void previewStudentImport(file);event.target.value='';
  }}/></label>
  {studentImport&&<div className="stack">
   <p role="status">{studentImport.result.added} siap disimpan · {studentImport.result.existing} sudah ada · {studentImport.result.held.length} ditahan</p>
   <p>{studentImport.result.missingNisp} perlu NISP · {studentImport.result.unresolvedClass} perlu kelas</p>
   {!!studentImport.result.held.length&&<details><summary>Baris yang ditahan</summary><ul>{studentImport.result.held.map((row:any,i:number)=><li key={i}>{row.source} · {row.reason}</li>)}</ul></details>}
   <button type="button" className="btn primary" disabled={busy||!studentImport.result.added||studentImport.revision!==rev}
    onClick={async()=>{if(await mutate({action:'student_import_save',rows:studentImport.rows}))setStudentImport(null)}}>Simpan data santri valid</button>
  </div>}
 </details>;
 return <section className="glass padding">{heading('Data Santri','Satu identitas, seluruh perkembangan santri.','students','Tambah data',list.rows.map((student:any)=>student.id))}
 {admin&&<div className="toolbar" aria-label="Kelompok santri">{categories.map(category=>
  <button type="button" key={category} className={'btn'+(studentCategory===category?' primary':'')}
   aria-pressed={studentCategory===category} onClick={()=>{setStudentCategory(category);if(category!=='Putri'&&studentDirectoryView==='Lare Enggal')setStudentDirectoryView('Santri');setClassMap(null);Q('');Select({});}}>{category}</button>
 )}</div>}
 {admin&&<div className="toolbar" aria-label="Jenis data induk">{directoryViews.map(view=>
  <button type="button" key={view} className={'btn'+(studentDirectoryView===view?' primary':'')}
   aria-pressed={studentDirectoryView===view} onClick={()=>{setStudentDirectoryView(view);Q('');Select({});}}>{view}</button>
 )}</div>}
 {admin&&studentDirectoryView==='Pengurus'&&<p className="muted">Untuk menambahkan santri yang sudah terdaftar, buka Edit pada biodatanya dan pilih Pengurus di bagian Status pengurus.</p>}
 {admin&&studentDirectoryView==='Pengajar'&&<p className="muted">Untuk menandai santri yang mengajar, buka Edit pada biodata santri, lalu pilih Pengajar di bagian Status mengajar. Status keanggotaan tetap sama.</p>}
 <div className="toolbar">{list.input}<button className="btn" onClick={()=>csv('students',list.rows)}><Download size={16}/>Ekspor Excel (.xlsx)</button></div>
 {admin&&write&&studentDirectoryView==='Santri'&&['Putra','Putri'].includes(studentCategory)&&<details className="grade-unmapped">
  <summary>Petakan kelas hasil impor</summary>
  <button type="button" className="btn" onClick={()=>void previewClassMap()}>Periksa padanan kelas</button>
  {classMap&&<>
   <p role="status">{classMap.ready} siap dipetakan · {classMap.waiting} perlu konfirmasi</p>
   {classMap.groups.length>0&&table(['Kelas Excel','Kelas Si PESAT','Santri'],classMap.groups.map(group=>[group.source,group.target||'Perlu konfirmasi',group.count]))}
   <button type="button" className="btn primary" disabled={busy||!classMap.ready||classMap.revision!==rev}
    onClick={async()=>{if(await mutate({action:'student_class_map_save',category:studentCategory}))setClassMap(null)}}>Terapkan pemetaan kelas</button>
  </>}
 </details>}
 {selectedInactive.length>0&&<div className="toolbar" aria-label="Tindakan massal Non Aktif">
  <span>{selectedInactive.length} santri dipilih</span>
  <button type="button" className="btn primary" disabled={busy} onClick={()=>prepareBulk('Aktif')}>Aktifkan Kembali Terpilih</button>
  <button type="button" className="btn" disabled={busy} onClick={()=>prepareBulk('Alumni')}>Pindah ke Alumni Terpilih</button>
 </div>}
 {(!admin||studentDirectoryView==='Santri')&&intake}{table(['Identitas Santri','Kelas','Kamar','Status','Wali',''],list.rows.map((s:any)=>[person(s,admin?()=>M({kind:'studentDetails',item:{id:s.id}}):undefined),s.classId?name('classes',s.classId):s.sourceClassName?<span>{s.sourceClassName}<small> · Belum dipetakan</small></span>:'Belum diatur',s.room,<>{pill(s.status)}{admin&&s.status!=='Pengurus'&&isCommitteeMember(s)&&<small>Pengurus</small>}{admin&&s.teachingStatus==='Pengajar'&&<small>Pengajar</small>}</>,admin?(s.guardian||'Belum diisi'):'—',<div className="row-actions">
  {admin&&write&&studentDirectoryView==='Non Aktif'&&isInactiveStudent(s.status)&&<>
   <button type="button" className="btn" onClick={()=>M({kind:'studentMembership',item:{id:s.id,name:s.name,status:s.status},target:'Aktif'})}>Aktifkan Kembali</button>
   <button type="button" className="btn" onClick={()=>M({kind:'studentMembership',item:{id:s.id,name:s.name,status:s.status},target:'Alumni'})}>Pindah ke Alumni</button>
  </>}
  {admin&&<button className="text-btn" onClick={()=>{setGradeDatabaseTerm(termKey(d.settings));setGradeCategory(reportCategory(s.gender));setGradeClassId(s.classId);go('Database Nilai')}}>Lihat nilai</button>}{edit('students',s)}</div>]))}</section>;
}
if(page==='Data Pengajar'){
 const accountsByTeacher=new Map<string,any>((d.accounts||[]).filter((a:any)=>a.role==='Pengajar').map((a:any)=>[a.teacherId,a] as const));
 const list=searchRecords('teachers',d.teachers.map((teacher:any)=>({...teacher,
  email:accountsByTeacher.get(teacher.id)?.email,username:accountsByTeacher.get(teacher.id)?.username})),
  'Cari nama, NIP, email, atau username pengajar');
 return <section className="glass padding">{heading('Data Pengajar','Pengajar dan penugasan kitab per kelas.','teachers')}{list.input}
  {table(['Pengajar','Kontak','Penugasan',...(admin?['Akun login']:[]),'Tindakan'],list.rows.map((t:any)=>{
   const account=accountsByTeacher.get(t.id);
   const assignments=d.assignments.filter((a:any)=>a.teacherId===t.id);
   return [
    <button type="button" key="teacher" className="person student-details-trigger" disabled={!admin} aria-label={'Lihat biodata '+t.name} onClick={()=>M({kind:'teacherDetails',item:{id:t.id}})}><span className="avatar">{initials(t.name)}</span><span><b>{t.name}</b>{t.nip&&<small>NIP {t.nip}</small>}</span></button>,
    t.phone||'—',
    assignments.length?assignments.map((a:any)=><div key={a.id}>{name('subjects',a.subjectId)} · {name('classes',a.classId)}</div>):'—',
    ...(admin?[<div key="account" className="teacher-account-summary">
     {account?<><small>Email {account.email||'belum diatur'}</small><small>Username {(account.username?.startsWith('user-')?account.loginIdentity:account.username)||'belum diatur'}</small><small>{account.login==='Password'?'Password terpasang':'Password belum diatur'}</small></>:<small>Belum ada akun</small>}
     <button className="btn" onClick={()=>openTeacherAccount(t.id)}>Kelola akun</button>
    </div>]:[]),
    edit('teachers',d.teachers.find((teacher:any)=>teacher.id===t.id)),
   ];
  }))}
 </section>;
}
if(page==='Syahriah'){
 const payments=scoped('payments');
 const list=searchRecords('payments',payments,'Cari nama, NIS, atau bulan');
 return <section className="glass padding syahriah-panel">
  {heading('Sahriyah Santri','Ringkasan tagihan dan riwayat pembayaran bulanan.','payments')}
  <SyahriahSummary records={payments} students={students}/>
  <div className="toolbar syahriah-toolbar">
   {list.input}
   <button type="button" className="btn" disabled={!payments.length} onClick={()=>csv('payments')}><Download size={16}/>Unduh rekap Excel</button>
  </div>
  <div className="discipline-history" role="region" aria-label="Tabel tagihan Sahriyah" tabIndex={0}>
   {table(['Santri','Bulan','Total tagihan','Sudah dibayar','Sisa tagihan','Status',...(write?['Tindakan']:[])],
    list.rows.map((payment:any)=>[
     name('students',payment.studentId),payment.month,paymentMoney(payment.amount),paymentMoney(payment.paid),
     <strong key="balance" className={paymentBalance(payment)>0?'syahriah-unpaid':''}>{paymentMoney(paymentBalance(payment))}</strong>,
     <span key="status" className={'syahriah-status '+(paymentBalance(payment)>0?(payment.paid>0?'syahriah-partial':'syahriah-unpaid'):'syahriah-settled')}>
      {paymentStatus(payment)}
     </span>,...(write?[edit('payments',payment)]:[]),
    ]),'discipline-history-table')}
  </div>
 </section>;
}
if(page==='Identitas Anak'&&role==='Orang Tua')return <FamilyIdentity student={selected}
 className={classLabel(d.classes.find((room:{id:string})=>room.id===selected?.classId)?.name)}/>;
if(page==='Kalender Akademik'&&role==='Orang Tua'){
 const classId=selected?.classId;
 const assignments=d.assignments.filter((row:{classId:string})=>row.classId===classId);
 const subjectIds=new Set(assignments.map((row:{subjectId:string})=>row.subjectId));
 const classroom=d.classes.find((room:{id:string})=>room.id===classId);
 return <div className="stack">
  <section className="glass padding">{heading('Wali Kelas','Wali kelas dari data kelas anak.')}
   {table(['Kelas','Wali kelas'],classroom?[[classLabel(classroom.name),classroom.wali||'Belum ditunjuk']]:[])}
  </section>
  <section className="glass padding">{heading('Mata Pelajaran & Kitab','Kitab dan Fan Ilmu berdasarkan jadwal kelas.')}
   {table(['Mata pelajaran / kitab','Fan Ilmu'],d.subjects.filter((row:{id:string})=>subjectIds.has(row.id)).map(
    (row:{name:string;fanId?:string})=>[row.name,row.fanId?name('fans',row.fanId):'—']))}
  </section>
  <section className="glass padding">{heading('Jadwal Rutin','Jadwal mengaji kelas anak.')}
   {table(['Hari','Jam','Mata pelajaran / kitab','Pengajar'],assignments.slice().sort((a:{day:number;time:string},b:{day:number;time:string})=>
    a.day-b.day||a.time.localeCompare(b.time)).map((row:{day:number;time:string;end:string;subjectId:string;teacherId:string})=>
    [attendanceDays[row.day],row.time+'–'+row.end,name('subjects',row.subjectId),name('teachers',row.teacherId)]))}
  </section>
  <section className="glass padding">{heading('Kalender Libur','Hari libur pondok dan kelas anak.')}
   {table(['Tanggal','Kegiatan','Kelas'],d.holidays.filter((row:{classId:string})=>row.classId==='all'||row.classId===classId)
    .slice().sort((a:{date:string},b:{date:string})=>a.date.localeCompare(b.date)).map((row:{date:string;name:string;classId:string})=>
    [row.date,row.name,row.classId==='all'?'Seluruh pondok':name('classes',row.classId)]))}
  </section>
 </div>;
}
if(page==='E-Rapot'&&role==='Orang Tua'){
 if(!selected)return <section className="glass padding"><p>Belum ada santri yang tertaut ke akun ini.</p></section>;
 const terms=familyReportTerms(d.settings,d.grades,selected.id);
 const years=[...new Set(terms.map(term=>term.year))];
 const term=familyTerm&&years.includes(familyTerm.year)?familyTerm:{year:d.settings.year,semester:d.settings.semester};
 const semesters=[...new Set(['Ganjil','Genap',...terms.filter(entry=>entry.year===term.year).map(entry=>entry.semester)])];
 const result=familyReportSelection(d,selected,term);
 const historicalId='rapor-kelas-tercatat';
 const reportStudent=result.active?selected:{...selected,classId:historicalId};
 const classes=result.active?d.classes:result.className?[{id:historicalId,name:result.className,wali:''}]:[];
 const key=termKey(term);
 const reportData={...d,students:[reportStudent],classes,grades:result.records,assignments:result.active?d.assignments:[],
  settings:{...d.settings,...term,reportPeriods:result.window?{...d.settings.reportPeriods,
   [key]:{...d.settings.reportPeriods?.[key],...result.window}}:d.settings.reportPeriods}};
 return <section className="glass padding report">
  {heading('E-Rapor Latin',term.year+' · Semester '+term.semester)}
  <ReportControls data={reportData} student={reportStudent} admin={false} notify={T}
   save={async()=>false} saveSignatures={async()=>false} studentPicker={<div className="academic-filter-grid family-term-filters">
    <label className="field">Tahun Ajaran / Periode Ajaran<select value={term.year} onChange={e=>{
     const year=e.target.value, preserve=['Ganjil','Genap'].includes(term.semester)||terms.some(entry=>entry.year===year&&entry.semester===term.semester);
     setFamilyTerm({year,semester:preserve?term.semester:'Ganjil'});
    }}>
     {years.map(year=><option key={year}>{year}</option>)}</select></label>
    <label className="field">Semester<select value={term.semester} onChange={e=>setFamilyTerm({...term,semester:e.target.value})}>
     {semesters.map(semester=><option key={semester} value={semester}>{semester==='Ganjil'?'Ganjil (1)':semester==='Genap'?'Genap (2)':semester}</option>)}</select></label>
  </div>}/>
  <div className="report-header"><img className="pondok-logo report-logo" src="/logo-pondok.jpg" width={48} height={48} alt="Logo pondok"/>
   <h2>{d.settings.pondok}</h2><p>Laporan hasil belajar santri</p><h3>{selected.name}</h3>
   <small>NIS {selected.id}{result.className&&' · '+classLabel(result.className)}</small></div>
  {result.records.length?table(['Mata Pelajaran / Kitab','Komponen','Nilai akhir','KKM','Predikat'],result.records.map(row=>{
   const subject=d.subjects.find((entry:{id:string})=>entry.id===row.subjectId);
   const kkm=row.kkm??subject?.kkm;
   return [subject?.name||row.subjectId,Object.entries(row.scores||{}).map(([component,score])=>
    <span className="score" key={component}>{component}: {String(score)}</span>),row.final.toFixed(1),kkm??'—',kkm==null?'—':pill(row.final>=kkm?'Tuntas':'Belum tuntas')];
  })): <p className="empty">Belum ada nilai pada periode ini.</p>}
  <div className="report-summary"><b>Rata-rata: {result.average?.toFixed(1)??'—'}</b>
   <p>Akhlak: {selected.reportConduct?.[key]||'—'}</p>
   <p>Catatan wali kelas: {result.records.map(row=>row.note).filter(Boolean).join(' · ')||'Belum ada catatan.'}</p>
  </div>
 </section>;
}
if(page==='E-Rapot'){const grades=d.grades.filter((g:any)=>g.studentId===selected?.id&&g.year===d.settings.year&&g.semester===d.settings.semester);const studentPicker=<div className="report-student-picker">{!parent&&<SearchBox<any> label="Cari nama atau NIS" entries={students.map((s:any)=>recordSearch(d,s))} value={queries.reportStudent||''} onChange={value=>setQueries(previous=>({...previous,reportStudent:value}))} onSelect={entry=>{C(entry.row.id);setQueries(previous=>({...previous,reportStudent:entry.label}));Select({});}}/>}<select aria-label="Pilih santri rapor" value={selected?.id} onChange={e=>C(e.target.value)}>{students.map((s:any)=><option key={s.id} value={s.id}>{s.name} · {s.id}</option>)}</select></div>;
return <section className="glass padding report">{heading(role==='Pengajar'?'Input Nilai Santri':parent?'E-Rapor Latin':'E-Rapor Santri',`Tahun ajaran ${d.settings.year} · Semester ${d.settings.semester}`,'grades')}{role!=='Pengajar'&&!preview?<ReportControls studentPicker={studentPicker} data={d} student={selected} admin={admin&&!preview} notify={T} save={item=>mutate({action:"report_settings",item})} saveSignatures={item=>mutate({action:"report_signatures",item})}/>:<div className="report-tools no-print">{studentPicker}</div>}<div className="report-header"><img className="pondok-logo report-logo" src="/logo-pondok.jpg" width={48} height={48} alt="Logo pondok"/><h2>{d.settings.pondok}</h2><p>LAPORAN HASIL BELAJAR SANTRI</p><h3>{selected?.name}</h3><small>NIM {selected?.id} · {name('classes',selected?.classId)}</small></div>{table(['Mata Pelajaran / Kitab','Komponen','Nilai akhir','KKM','Predikat',''],grades.map((g:any)=>{const m=d.subjects.find((x:any)=>x.id===g.subjectId);return [m?.name,Object.entries(g.scores).map(([k,v]:any)=><span className="score" key={k}>{k}: {v}</span>),<b>{g.final.toFixed(1)}</b>,g.kkm??m?.kkm,pill(g.final>=(g.kkm??m?.kkm)?'Tuntas':'Perlu bimbingan'),edit('grades',g)]}))}<div className="report-summary"><b>Rata-rata: {grades.length?(grades.reduce((n:number,g:any)=>n+g.final,0)/grades.length).toFixed(1):'—'}</b><p>Catatan wali kelas: {grades.map((g:any)=>g.note).filter(Boolean).join(' · ')||'Belum ada catatan.'}</p></div></section>}
if(page==='Posisi Santri'&&parent&&d.settings.familyPositionVisible===false)return <section className="glass padding">Informasi posisi belum diaktifkan.</section>;
if(page==='Posisi Santri'){
 const managing=admin||security;
 const positionRows=scoped('positions');
 const statusOptions=[...new Set<string>([...positionStatuses,...positionRows.map((row:any)=>row.status)])];
 const list=searchRecords('positions',locationSearchRows()
  .sort((a:any,b:any)=>b.date.localeCompare(a.date)),security?'Cari nama, NIS, NICK, atau keterangan':'Cari nama, NIS, petugas, atau keterangan');
 const permissionPanel=<div className="stack">{!security&&heading('Lokasi dan Izin Santri','Riwayat lokasi, izin pulang, dan izin lainnya.','positions','Tambah lokasi / izin')}
   {preview&&<p className="info-strip">Pratinjau hanya baca. Masuk sebagai PIC Keamanan untuk mengelola catatan.</p>}
   <LocationFilters filters={locationFilters} options={statusOptions} search={list.input} onChange={next=>{
    setLocationFilters(next);Select(previous=>({...previous,positions:[]}));
   }} onReset={()=>setQueries(previous=>({...previous,positions:''}))}/>
   <p className="location-count" role="status">{list.rows.length} dari {positionRows.length} catatan</p>
   <div className="discipline-history" tabIndex={0} role="region" aria-label="Tabel riwayat lokasi dan izin">
    {!list.rows.length?<p className="empty">Tidak ada catatan yang cocok.</p>:
     table([...(write?['Tindakan']:[]),'Tanggal','Santri','Jenis catatan','Status saat dicatat','Batas kembali','Keterangan','PIC / Petugas Penginput'],
      list.rows.map((row:any)=>[...(write?[edit('positions',row)]:[]),row.date,
       <span key="student" className="discipline-officer"><b>{name('students',row.studentId)}</b><small>{row.studentId}</small></span>,
       row.type,pill(row.status),row.returnDate||'—',<span key="detail" className="discipline-description">{row.detail||'—'}</span>,
       row.actor?<span key="recorder" className="discipline-officer"><b>{row.actor}</b>{row.recorderRole&&<small>{row.recorderRole}</small>}</span>:'Belum tercatat',
      ]),'discipline-history-table')}
   </div>
  </div>;
 return <div className="stack">
  {admin&&<section className="glass padding location-history-panel">{permissionPanel}</section>}
  <PositionMonitor data={d} students={students} canRecord={!preview&&managing} showPermissionHistory={!managing} showFrequencyCharts={!security} showExitTotal={!security} familyView={role==='Orang Tua'}
   permissionPanel={security?permissionPanel:undefined} canManageTrips={security&&!preview}
   addPermission={security&&!preview?()=>M({kind:'positions',draftId:crypto.randomUUID(),item:{}}):undefined} busy={busy} officer={profile.name} reduceMotion={Boolean(reduceMotion)} mutate={mutate}/>
 </div>;
}
if(page==='Pelanggaran')return security?<div className="stack">
 <SecurityDisciplineSummary summary={securitySummary(d,securityPeriod)} period={securityPeriod} setPeriod={setSecurityPeriod} reduceMotion={Boolean(reduceMotion)}/>
 {disciplinePanel()}
 </div>:disciplinePanel();
if(page==='Prestasi'){
 const list=searchRecords('achievements',scoped('achievements').slice().reverse(),'Cari nama, NIM, atau prestasi');
 return <section className="glass padding">{heading('Prestasi','Merayakan setiap pencapaian santri.','achievements')}{list.input}{table(['Tanggal','Santri','Prestasi','Keterangan',''],list.rows.map((x:any)=>[x.date,name('students',x.studentId),x.title,x.detail,edit('achievements',x)]))}</section>;
}

if(page==='Database Kelas'&&admin)return <ClassDatabase data={d} busy={busy} revision={rev}
 add={()=>M({kind:'classes'})} edit={item=>M({kind:'classes',item})} mutate={mutate}/>;
if(page==='Akademik'){
 const active={year:d.settings.year,semester:d.settings.semester,category:'',month:''};
 const terms=academicTerms(d.settings,d.grades);
 const filters=academicFilter&&terms.some(term=>term.year===academicFilter.year&&term.semester===academicFilter.semester)?academicFilter:active;
 const scope=admin?academicScope<any>(d.settings,filters,filters.category,filters.month,d.students,d.grades):null;
 const editAcademic=!scope||scope.current;
 function updateAcademic(next:AcademicFilterValue){
  setAcademicFilter(next);
  Select({});
 }
 const classRows=d.classes.filter((row:any)=>!scope||scope.admitsClass(row.id));
 const classIds=new Set(classRows.map((row:any)=>row.id));
 const scheduled=d.assignments.filter((row:any)=>editAcademic&&(!scope||classIds.has(row.classId)));
 const subjectIds=!editAcademic&&scope?scope.historicalSubjects:new Set(scheduled.map((row:any)=>row.subjectId));
 const subjectRows=d.subjects.filter((row:any)=>!scope||(scope.current&&!filters.category)||subjectIds.has(row.id));
 const fanIds=new Set(subjectRows.map((row:any)=>row.fanId));
 const fanRows=(d.fans||[]).filter((row:any)=>!scope||(scope.current&&!filters.category)||fanIds.has(row.id));
 const fans=searchRecords('fans',fanRows,'Cari Fan Ilmu');
 const subjects=searchRecords('subjects',subjectRows,'Cari kitab atau Fan Ilmu');
 const assignments=searchRecords('assignments',scheduled,'Cari pengajar, kelas, atau kitab');
 const classroomRows=classRows.map((row:any)=>{
  const guardian=editAcademic?d.teachers.find((teacher:any)=>teacher.id===classGuardianId(d,row)):undefined;
  const members=[...(scope?.members.get(row.id)?.values()||[])];
  return {...row,members,wali:editAcademic?(guardian?.name||row.wali||'—'):'—',
   detail:members.map(student=>student.name+' '+student.id).join(' ')};
 });
 const classes=searchRecords('classes',classroomRows,admin?'Cari kelas, wali kelas, atau anggota':'Cari kelas atau wali kelas');
 const classDirectory=table([
  'Kelas',...(editAcademic?['Wali kelas']:[]),...(admin&&editAcademic?['Ketua kelas']:[]),
  ...(admin?[editAcademic?'Anggota kelas':'Santri dalam arsip nilai']:[]),...(admin&&editAcademic?['Tindakan']:[]),
 ],classes.rows.map((row:any)=>{
  const leader=row.members.find((student:any)=>student.id===row.leaderStudentId);
  return [classLabel(row.name),...(editAcademic?[row.wali]:[]),...(admin&&editAcademic?[leader?person(leader):'—']:[]),
   ...(admin?[row.members.length?<details className="class-member-list" key={row.id}><summary>{row.members.length} santri</summary>
    <ul>{row.members.map((student:any)=> <li key={student.id}>{student.name} <small>NIS {student.id}</small></li>)}</ul>
   </details>:'Belum ada anggota']:[]),
   ...(admin&&editAcademic?[edit('classes',d.classes.find((entry:any)=>entry.id===row.id))]:[])];
 }));
 const holidays=searchRecords('holidays',d.holidays.filter((row:any)=>!scope||
  (scope.admitsDate(row.date)&&(row.classId==='all'||classIds.has(row.classId)))),'Cari hari libur, kelas, atau tanggal');
 const archiveClassNames=new Set(classRows.map((row:any)=>row.name));
 const currentAssignments=new Map<string,string>(d.assignments.map((row:any)=>[row.id,row.classId]));
 const substitutions=(d.teacherRequests||[]).filter((row:any)=>row.status==='Disetujui'&&row.substituteId&&
  (!scope||(scope.admitsDate(row.date)&&(scope.current?classIds.has(currentAssignments.get(row.assignmentId)||''):archiveClassNames.has(row.className||'')))));
 const editKind=(kind:string)=>editAcademic?kind:undefined;
 return <div className="stack academic-page">
  {admin&&<AcademicFilters value={filters} terms={terms} settings={d.settings} onChange={updateAcademic} onReset={()=>updateAcademic(active)}/>}
  {scope&&!scope.current&&<p className="info-strip">Kelas dan kitab semester lampau diambil dari arsip nilai. Jadwal rutin, wali kelas, dan ketua kelas historis belum tersimpan.</p>}
  <section className="glass padding">
   {role!=='Pengajar'&&<>
   {heading('Fan Ilmu','Bidang ilmu dari kitab yang ditampilkan.',editKind('fans'),'Tambah data',fans.rows.map(row=>row.id))}
   {fans.input}{table(['Fan Ilmu (Latin)','Fan Ilmu (Arab)',''],fans.rows.map(row=>[row.name,<bdi key="arabic" dir="rtl">{row.nameArabic}</bdi>,editAcademic?edit('fans',row):null]))}
   </>}
   <div className={role==='Pengajar'?undefined:'sub-heading'}>{heading('Mata Pelajaran & Kitab','Kitab dan komponen penilaiannya.',editKind('subjects'),'Tambah data',subjects.rows.map(row=>row.id))}</div>
   {subjects.input}{table(['Kitab (Latin)','Kitab (Arab)','Fan Ilmu','KKM','Komponen',''],subjects.rows.map(row=>[
    row.name,<bdi key="arabic" dir="rtl">{row.nameArabic||'—'}</bdi>,name('fans',row.fanId),row.kkm,
    row.components.map((component:any)=> <span className="score" key={component.name}>{component.name} {component.weight}%</span>),editAcademic?edit('subjects',row):null,
   ]))}
  </section>
  <section className="glass padding">
   {heading('Penugasan & Jadwal','Jadwal rutin pengajar, kelas, dan kitab.',editKind('assignments'),'Tambah data',assignments.rows.map(row=>row.id))}
   {admin&&editAcademic&&write&&<details>
    <summary>Impor massal jadwal</summary>
    <label className="field">File jadwal JSON<input type="file" accept=".json,application/json" onChange={event=>{
     const file=event.target.files?.[0];
     setScheduleImport(null);
     if(file)void previewScheduleImport(file);
     event.target.value='';
    }}/></label>
    {scheduleImport&&<div className="stack">
     <p role="status">{scheduleImport.preview.added} siap disimpan · {scheduleImport.preview.duplicates} sudah ada · {scheduleImport.preview.corrected} relasi jilid akan diperbaiki · {scheduleImport.preview.held.length} ditahan</p>
     <details><summary>Baris yang ditahan</summary><ul>{scheduleImport.preview.held.map((row:any,i:number)=><li key={i}>{row.source} · {row.reason}</li>)}</ul></details>
     <button type="button" className="btn primary" disabled={busy||!(scheduleImport.preview.added||scheduleImport.preview.corrected)} onClick={async()=>{
      if(await mutate({action:'schedule_import_save',rows:scheduleImport.rows},result=>T(result.added+' jadwal disimpan.')))setScheduleImport(null);
     }}>Simpan jadwal yang valid</button>
    </div>}
   </details>}

   {editAcademic?<>{assignments.input}{table(['Pengajar','Kelas','Kitab','Hari','Jam',''],assignments.rows.map(row=>[
    name('teachers',row.teacherId),name('classes',row.classId),name('subjects',row.subjectId),attendanceDays[row.day],`${row.time}–${row.end}`,edit('assignments',row),
   ]))}</>:<p className="empty">Jadwal rutin tersedia untuk semester aktif.</p>}
   <h3 className="sub-heading">Jadwal Pengganti Disetujui</h3>
   {table(['Tanggal','Sesi','Pengajar awal','Pengganti','Kelas','Mata pelajaran'],substitutions.map((row:any)=>[
    row.date,[row.time,row.end].filter(Boolean).join('–'),row.teacherName||name('teachers',row.teacherId),row.substituteName,classLabel(row.className),row.subjectName,
   ]))}
  </section>
  <section className="glass padding">
   {heading(admin?'Database Kelas':'Kelas',editAcademic?'Daftar kelas dan anggota dari data induk santri.':'Kelas dan santri dengan nilai yang tercatat pada semester ini.',editKind('classes'),'Tambah data',classes.rows.map(row=>row.id))}
   {classes.input}{classDirectory}
   {admin&&<button type="button" className="btn" onClick={()=>go('Database Kelas')}>Buka Database Kelas</button>}
   <div className="sub-heading">{heading('Kalender Libur','Pengecualian absensi pondok atau kelas.',editKind('holidays'),'Tambah data',holidays.rows.map(row=>row.id))}</div>
   {holidays.input}{table(['Hari libur','Tanggal','Kelas',''],holidays.rows.map(row=>[
    row.name,row.date,row.classId==='all'?'Seluruh pondok':name('classes',row.classId),editAcademic?edit('holidays',row):null,
   ]))}
  </section>
 </div>;
}
if(page==='Manajemen Kamar'){
 const list=searchRecords('rooms',d.rooms.map((r:any)=>({...r,detail:students.filter((s:any)=>s.room===r.name).map((s:any)=>s.name+' '+s.id).join(' ')})),'Cari kamar, ketua, santri, atau NIM');
 return <section className="glass padding">{heading('Manajemen Kamar','Anggota mengikuti data induk santri.','rooms','Tambah kamar')}{list.input}<div className="room-grid">{list.rows.map((r:any)=><div className="room" key={r.id}><BedDouble size={28}/><h3>{r.name}</h3><p className="room-chief"><strong>Ketua kamar</strong><span>{r.chief||'Belum ditetapkan'}</span></p>{students.filter((s:any)=>s.room===r.name).map((s:any)=><div className="room-member" key={s.id}><div><strong>{s.name}</strong><small>NIS {s.id}</small></div>{admin&&<button type="button" className="btn" disabled={busy||d.rooms.length<2} onClick={()=>M({kind:'roomTransfer',item:{studentId:s.id,name:s.name,sourceId:r.id,room:r.name}})}>Pindah kamar</button>}</div>)}{edit('rooms',r)}</div>)}</div></section>;
}
if(page==='Laporan'){
 const archived=searchRecords('trash',(d.trash||[]).map((entry:any)=>({...entry,detail:Object.values(entry.records).flat().map((row:any)=>[row.name,row.studentId,row.id].filter(Boolean).join(' ')).join(' ')})),'Cari arsip menurut nama, NIM, atau modul');
 const audit=searchRecords('audit',d.audit,'Cari tindakan atau akun');
 return <section className="glass padding">{heading('Laporan & Rekap','Unduh data operasional atau cetak laporan.')}<div className="room-grid">{[['students','Data Santri'],['attendance','Absensi Santri'],['teacherAttendance','Absensi Pengajar'],['payments','Syahriah'],['grades','Nilai'],['violations','Pelanggaran'],['achievements','Prestasi'],['positions','Riwayat Izin']].map(([k,n])=><button className="export-card" key={k} onClick={()=>csv(k)}><FileText size={24}/><h3>{n}</h3><small>Unduh Excel (.xlsx)<Download size={14}/></small></button>)}</div>{write&&<><h3 className="sub-heading">Arsip Data Terhapus</h3>{archived.input}{table(['Tanggal','Modul','Jumlah',''],archived.rows.map((x:any)=>[new Date(x.date).toLocaleString('id-ID'),x.collection,Object.values(x.records).reduce((n:number,v:any)=>n+v.length,0),<button className="btn" disabled={busy} onClick={()=>mutate({action:'restore',ids:[x.id]})}>Pulihkan</button>]))}<h3 className="sub-heading">Audit aktivitas</h3>{audit.input}{table(['Waktu','Akun','Tindakan'],audit.rows.slice(0,30).map((x:any)=>[new Date(x.date).toLocaleString('id-ID'),x.actor,x.action]))}<h3 className="sub-heading">Cadangan Data</h3><p className="muted">Simpan salinan data operasional. Akun, file foto, dan template PDF dicadangkan melalui hosting.</p><a className="btn" href="/api/backup"><Download size={16}/>Unduh cadangan JSON</a></>}</section>;}
if(page==='Pengaturan')return <div className="stack"><BackgroundSettings current={d.settings.background} busy={busy} save={background=>mutate({action:"background",item:{background}})}/><section className="glass padding">{heading('Profil Saya','Pengaturan hanya berlaku untuk akun yang sedang masuk.')}{personalProfile()}</section>{d.emailEnrollment&&<section className="glass padding">
 {heading('Username admin sendiri','Atur username dan password untuk Gmail admin terverifikasi.')}
 <form className="form-grid" onSubmit={async e=>{
  e.preventDefault();
  const form=e.currentTarget;
  const values=new FormData(form);
  if(await mutate({action:'enable_email_login',item:{username:values.get('username'),password:values.get('password')}}))form.reset();
 }}>
 <label className="field">Gmail terverifikasi<input value={d.emailEnrollment} readOnly/></label>
 <label className="field">Username<input name="username" required minLength={3} maxLength={100} autoComplete="username"
  defaultValue={d.accountProfile?.username?.includes('@')?'':d.accountProfile?.username}/></label>
 <label className="field">Password baru<input name="password" type="password" autoComplete="new-password" minLength={10} required/></label>
 <button className="btn primary" disabled={busy}>Aktifkan login email</button>
 </form></section>}<section className="glass padding">{heading('Identitas Sistem','Sesuaikan nama, profil, dan periode akademik.')}<form className="form-grid" onSubmit={e=>{e.preventDefault();save('settings',{...d.settings,...Object.fromEntries(new FormData(e.currentTarget))})}}>{field('Nama sistem','name',d.settings.name)}{field('Nama pondok','pondok',d.settings.pondok)}<input type="hidden" name="admin" value={d.settings.admin}/>{field('Tahun ajaran','year',d.settings.year)}{field('Semester','semester',d.settings.semester,['Ganjil','Genap'])}<label className="check-field"><input type="checkbox" name="familyPositionVisible" defaultChecked={d.settings.familyPositionVisible!==false}/>Tampilkan posisi kepada santri dan wali yang terhubung</label><input type="hidden" name="photo" value={d.settings.photo}/><div className="full"><button className="btn primary" disabled={busy}>Simpan pengaturan<Check size={16}/></button></div></form></section></div>;
return null}
if(!d&&!checked)return <div className="loading"><span className="brand-mark"><BookOpen/></span><h2>Menyiapkan SIM-PON…</h2></div>;
if(accountView==='daftar-wali')return <GuardianRegistration/>;
if(accountView)return <AccountAuth view={accountView}/>;
if(!d||setupToken)return <div className="loading login-page"><span className="brand-mark"><BookOpen/></span><h2>{setupToken?'Atur Password Akun':'Masuk ke Si PESAT'}</h2><p>{err||(setupToken?'Buat kata sandi untuk akun Anda.':loginPortal==='wali'?'Masukkan NISP dan tanggal lahir (DDMMYYYY), atau gunakan kredensial dari Admin Pondok.':'Pilih jenis akun, lalu masuk dengan email atau identitas terdaftar dan kata sandi.')}</p><form className="login-form" onSubmit={login}>{!setupToken&&<><input type="hidden" name="portal" value={loginPortal}/>
<div className="dashboard-choice-grid" aria-label="Pilih dashboard">
 {dashboardChoices.map(({portal,label,icon:Icon})=><button type="button" key={portal} className="btn" aria-pressed={loginPortal===portal}
  disabled={loginBusy} onClick={()=>{setLoginPortal(portal);setChangeRequired(false);E('')}}><Icon size={16}/>{label}</button>)}
</div>
<details open={loginPortal===''||loginPortal==='santri'}><summary>Akses lain</summary><div className="toolbar">
 {([['santri','Santri'],['','Email / username']] as const).map(([portal,label])=><button type="button" className="btn" key={portal} disabled={loginBusy}
  aria-pressed={loginPortal===portal} onClick={()=>{setLoginPortal(portal);setChangeRequired(false);E('')}}>{label}</button>)}
</div></details>
<label className="field">{loginFields[loginPortal]||'Email atau username'}<input key={loginPortal} name="username" autoComplete="username" maxLength={100} required/></label></>}<PasswordField label={changeRequired?'Password sementara':'Password'} fresh={Boolean(setupToken)}/>{changeRequired&&<PasswordField label="Password pribadi baru" name="newPassword" fresh/>}{!setupToken&&loginPortal==='wali'&&<p>Lupa password? Hubungi Admin Pondok.</p>}{!setupToken&&loginPortal!=='wali'&&<div className="toolbar"><a href="/?akun=lupa">Lupa password</a><a href="/?akun=daftar">Daftar akun lewat email</a><a href="/?akun=verifikasi">Verifikasi email</a></div>}<button className="btn primary" disabled={loginBusy}>{loginBusy?'Memproses…':'Lanjutkan'}</button></form><a className="text-btn" href="/signin-with-chatgpt?return_to=/" target="_top">Akun admin ChatGPT (hosting Sites)</a></div>;
if(role==='Belum terhubung')return <div className="loading"><span className="brand-mark"><Users/></span><h1>Selamat datang di {d.settings.name}</h1><p>Akun belum ditautkan. Berikan ID di bawah kepada admin pondok agar permintaan bisa dicocokkan di Manajemen Akun.</p><code>{user}</code><button className="btn" onClick={()=>navigator.clipboard.writeText(user).then(()=>T('ID disalin'))}>Salin ID akun</button><a className="text-btn" href="/signout-with-chatgpt?return_to=/">Keluar</a>{toast&&<p>{toast}</p>}</div>;
const visible=NAV.filter(([label])=>allowedPages.includes(label));
const roleDashboard=page==='Dashboard'&&['Orang Tua','Pengajar','PIC Keamanan'].includes(role);
const greeting=({'Orang Tua':'Ayah dan Bunda','Pengajar':'Ustadz dan Ustadzah','PIC Keamanan':'Tim Keamanan'} as Record<string,string>)[role];
const pageHeading=<div className="page-heading"><div><div className="overline">{new Intl.DateTimeFormat('id-ID',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date())}</div><h2>{roleDashboard?'Assalamu’alaikum':page==='Dashboard'?('Dashboard '+dashboardTitle):page}{!roleDashboard&&<span className="heading-dot">.</span>}</h2><p>{roleDashboard?'Selamat datang, '+greeting+'.':page==='Dashboard'?'Assalamu’alaikum, selamat datang kembali. Semoga harimu penuh berkah.':'Kelola informasi pondok dalam satu ruang yang terhubung.'}</p></div>{!(security&&(page==='Dashboard'||page==='Pelanggaran'))&&<div className="heading-actions">{parent&&!santri&&!preview&&<select className="heading-child" aria-label="Pilih anak" value={selected?.id} onChange={e=>C(e.target.value)}>{d.students.map((s:any)=><option key={s.id} value={s.id}>{s.name}</option>)}</select>}{!(role==='Orang Tua'&&['E-Rapot','Kalender Akademik','Identitas Anak','Posisi Santri'].includes(page))&&<>{period==='Rentang khusus'&&<input className="heading-range-start" aria-label="Tanggal awal" type="date" value={rangeStart} max={date} onChange={e=>RS(e.target.value)}/>}<input aria-label="Tanggal akhir" type="date" value={date} min={period==='Rentang khusus'?rangeStart:undefined} onChange={e=>DT(e.target.value)}/><select className="heading-period" aria-label="Periode" value={period} onChange={e=>PE(e.target.value)}>{['Hari ini','Minggu ini','Bulan ini','Semester ini','Tahun ajaran','Rentang khusus'].map(x=><option key={x}>{x}</option>)}</select></>}{admin&&page==='Dashboard'&&<button className="btn" onClick={()=>csv('students')}><Download size={15}/><span>Unduh laporan</span></button>}</div>}</div>;
const homeDock=role==='Orang Tua'?['Dashboard','Identitas Anak','Absensi Santri','E-Rapot']:
 role==='Pengajar'?['Dashboard','Absensi Santri','Input Nilai',teacherRequestMenu]:
 ['Dashboard','Posisi Santri','Pelanggaran','Data Santri'];
const dockItems=roleDashboard?homeDock.flatMap(label=>visible.filter(([entry])=>entry===label)):
 visible.filter(([label])=>['Dashboard','Absensi Santri','E-Rapot','Laporan','Pengaturan'].includes(label));
const dockLabels:Record<string,string>={Dashboard:'Beranda','Identitas Anak':'Biodata','Absensi Santri':'Absensi','E-Rapot':'E-Rapor','Input Nilai':'Nilai',[teacherRequestMenu]:'Izin','Posisi Santri':'Posisi','Pelanggaran':'Pelanggaran','Data Santri':'Santri'};
return <div className="app-shell" data-role-theme={roleTheme[role]} data-role-dashboard={roleDashboard?'true':undefined}><div className="ambient a"/><div className="ambient b"/>{mobile&&<button className="sidebar-scrim" aria-label="Tutup menu" tabIndex={-1} onClick={()=>MB(false)}/>}<aside id="main-sidebar" className={'sidebar glass '+(mobile?'open':'')}><a className="brand" href="/"><img className="pondok-logo" src="/logo-pondok.jpg" width={44} height={44} alt=""/><span><b>{d.settings.name}</b><small>Terhubung dalam kebaikan</small></span></a><div className="pondok-label"><span className="live-dot"/>{d.settings.pondok}</div><span className="nav-caption">MENU UTAMA</span><nav aria-label="Menu utama">{visible.map(([n,Icon])=><button key={n} title={n} aria-label={parent&&!santri&&n==='Dashboard'?'Dashboard Anak':n} aria-current={page===n?'page':undefined} onClick={()=>go(n)} className={page===n?'active':''}><Icon size={18}/><span>{parent&&!santri&&n==='Dashboard'?'Dashboard Anak':n}</span>{page===n&&<i className="active-dot"/>}</button>)}</nav><div className="sidebar-bottom"><div className="help"><span><Leaf size={19}/><b>Tumbuh bersama SIM-PON</b></span><p>Satu langkah kecil,<br/>untuk masa depan yang baik.</p></div><button className="sidebar-user" disabled={Boolean(preview)} onClick={()=>M({kind:'profile'})}><span className="avatar">{profile.photo?<img src={profile.photo} alt="Profil"/>:initials(profile.name)}</span><span><b>{(parent&&!santri)?'Portal Orang Tua':profile.name}</b><small>{(parent&&!santri)?'Akses informasi anak':role}</small></span><ChevronRight size={17}/></button></div></aside><div className="main-shell"><div className="app-masthead"><header className="topbar"><div className="breadcrumb"><button className="icon-btn mobile-menu" onClick={()=>MB(!mobile)} aria-label={mobile?"Tutup menu":"Buka menu"} aria-expanded={mobile} aria-controls="main-sidebar"><Menu size={20}/></button><a className="topbar-brand" href="/" aria-label={d.settings.name}><img className="pondok-logo" src="/logo-pondok.jpg" width={34} height={34} alt=""/>{roleDashboard?<span className="role-home-brand-copy"><strong>{d.settings.name}</strong><small>Sistem Informasi Pesantren</small></span>:<strong>{d.settings.name}</strong>}</a><span>{'Ruang '+ dashboardTitle}</span><ChevronRight size={14}/><b>{page}</b></div><div className="top-actions"><span className="sync"><i className={err?'offline':''}/>{err?'Koneksi terputus':'Terhubung'}</span>{canPreview&&(preview?<button type="button" className="btn preview-return" onClick={()=>switchPreview(null)}><Eye size={15} aria-hidden="true"/>Kembali ke admin</button>:page!=='Dashboard'&&<button className="btn" onClick={()=>go('Dashboard')}><Eye size={15}/>Dashboard peran</button>)}<button className="icon-btn bell" aria-label={urgentRequestCount?'Notifikasi, '+urgentRequestCount+' pengajuan perlu tindakan':unreadRequestCount?'Notifikasi, '+unreadRequestCount+' pengajuan belum dibaca':d.overduePermissions?.length?'Notifikasi, '+d.overduePermissions.length+' izin terlambat':'Notifikasi'} onClick={()=>M({kind:'notifications'})}><Bell size={21}/>{Boolean(d.overduePermissions?.length||urgentRequestCount||unreadRequestCount||d.audit?.length||parent&&(scoped('positions').length||scoped('violations').length||scoped('achievements').length))&&<i aria-hidden="true" className={urgentRequestCount||unreadRequestCount||d.overduePermissions?.length?'bell-alert':'bell-activity'}/>}</button><span className="top-avatar">{profile.photo?<img src={profile.photo} alt="Profil"/>:initials(profile.name)}</span></div></header>{roleDashboard&&pageHeading}</div><main>{!roleDashboard&&pageHeading}
 {roleDashboard&&<label className="role-home-search"><Search size={20} aria-hidden="true"/><input type="search" aria-label="Cari menu layanan" placeholder="Cari menu layanan…" value={queries.dashboardMenu||''}
  onChange={e=>setQueries(previous=>({...previous,dashboardMenu:e.target.value}))}/>{queries.dashboardMenu&&<a href="#menu-layanan">Hasil</a>}</label>}{canPreview&&page==='Dashboard'&&<section className="glass padding role-preview-panel" aria-label="Pratinjau dashboard peran">
 <h3>Lihat dashboard peran</h3>
 <div className="dashboard-choice-grid">{dashboardChoices.map(({role:next,label,icon:Icon})=><button type="button" className="btn" key={next}
  aria-pressed={role===next} onClick={()=>switchPreview(next==='Admin'?null:next)}><Icon size={16}/>{label}</button>)}</div>
 {preview&&<p role="status">Pratinjau {dashboardTitle} · hanya lihat</p>}
 {(preview==='Orang Tua'||preview==='Pengajar')&&<label className="field">{preview==='Pengajar'?'Pengajar':'Santri'}
  <select value={previewScope} onChange={e=>{setPreviewScope(e.target.value);setQueries({});Select({});M(null)}}>
   {(preview==='Pengajar'?source.teachers:source.students).map((entry:any)=><option key={entry.id} value={entry.id}>{entry.name}</option>)}
  </select>
 </label>}
</section>}{d.demo&&<div className="demo-label"><i/>DATA DEMO · Data contoh untuk menjelajahi sistem{preview&&' · Pratinjau admin'}</div>}{err&&<div className="warning">{err}<button onClick={()=>load()}>Coba lagi</button></div>}<motion.div
  className="page-content"
  key={page + (parent ? '-parent' : '-staff')}
  initial={reduceMotion ? false : roleDashboard ? {opacity:0,y:5} : {opacity:0, y:8, filter:'blur(7px)'}}
  animate={{opacity:1, y:0, filter:'none'}}
  transition={panelTransition}
>{page==='Dashboard'&&!preview&&d.invitationRole&&<section className="glass padding">
  <AccountInvitations key={d.invitationRole} teachers={d.invitationTeachers||[]} students={[]} invitations={d.accountInvitations||[]} delegatedRole={d.invitationRole} refresh={()=>load()}/>
 </section>}{content()}</motion.div><footer><span>© {new Date().getFullYear()} {d.settings.name} · {d.settings.pondok}</span><span>Dikelola dengan aman, dipantau dengan hati.<Leaf size={12}/></span></footer></main></div>
{visible.length>1&&<nav className="glass quick-dock" aria-label="Akses cepat">{dockItems.map(([label,Icon])=><button key={label} type="button" className={page===label?'active':''} aria-current={page===label?'page':undefined} onClick={()=>go(label)}>{roleDashboard&&label==='Dashboard'?<House size={19} aria-hidden="true"/>:<Icon size={roleDashboard?19:16}/>}<span>{roleDashboard?(dockLabels[label]||label):label==='Absensi Santri'?'Absensi':label}</span></button>)}</nav>}
<AnimatePresence>{modal&&<motion.div className="modal-backdrop" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={panelTransition} onMouseDown={e=>{if(e.target===e.currentTarget&&!busy)M(null)}}><motion.div className={['students','studentDetails','teachers','teacherDetails'].includes(modal.kind)?'modal student-profile-modal':modal.kind==='notifications'?'modal notification-center':'modal'} initial={{y:reduceMotion?0:12,scale:reduceMotion?1:0.98}} animate={{y:0,scale:1}} exit={{y:reduceMotion?0:8,scale:reduceMotion?1:0.99}} transition={panelTransition} role="dialog" aria-modal="true" aria-label={modal.kind==='teacherDetails'?'Biodata Pengajar':modal.kind==='teachers'?'Formulir Data Pengajar':modal.kind==='studentDetails'?'Biodata Santri':modal.kind==='students'?'Formulir Data Induk Santri':'Formulir SIM-PON'}><div className="modal-heading"><h2>{({students:'Data Induk Santri',studentDetails:'Biodata Santri',studentMembership:'Konfirmasi perubahan status',teachers:'Data Pengajar',teacherDetails:'Biodata Pengajar',attendanceCorrection:'Edit catatan absensi',fans:'Fan Ilmu',subjects:'Pengaturan Mata Pelajaran',grades:'Nilai E-Rapot',payments:'Pembayaran Syahriah',achievements:'Prestasi Santri',violations:'Catatan Pelanggaran',positions:'Posisi & Izin Santri',assignments:'Penugasan Pengajar',classes:'Data Kelas',rooms:'Data Kamar',roomTransfer:'Pindah Kamar Santri',accounts:'Akun & Hak Akses',holidays:'Kalender Libur',notifications:'Kabar Pondok',delete:'Konfirmasi Hapus Data',profile:'Profil Pengguna'} as any)[modal.kind]}</h2><button className="icon-btn" aria-label="Tutup" onClick={()=>M(null)}><X size={20}/></button></div>{modal.kind==='teacherDetails'&&admin?<TeacherDetails value={d.teachers.find((t:any)=>t.id===modal.item.id)}/>:modal.kind==='studentDetails'?<div className="student-profile-sections student-details-body">
 {detailStudent?<FamilyIdentity student={detailStudent} className={name('classes',detailStudent.classId)}
  adminDetails={{initialClass:detailStudent.initialClassId?classLabel(d.classes.find((row:{id:string;name:string})=>row.id===detailStudent.initialClassId)?.name)||detailStudent.initialClassId:undefined,
   presence:studentPresenceLabel(displayPosition(detailStudent))}}/>:<p>Data santri tidak tersedia.</p>}
 </div>:modal.kind==='studentMembership'?<>
 {modal.items?<><p>Status <strong>{modal.items.length} santri</strong> akan diubah menjadi <strong>{modal.target}</strong>.</p>
  <ul className="membership-confirm-list">{modal.items.map((student:any)=><li key={student.id}>{student.name} · {student.status}</li>)}</ul>
 </>:<p>Status <strong>{modal.item.name}</strong> akan diubah dari <strong>{modal.item.status}</strong> menjadi <strong>{modal.target}</strong>.</p>}
 <div className="modal-actions">
  <button type="button" className="btn" disabled={busy} onClick={()=>M(null)}>Batal</button>
  <button type="button" className="btn primary" disabled={busy}
   onClick={()=>mutate({action:'student_membership_status',item:modal.items?{studentIds:modal.items.map((student:any)=>student.id),status:modal.target}:{studentId:modal.item.id,status:modal.target}})}>
   {modal.target==='Aktif'?'Ya, aktifkan kembali':'Ya, pindah ke Alumni'}
  </button>
 </div>
 </>:modal.kind==='delete'?<><p>{modal.ids.length} catatan akan dipindahkan ke arsip dan dapat dipulihkan oleh admin.{modal.collection==='rooms'&&' Kamar harus kosong sebelum bisa diarsipkan.'}{modal.collection==='students'&&' Data terkait ikut diarsipkan dan akun santri dinonaktifkan.'}</p><div className="modal-actions"><button className="btn" onClick={()=>M(null)}>Batal</button><button disabled={busy} className="btn danger" onClick={()=>mutate({action:'delete',collection:modal.collection,ids:modal.ids})}>Ya, hapus ke arsip</button></div></>:modal.kind==='roomTransfer'?<form className="form-grid" onSubmit={e=>{
 const roomId=new FormData(e.currentTarget).get('roomId');
 e.preventDefault();
 void mutate({action:'room_transfer',item:{studentId:modal.item?.studentId,sourceId:modal.item?.sourceId,roomId}});
}}><p className="full">{modal.item?.name} · Kamar asal {modal.item?.room}</p>
 <label className="field full">Kamar tujuan<select name="roomId" required><option value="">Pilih kamar</option>
 {d.rooms.filter((room:any)=>room.id!==modal.item?.sourceId).map((room:any)=><option key={room.id} value={room.id}>{room.name}</option>)}
 </select></label><div className="modal-actions full"><button type="button" className="btn" onClick={()=>M(null)}>Batal</button>
 <button type="submit" className="btn primary" disabled={busy}>Simpan perpindahan</button></div></form>:modal.kind==='profile'?<><div className="profile-editor">{personalProfile()}</div><p>Peran: <b>{role}</b></p>{d.accountProfile?.username&&<p>Username <b>{d.accountProfile.username}</b></p>}
 {d.accountProfile?.email&&<p>Email <b>{d.accountProfile.email}</b> · {d.accountProfile.emailVerifiedAt?'Terverifikasi':'Belum terverifikasi'}</p>}
 {d.accountProfile?.lastLoginAt&&<p>Login terakhir {new Date(d.accountProfile.lastLoginAt).toLocaleString('id-ID')}</p>}{write&&<button className="btn" onClick={()=>{go('Pengaturan');M(null)}}>Pengaturan profil</button>}<button className="btn" onClick={async()=>{if(authMethod==='platform'){location.href='/signout-with-chatgpt?return_to=/';return}await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});location.href='/'}}>Keluar</button></>:modal.kind==='notifications'?<><div className="info-strip"><Bell size={18} aria-hidden="true"/><strong>{urgentRequestCount} perlu tindakan</strong><span>{unreadRequestCount} pengajuan belum dibaca</span></div>{d.audit?.slice(0,5).map((a:any)=><div className="notification" key={a.id}><b>{a.action}</b><small>{new Date(a.date).toLocaleString('id-ID')}</small></div>)}{d.overduePermissions?.map((r:any)=><div className="notification" key={r.id}><b>Izin melewati batas kembali</b><small>{name('students',r.studentId)} · {r.returnDate}</small></div>)}
{[...requestNotices.filter(urgentRequest),...requestNotices.filter(row=>!urgentRequest(row)).slice(0,10)].map(row=>{
 const urgent=urgentRequest(row), read=seenRequests.includes(teacherRequestNoticeKey(row));
 return <article className={'notification request-notice'+(urgent?' request-notice-urgent':'')} key={row.id}>
  <div><strong>{row.type||'Pengajuan pengajar'}</strong><small>{row.teacherName||'Pengajar'} · {row.date}</small>
   <small>{[row.subjectName,classLabel(row.className),row.substituteName&&'Pengganti: '+row.substituteName].filter(Boolean).join(' · ')}</small></div>
  <div className="request-notice-status"><span className="pill">{teacherRequestStatus(row)}</span>
   {urgent&&<strong>Perlu tindakan</strong>}<span>{read?'Sudah dibaca':'Belum dibaca'}</span></div>
  <div className="request-actions">
   {urgent&&accountRole==='Pengajar'&&<SubstituteActions id={row.id} busy={busy} mutate={async body=>{const ok=await mutate(body);if(ok)markRequestRead(row);return ok;}}/>}
   {urgent&&accountRole==='Admin'&&['Terima','Tolak'].map(decision=><button type="button" key={decision}
    className={'btn '+(decision==='Terima'?'primary':'')} disabled={busy} onClick={async()=>{
     if(await mutate({action:'teacher_request_review',id:row.id,status:decision==='Terima'?'Disetujui':'Ditolak'}))markRequestRead(row);
    }}>{decision}</button>)}
   <button type="button" className="btn" onClick={()=>{markRequestRead(row);go(teacherRequestMenu);setRequestFocus(row.id);M(null);}}>Buka Pengajuan</button>
  </div>
 </article>;
})}
{parent&&selected&&[...scoped('positions'),...scoped('achievements'),...scoped('violations')].sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5).map((r:any)=><div className="notification" key={r.id}><b>{r.title||r.status}</b><small>{r.date}</small></div>)}
{!d.audit?.length&&!d.overduePermissions?.length&&!d.teacherRequests?.length&&!(parent&&(scoped('positions').length||scoped('achievements').length||scoped('violations').length))&&<p>Belum ada aktivitas baru.</p>}</>:form()}</motion.div></motion.div>}</AnimatePresence>{toast&&<div className="toast" role="status"><CheckCircle2 size={18}/>{toast}</div>}</div>
}



