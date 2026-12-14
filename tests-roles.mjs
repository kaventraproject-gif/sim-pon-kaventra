import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

const sql = new DatabaseSync(':memory:');
sql.exec('PRAGMA foreign_keys=ON');
for (const file of ['0000_silent_apocalypse', '0001_user_directory_schema', '0002_position_events']) {
  sql.exec(readFileSync('drizzle/' + file + '.sql', 'utf8'));
}
const DB = {
  prepare(query) {
    let params = [];
    return {
      bind(...values) { params = values; return this; },
      async first() { return sql.prepare(query).get(...params); },
      async run() { return { meta: { changes: Number(sql.prepare(query).run(...params).changes) } }; },
    };
  },
};
const objects=new Map();
globalThis.__rolesEnv = { DB, BUCKET:{get:async k=>objects.has(k)?{body:objects.get(k)}:null,put:async(k,v)=>objects.set(k,v),delete:async k=>objects.delete(k)} };
const plugin = { name: 'test-worker-env', setup(b) {
  b.onResolve({ filter: /^cloudflare:workers$/ }, () => ({ path: 'env', namespace: 'mock' }));
  b.onLoad({ filter: /.*/, namespace: 'mock' }, () => ({ contents: 'export const env=globalThis.__rolesEnv;' }));
} };
async function load(file) {
  const output = await build({ entryPoints: [file], bundle: true, platform: 'node', format: 'esm', write: false, plugins: [plugin] });
  return import('data:text/javascript;base64,' + Buffer.from(output.outputFiles[0].text).toString('base64'));
}

const data = await load('app/api/data/route.ts');
const template = await load('app/api/report-template/route.ts');
const backup = await load('app/api/backup/route.ts');
const auth = await load('app/api/auth/route.ts');
const { guardDashboard } = await load('lib/dashboard-guard.ts');
const origin = 'https://simpon.test';
let checks = 0;
function check(condition, message) {
  assert.ok(condition, message);
  console.log('PASS ' + message);
  checks++;
}

function makeRequest(path, { body, cookie, uid, email, ip, source = origin } = {}) {
  return new Request(origin + path, {
    method: body ? 'POST' : 'GET',
    headers: { origin: source, ...(ip ? { 'cf-connecting-ip': ip } : {}), ...(cookie ? { cookie } : {}), ...(uid ? { 'oai-authenticated-user-id': uid } : {}), ...(email ? { 'oai-authenticated-user-email': email } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}
async function request(path, args = {}) {
  const route = path === '/api/auth' ? auth : path === '/api/report-template' ? template : path === '/api/backup' ? backup : data;
  const response = await route[args.body ? 'POST' : 'GET'](makeRequest(path, args));
  return { status: response.status, cookie: response.headers.get('set-cookie')?.split(';')[0], ...await response.json() };
}

const owner = () => request('/api/data', { uid: 'owner' });
async function mutate(body, cookie) {
  const current = cookie ? await request('/api/data', { cookie }) : await owner();
  return request('/api/data', { cookie, uid: cookie ? undefined : 'owner', body: { revision: current.revision, ...body } });
}
const password = 'Testing-Only-Password-31';
const login = (username, secret = password) => request('/api/auth', { body: { username, password: secret } });
const create = (username, role, links = {}) => mutate({ action: 'account_save', item: {
  name: username, username, role, password, ...links,
} });

await owner();
const cases = [
  ['alpha', 'Admin', 'admin', {}],
  ['beta', 'Pengajar', 'pengajar', { teacherId: 't1' }],
  ['gamma', 'Orang Tua', 'orang-tua', { studentIds: ['2024001','2024003'], relation: 'Wali' }],
  ['delta', 'PIC Keamanan', 'keamanan', { responsibility: 'Piket' }],
  ['epsilon', 'Santri', 'santri', { studentIds: ['2024002'] }],
];
const sessions = {};
for (const [username, role, slug, links] of cases) {
  const created = await create(username, role, links);
  check(created.ok, 'Create ' + role);
  let logged;
  if(role==='Orang Tua'){
    const { username:nis,password:initial }=created.temporary;
    const first = {portal:'wali',username:nis,password:initial};
    check(nis==='2024001'&&(await login(nis,initial)).status===401,'NIS scoped to parent portal');
    const pending=await request('/api/auth',{body:first});
    check(pending.passwordChangeRequired&&!pending.cookie,'Temporary password cannot create a session');
    check((await request('/api/auth',{body:{...first,newPassword:initial}})).status===400,'Temporary password cannot be reused');
    logged=await request('/api/auth',{body:{...first,newPassword:password}});
    check((await request('/api/auth',{body:first})).status===401,'Temporary password consumed');
    const stored=sql.prepare('SELECT payload FROM pondok_state WHERE id=1').get().payload;
    check(!stored.includes(initial)&&!stored.includes(password),'Credentials stored as hashes');
  }else logged=await login(username.toUpperCase());
  check(logged.role === role && logged.redirect === '/dashboard/' + slug && logged.cookie, 'Resolve database role and dashboard for ' + role);
  sessions[username] = logged.cookie;
  const current = await request('/api/data', { cookie: logged.cookie });
  check(current.role === role && !current.data.credentials && !current.data.sessions && !JSON.stringify(current).includes(password), 'Protected response for ' + role);
  check(await guardDashboard(makeRequest(logged.redirect, { cookie: logged.cookie }), DB) === null, 'Own URL allowed for ' + role);
  const wrongPath = '/dashboard/' + (slug === 'admin' ? 'santri' : 'admin');
  const denied = await guardDashboard(makeRequest(wrongPath, { cookie: logged.cookie }), DB);
  check(denied.status === 303 && denied.headers.get('location') === logged.redirect, 'Other role URL denied for ' + role);
}
check((await guardDashboard(makeRequest('/dashboard/admin'), DB)).headers.get('location') === '/', 'Anonymous dashboard denied');
check((await create('aLpHa', 'Admin')).status === 400, 'Duplicate username case-insensitive');
check((await create('duplicate-teacher', 'Pengajar', { teacherId:'t1' })).status === 400, 'Duplicate teacher account rejected');
check((await create('duplicate-student', 'Santri', { studentIds:['2024002'] })).status === 400, 'Duplicate student account rejected');
check((await create('bad-parent', 'Orang Tua', { studentIds:['missing'] })).status === 400, 'Unknown student relation rejected');
check((await login('alpha', 'incorrect')).status === 401, 'Wrong password rejected');

const account = (await owner()).data.accounts.find(a => a.username === 'beta');
const adminSession = sessions.alpha;
const parent = await request('/api/data', { cookie: sessions.gamma });
check(parent.data.students.map(s => s.id).join(',') === '2024001,2024003' && parent.data.payments.every(p => ['2024001','2024003'].includes(p.studentId)), 'Parent sees only two linked children');
const student = await request('/api/data', { cookie: sessions.epsilon });
check(student.data.students.map(s => s.id).join(',') === '2024002', 'Student sees only self');
const teacher = await request('/api/data', { cookie: sessions.beta });
check(teacher.data.assignments.every(a => a.teacherId === 't1') && teacher.data.students.every(s => s.classId === 'k1'), 'Teacher sees own classes and assignments');
for (const key of ['beta','gamma','delta','epsilon']) {
  check((await mutate({ action:'account_status', id:account.id, active:false }, sessions[key])).status === 403, key + ' cannot change accounts through API');
}

const nomination={action:'teacher_request',item:{type:'Guru pengganti',assignmentId:'a1',date:'2026-11-17',note:'Izin uji',substituteId:'t2'}};
const nominationWithoutAccount={...nomination,item:{...nomination.item,date:'2026-11-03'}};
check((await mutate(nominationWithoutAccount,sessions.beta)).ok,'Nomination succeeds without a linked substitute account');
const dormantNomination=(await owner()).data.teacherRequests.find(row=>row.date==='2026-11-03'&&row.substituteId==='t2');
check(dormantNomination?.status==='Menunggu Konfirmasi Pengganti'&&
 (await request('/api/data',{cookie:sessions.beta})).data.substitutes.some(row=>row.id==='t2'&&row.name&&!Object.hasOwn(row,'available')),
 'Substitute list comes from teacher master data without account status');

const {paymentBalance,paymentStatus,summarizePayments}=await load('lib/payment-summary.ts');
const billingSummary=summarizePayments([{amount:250000,paid:250000},{amount:250000,paid:100000},{amount:250000,paid:0}]);
check(billingSummary.amount===750000&&billingSummary.paid===350000&&billingSummary.remaining===400000&&billingSummary.outstanding===2,
 'Sahriyah summary includes partial and unpaid invoices without counting paid invoices as outstanding');
check(paymentBalance({amount:0.3,paid:0.2})===0.1&&paymentStatus({amount:250000,paid:100000})==='Dibayar sebagian',
 'Sahriyah amount stays exact and partial payment remains visible');
const {groupStudentPayments}=await load('lib/payment-summary.ts');
const groupedPayments=groupStudentPayments([
 {id:'one',studentId:'s1',month:'2026-10',amount:250000,paid:250000},
 {id:'two',studentId:'s1',month:'2026-11',amount:250000,paid:100000},
 {id:'three',studentId:'s2',month:'2026-11',amount:250000,paid:0},
]);
const [firstGroupedBill,secondGroupedBill]=groupedPayments;
check(groupedPayments.length===2&&firstGroupedBill.records.length===2&&firstGroupedBill.amount===500000&&
 firstGroupedBill.paid===350000&&firstGroupedBill.remaining===150000&&secondGroupedBill.paid===0&&
 secondGroupedBill.remaining===250000,'Sahriyah groups monthly invoices by student and keeps partial balances separate');
const billing=(await owner()).data.payments;
const bill=billing.find(row=>row.studentId==='2024001');
const partialBill={...bill,paid:100000};
check((await mutate({collection:'payments',item:partialBill},sessions.gamma)).status===403,'Parent cannot edit Sahriyah payments');
check((await mutate({collection:'payments',item:{...partialBill,id:'duplicate-test-payment',_new:true}})).status===409,
 'New Sahriyah entry cannot silently overwrite an existing invoice');
check((await mutate({collection:'payments',item:partialBill})).ok,'Admin records a partial Sahriyah payment');
const familyBill=(await request('/api/data',{cookie:sessions.gamma})).data.payments.find(row=>row.id===bill.id);
check(paymentBalance(familyBill)===bill.amount-100000&&(await owner()).data.payments.length===billing.length,
 'Sahriyah balance follows saved transaction in both roles without creating another invoice');
check((await mutate({collection:'payments',item:bill})).ok,'Restore demo payment amount for remaining scenarios');

const violation = { id:'v1', title:'Pulang terlambat', category:'Sedang', points:2, studentId:'2024001', date:'2026-11-12', detail:'Uji' };
check((await mutate({ collection:'violations', item:{...violation,actor:'Nama palsu',actorId:'forged-id',actorRole:'Admin',_new:true} }, sessions.delta)).ok, 'Security can record a violation');
const originalOfficer=(await owner()).data.violations.find(row=>row.id===violation.id);
check(originalOfficer.actor==='delta'&&originalOfficer.actorId!=='forged-id'&&originalOfficer.actorRole==='PIC Keamanan','Server uses verified account for initial attribution');
check((await mutate({ collection:'violations',item:{...violation,_new:true} },sessions.delta)).status===409&&
 (await owner()).data.violations.filter(row=>row.id===violation.id).length===1,'Retried creation does not duplicate a violation');
check((await mutate({collection:'violations',item:{...violation,detail:'Edited by admin',actor:'Administrator',actorRole:'Admin'}})).ok,
 'Admin may edit a record made by security');
const editedOfficer=(await owner()).data.violations.find(row=>row.id===violation.id);
check(editedOfficer.actorId===originalOfficer.actorId&&editedOfficer.actor===originalOfficer.actor&&
 editedOfficer.actorRole===originalOfficer.actorRole&&editedOfficer.updatedBy==='owner','Editing retains first recorder and tracks editor separately');
const legacyViolation={...violation,id:'legacy-violation-attribution',points:0,detail:'Legacy detail'};
const stateFixture=JSON.parse(sql.prepare('SELECT payload FROM pondok_state WHERE id=1').get().payload);
stateFixture.violations.push(legacyViolation);
sql.prepare('UPDATE pondok_state SET payload=? WHERE id=1').run(JSON.stringify(stateFixture));
check((await mutate({collection:'violations',item:{...legacyViolation,detail:'Legacy correction'}})).ok,'Admin can update a legacy violation');
const legacyCorrected=(await owner()).data.violations.find(row=>row.id===legacyViolation.id);
check(!legacyCorrected.actor&&!legacyCorrected.actorId&&legacyCorrected.updatedBy==='owner','Editing legacy record never invents its original recorder');

check((await mutate({ collection:'positions', item:{ id:'p1-test', studentId:'2024001', status:'Izin keluar', date:'2020-01-01', returnDate:'2020-01-02', detail:'Uji' } }, sessions.delta)).ok, 'Security can record permission');
const security = await request('/api/data', { cookie: sessions.delta });
check(security.data.overduePermissions.length === 1 && !security.data.grades.length && !security.data.accounts.length, 'Security sees overdue alerts with no grades or account directory');
check((await mutate({ collection:'positions', item:{ id:'p2-test', studentId:'2024001', status:'Di pondok', date:'2020-01-03', detail:'Kembali' } }, sessions.delta)).ok, 'Security can record return');
check(!(await request('/api/data', { cookie: sessions.delta })).data.overduePermissions.length, 'Return clears overdue alert');
check(!(await request('/api/data', { cookie: sessions.epsilon })).data.violations.length, 'Unrelated student does not see violations');

const { effectiveTeacher, permissionFrequency, positionTrips } = await load('lib/operations.ts');
const { reportCsv } = await load('lib/csv.ts');
check((await mutate({ collection:'violations', item:{ ...violation, id:'bad-category', category:'Jenis lama' } }, sessions.delta)).status === 400, 'Invalid violation category rejected');
for (const category of ['Ringan','Sedang','Berat']) {
  check((await mutate({ collection:'violations', item:{ id:'category-'+category, studentId:'2024001', date:'2026-11-12', category, detail:'Uji kategori' } }, sessions.delta)).ok, 'Security saves '+category);
}
const reports = (await owner()).data;
for (const collection of ['attendance','positions','violations','achievements','grades','payments']) {
  const csv = reportCsv(reports, collection, [{studentId:'2024001', date:'2026-11-12', detail:'=1+1'}]);
  check(csv.includes('"ID Santri","Nama Santri"') && csv.includes('"2024001","Ahmad Fauzi"'), 'CSV resolves student identity for '+collection);
}
const exitBody = {action:'position_exit', item:{studentId:'2024001', at:'2020-01-04T11:00',
  destination:'Apotek', reason:'Obat', expectedAt:'2020-01-04T13:00'}};
check((await mutate(exitBody,sessions.gamma)).status === 403, 'Parent cannot register exit');
check((await mutate(exitBody,sessions.beta)).status === 403, 'Teacher cannot register exit');
check((await mutate(exitBody,sessions.delta)).ok, 'Security registers exit');
check((await mutate(exitBody,adminSession)).status === 400, 'Duplicate exit rejected even for admin');
let trips = positionTrips((await owner()).data.positionEvents);
check(trips.length === 1 && !trips[0].returned, 'Outside count increases and open trip is visible');
const parentTrip = (await request('/api/data',{cookie:sessions.gamma})).data.positionEvents;
check(parentTrip.length === 1 && !parentTrip[0].actorId &&
  !(await request('/api/data',{cookie:sessions.epsilon})).data.positionEvents.length, 'Family sees only linked student and no officer ID');
const returnBody = {action:'position_return', item:{studentId:'2024001',tripId:trips[0].id, at:'2020-01-05T00:10',note:'Kembali aman'}};
check((await mutate(returnBody,sessions.delta)).ok, 'Security registers return');
check((await mutate(returnBody,sessions.delta)).status === 400, 'Duplicate return rejected');
trips = positionTrips((await owner()).data.positionEvents);
check(trips.length === 1 && trips[0].returned && !trips.filter(t=>!t.returned).length, 'Return decreases outside count and preserves history');
check(trips[0].returned.at==='2020-01-04T17:10:00.000Z','Return time remains recorded in history');
const permits=permissionFrequency([
  {studentId:'2024001',date:'2020-01-04',status:'Izin keluar'},
  {studentId:'2024001',date:'2020-01-05',status:'Pulang'},
  {studentId:'2024001',date:'2020-01-05',status:'Di pondok'},
  {studentId:'2024001',date:'2020-01-06',status:'Pulang'},
],'2020-01-04','2020-01-05');
check(permits.counts.get('2024001').exits===1&&permits.counts.get('2024001').home===1&&
  permits.days.length===2,'Permission frequency counts exit and home leave only');
check(sql.prepare('SELECT COUNT(*) AS n FROM simpon_position_events').get().n === 2 &&
  sql.prepare('PRAGMA foreign_key_check').all().length === 0, 'Both movement events stored with valid foreign keys');
check((await mutate({collection:'settings',item:{...(await owner()).data.settings,familyPositionVisible:false}},adminSession)).ok &&
  !(await request('/api/data',{cookie:sessions.gamma})).data.positionEvents.length, 'Admin can hide family position information');

const conductTerm=JSON.stringify(['2026/2027','Ganjil']);
const conduct={action:'save_conduct',item:{studentId:'2024001',grade:'B',term:conductTerm}};
check((await request('/api/data',{cookie:sessions.beta})).data.waliClassIds.includes('k1'),'Teacher sees assigned homeroom role');
check((await mutate(conduct,sessions.beta)).ok,'Assigned class guardian records conduct');
check((await mutate({...conduct,item:{...conduct.item,studentId:'2024002'}},sessions.beta)).status===403,'Guardian cannot grade conduct outside own class');
check((await mutate({...conduct,item:{...conduct.item,grade:'D'}},sessions.beta)).status===400,'Guardian accepts only A, B, C');
check((await mutate(conduct,sessions.gamma)).status===403,'Parents cannot edit conduct');
const adminConduct={...conduct,item:{...conduct.item,classId:'k1',grade:'C'}};
const activeGradesBefore=(await owner()).data.grades;
check((await mutate({...adminConduct,item:{...adminConduct.item,classId:'k2'}})).status===409,'Admin conduct save rejects a stale or unrelated class');
check((await mutate(adminConduct)).ok&&(await owner()).data.students.find(row=>row.id==='2024001').reportConduct[conductTerm]==='C',
 'Admin records conduct in the selected active period');
check((await mutate({...adminConduct,item:{...adminConduct.item,grade:'B'}})).ok&&
 JSON.stringify((await owner()).data.grades)===JSON.stringify(activeGradesBefore),'Admin conduct change leaves kitab grades untouched');
const historicMarkTerm=JSON.stringify(['2025/2026','Genap']);
const historicConduct={...adminConduct,item:{...adminConduct.item,term:historicMarkTerm}};
check((await mutate(historicConduct)).status===400,'Admin cannot add conduct to an unknown period for the student');
const gradeState=(await owner()).data;
const gradeAssignment=gradeState.assignments.find(row=>row.classId==='k1');
const gradeSubject=gradeState.subjects.find(row=>row.id===gradeAssignment.subjectId);
check((await mutate({collection:'grades',item:{id:'grade-history-conduct-fixture',studentId:'2024001',subjectId:gradeSubject.id,
 year:'2025/2026',semester:'Genap',scores:Object.fromEntries(gradeSubject.components.map(c=>[c.name,75]))}})).ok,'Create a valid historical report period for the test student');
check((await mutate(historicConduct)).ok&&
 (await owner()).data.students.find(row=>row.id==='2024001').reportConduct[conductTerm]==='B'&&
 (await owner()).data.students.find(row=>row.id==='2024001').reportConduct[historicMarkTerm]==='C',
 'Admin updates historical conduct without changing the active term');
const { summarizeKitabGrades }=await load('lib/grade-summary.ts');
const gradeBase={studentId:'2024001',year:'2026/2027',semester:'Ganjil'};
const storedGrades=[
 {...gradeBase,id:'2024001:one:2026/2027:Ganjil',subjectId:'one',final:80,general:1},
 {...gradeBase,id:'legacy-copy',subjectId:'one',final:100},
 {...gradeBase,subjectId:'two',final:0},
 {...gradeBase,subjectId:'three',final:95,semester:'Genap'},
 {...gradeBase,subjectId:'four',final:95,studentId:'2024002'},
 {...gradeBase,subjectId:'five',final:NaN},
];
const resultGrades=summarizeKitabGrades(storedGrades,'2024001',conductTerm);
check(resultGrades.average===40&&resultGrades.records.length===2,'Average includes zero and counts each canonical kitab once in the selected term');
check(summarizeKitabGrades(storedGrades,'missing',conductTerm).average===null,'Missing grades do not produce a misleading zero');

const classroom=(await owner()).data.classes.find(row=>row.id==='k1');
const saveLeader=studentId=>mutate({collection:'classes',item:{...classroom,leaderStudentId:studentId}});
check((await saveLeader('2024002')).status===400,'Class leader must belong to the class');
check((await saveLeader('2024001')).ok&&(await owner()).data.classes.find(row=>row.id==='k1').leaderStudentId==='2024001','Admin can designate a class member as leader');
const currentStudent=(await owner()).data.students.find(row=>row.id==='2024001');
const contact={address:'Alamat uji',guardian:'Wali uji',guardianOccupation:'Pekerjaan uji',phone:'+62 8000'};
check((await mutate({collection:'students',item:{...currentStudent,...contact}},sessions.gamma)).status===403,'Parents cannot edit student contact data');
check((await mutate({collection:'students',item:{...currentStudent,...contact,address:' '+contact.address+' '}})).ok,'Admin updates student and guardian details');
const family=await request('/api/data',{cookie:sessions.gamma});
const linkedStudent=family.data.students.find(row=>row.id==='2024001');
check(Object.entries(contact).every(([key,value])=>linkedStudent[key]===value)&&!family.data.classes[0].leaderStudentId,
 'Parents read their linked family details and do not receive class leader identifiers');
const otherFamily=(await request('/api/data',{cookie:sessions.epsilon})).data;
const securityRoster=(await request('/api/data',{cookie:sessions.delta})).data.students;
check(!otherFamily.students.some(row=>row.id==='2024001')&&!securityRoster.some(row=>row.guardianOccupation||row.address||row.phone),
 'Other families and non-family staff do not receive private contacts');
const activeLeader=(await owner()).data.students.find(row=>row.id==='2024001');
check((await mutate({collection:'students',item:{...activeLeader,classId:'k2'}})).ok&&
 !(await owner()).data.classes.find(row=>row.id==='k1').leaderStudentId,'Moving a leader clears the former class leadership');
check((await mutate({collection:'students',item:{...activeLeader}})).ok,'Restore test student class');
const registryProfile={registryNumber:'0012',birthPlace:'Muntilan',birth:'2011-03-12',
  studentPhone:'081234567000',enrollmentDate:'2026-07-01',initialClassId:'k1',
  formalClass:'VII',formalSchool:'Sekolah Uji',formalSchoolStatus:'Belum lulus',
  fatherName:'Ayah Uji',fatherOccupation:'Guru',motherName:'Ibu Uji',motherOccupation:'Wirausaha',
  guardianRelation:'Paman',rt:'003',rw:'012',hamlet:'Dusun Uji',village:'Desa Uji',
  district:'Kecamatan Uji',city:'Kabupaten Uji',province:'Jawa Tengah',
  registrationDate:'2026-11-28',administrationStatus:'Lengkap',status:'Aktif'};
const saveProfile=patch=>mutate({collection:'students',item:{...activeLeader,...registryProfile,...patch}});
check((await saveProfile({administrationStatus:'Aktif'})).status===400,'Administrative completeness is distinct from membership');
check((await saveProfile({initialClassId:'unknown'})).status===400,'Initial class must refer to an existing class');
check((await saveProfile({enrollmentDate:'2026-02-30'})).status===400,'Invalid enrollment date is rejected');
check((await saveProfile({status:'Ndalem'})).ok&&
 (await owner()).data.students.find(s=>s.id==='2024001').status==='Ndalem','Master record accepts new membership status');
check((await saveProfile({})).ok,'Save new student profile sections');
const profileSnapshot=(await owner()).data.students.find(s=>s.id==='2024001');
check(Object.entries(registryProfile).every(([key,value])=>profileSnapshot[key]===value),
 'Profile fields round-trip using the same NISP');
const sessionDate='2026-11-24';
const ownStudentMark={id:'new',studentId:'2024001',assignmentId:'a1',date:sessionDate,status:'Hadir'};
const ownTeacherMark={id:'new',teacherId:'t1',assignmentId:'a1',date:sessionDate,status:'Hadir'};
for (const status of ['Ketua Pondok', 'Pengurus']) {
  check((await saveProfile({status})).ok, 'Save membership ' + status);
  const roster = (await owner()).data.students;
  check(roster.filter(s=>s.id===activeLeader.id).length===1 &&
    roster.find(s=>s.id===activeLeader.id).status===status, 'Membership change preserves a single profile for ' + status);
  check((await mutate({action:'attendance_batch',items:[
    {collection:'attendance',item:ownStudentMark},
    {collection:'teacherAttendance',item:ownTeacherMark},
  ]},sessions.beta)).ok, 'Attendance includes ' + status);
}
check((await saveProfile({})).ok, 'Restore test student membership');
check((await mutate({collection:'attendance',item:ownStudentMark},sessions.beta)).ok&&
  (await mutate({collection:'teacherAttendance',item:ownTeacherMark},sessions.beta)).ok,'Teacher creates attendance for own session and class');
check((await mutate({collection:'attendance',item:{...ownStudentMark,status:'Izin'}},sessions.beta)).ok&&
  (await mutate({collection:'teacherAttendance',item:{...ownTeacherMark,note:'Updated'}},sessions.beta)).ok,'Teacher updates both attendance records');
const markId='2024001:a1:'+sessionDate, teacherMarkId='t1:a1:'+sessionDate;
check((await mutate({collection:'attendance',item:{...ownStudentMark,id:'other',assignmentId:'a3'}},adminSession)).ok,'Prepare attendance belonging to a different teacher');
check((await mutate({action:'delete',collection:'attendance',ids:[markId,'2024001:a3:'+sessionDate]},sessions.beta)).status===403,'Teacher cannot archive other schedule data or partially archive a mixed request');
check((await request('/api/data',{cookie:sessions.beta})).data.attendance.some(row=>row.id===markId&&row.status==='Izin'),'Unauthorized archive leaves own record intact');
check((await mutate({action:'delete',collection:'attendance',ids:[markId]},sessions.beta)).ok&&
  (await mutate({action:'delete',collection:'teacherAttendance',ids:[teacherMarkId]},sessions.beta)).ok,'Teacher archives own student and teacher attendance');
const leaveWithoutSubstitute={action:'teacher_request',item:{type:'Izin',assignmentId:'a1',date:sessionDate,note:'Izin uji'}};
check((await mutate(leaveWithoutSubstitute,sessions.beta)).status===400,'New teacher leave requires a substitute');
check((await mutate({...leaveWithoutSubstitute,item:{...leaveWithoutSubstitute.item,type:'Guru pengganti'}},sessions.beta)).status===400,
 'Changing request type cannot bypass the substitute requirement');
check((await mutate({action:'attendance_batch',items:[
 {collection:'teacherAttendance',item:{teacherId:'t1',assignmentId:'a1',date:sessionDate,status:'Izin'}},
 {collection:'attendance',item:{studentId:'2024001',assignmentId:'a1',date:sessionDate,status:'Hadir'}}
]},adminSession)).ok,'Admin can record student attendance when the assigned teacher is absent without an approved substitute');
check((await mutate({ action:'account_status', id:account.id, active:false }, adminSession)).ok, 'Admin disables account');
check((await login('beta')).status === 401 && (await request('/api/data', { cookie:sessions.beta })).status === 401, 'Disabled account denied and old session revoked');
check((await mutate({ action:'account_status', id:account.id, active:true }, adminSession)).ok, 'Admin reactivates account');
const beforeReset = await login('beta');
check(beforeReset.ok, 'Reactivated account signs in');
const reset = 'Replacement-Password-34';
check((await mutate({ action:'account_reset', id:account.id, password:reset }, adminSession)).ok, 'Admin resets password');
check((await login('beta')).status === 401 && (await login('beta', reset)).ok && (await request('/api/data', { cookie:beforeReset.cookie })).status === 401, 'Only new password works after reset and prior session revoked');
check((await mutate({ action:'account_save', id:account.id, item:{ ...account, username:'beta-renamed' } }, adminSession)).ok, 'Edit username');
check((await login('beta-renamed', reset)).ok, 'Updated username works');
check((await mutate({ action:'account_delete', id:account.id }, adminSession)).ok, 'Archive account');
check((await login('beta-renamed', reset)).status === 401 && (await owner()).data.teachers.some(t=>t.id==='t1'), 'Archived account denied and teacher data kept');

const projected = sql.prepare('SELECT * FROM simpon_users WHERE username=?').get('beta-renamed');
check(projected.active === 0 && projected.archived_at && sql.prepare('PRAGMA foreign_key_check').all().length === 0, 'Relational directory tracks archive with valid foreign keys');
check(sql.prepare('SELECT COUNT(*) AS n FROM simpon_user_links WHERE user_id=?').get((await owner()).data.accounts.find(a=>a.username==='2024001').userId).n === 2, 'Two parent relationships indexed');
const state = JSON.parse(sql.prepare('SELECT payload FROM pondok_state WHERE id=1').get().payload);
check(state.credentials.every(c => !c.hash || c.hash.startsWith('$2b$')) && !JSON.stringify(state).includes(password), 'New passwords stored only as bcrypt hashes');
check((await request('/api/auth',{ source:'https://evil.test', body:{username:'alpha',password} })).status === 403, 'Cross-origin login rejected');
for (let i = 0; i < 8; i++) assert.equal((await login('rate-test', 'incorrect')).status, 401);
check((await login('rate-test', 'incorrect')).status === 429, 'Repeated login failures limited');
console.log(checks + ' role and migration checks passed');

const second = await create('other-wali','Orang Tua',{studentIds:['2024002']});
const secondBody = {portal:'wali',...second.temporary,newPassword:password};
const secondLogin = await request('/api/auth',{body:secondBody});
check(secondLogin.role==='Orang Tua','Independent NIS login for second wali');
check((await request('/api/data',{cookie:secondLogin.cookie})).data.students.map(s=>s.id).join()==='2024002','Second wali cannot read first wali student records');
const secondAccount=(await owner()).data.accounts.find(a=>a.username==='2024002'&&a.role==='Orang Tua');
const resetWali=await mutate({action:'account_reset',id:secondAccount.id});
check(Boolean(resetWali.temporary?.password)&&(await request('/api/data',{cookie:secondLogin.cookie})).status===401,'Admin reset issues temporary password and revokes old session');

const write = (collection,item,cookie) => mutate({collection,item,action:'upsert'},cookie);
const {academicMonths,academicScope,academicTerms,academicWindow}=await load('lib/academic-scope.ts');
const academicSettings={year:'2026/2027',semester:'Ganjil',reportPeriods:{
 '[\"2026/2027\",\"Ganjil\"]':{start:'2026-08-03',end:'2026-11-30'},
}};
const archiveTerm={year:'2025/2026',semester:'Genap'};
const academicStudents=[
 {id:'s1',classId:'current1',gender:'Laki-laki',status:'Aktif'},
 {id:'s2',classId:'current2',gender:'Perempuan',status:'Aktif'},
 {id:'s3',classId:'current1',gender:'Laki-laki',status:'Alumni'},
];
const academicGrades=[
 {...archiveTerm,studentId:'s1',classId:'past1',subjectId:'book1'},
 {...archiveTerm,studentId:'s1',classId:'past1',subjectId:'book2'},
 {...archiveTerm,studentId:'s2',classId:'past2',subjectId:'book3'},
];
const calendarNow=academicScope(academicSettings,academicSettings,'Putra','2026-09',academicStudents,academicGrades);
check(calendarNow.current&&calendarNow.admitsClass('current1')&&!calendarNow.admitsClass('current2')&&
 calendarNow.members.get('current1').size===1&&calendarNow.admitsDate('2026-09-08')&&!calendarNow.admitsDate('2026-10-08'),
 'Academic filters use current membership and intersect the selected month with the report period');
const academicArchive=academicScope(academicSettings,archiveTerm,'Putri','',academicStudents,academicGrades);
check(!academicArchive.current&&academicArchive.admitsClass('past2')&&!academicArchive.admitsClass('current2')&&
 academicArchive.historicalSubjects.size===1&&academicArchive.historicalSubjects.has('book3'),
 'Historical academic scope uses recorded class and subject links and respects gender');
check(academicTerms(academicSettings,academicGrades).some(term=>term.year===archiveTerm.year)&&
 academicMonths(academicWindow(academicSettings,academicSettings)).join() === '2026-08,2026-09,2026-10,2026-11',
 'Academic filters offer actual academic terms and the configured range');
check(academicWindow(academicSettings,archiveTerm).start==='2026-01-01'&&
 !academicScope(academicSettings,{year:'legacy',semester:'Other'},'','',academicStudents,academicGrades).admitsDate('2026-01-04'),
 'Academic fallback is bounded and unknown periods never include unrelated events');

const fan={id:'nahwu',name:'Nahwu',nameArabic:'النَّحْوُ'};
const kitab={id:'jurumiyah',fanId:fan.id,name:'Jurumiyah',nameArabic:'الآجُرُّومِيَّةُ',components:[{name:'Harian',weight:100}],kkm:75};
check((await write('fans',fan,sessions.gamma)).status===403,'Wali cannot change academic catalog');
check((await write('fans',fan)).ok,'Create Fan Ilmu with both scripts');
check((await write('fans',{...fan,id:'duplicate',name:'NAHWU'})).status===409,'Reject duplicate fan names');
check((await write('subjects',{...kitab,fanId:'missing'})).status===400,'Reject unrelated kitab');
check((await write('subjects',kitab)).ok,'Create linked bilingual kitab');
check((await write('subjects',{...kitab,name:'Matan Jurumiyah'})).ok&&(await owner()).data.subjects.some(s=>s.id===kitab.id&&s.name==='Matan Jurumiyah'),'Edit kitab with stable identity');
check((await mutate({action:'delete',collection:'fans',ids:[fan.id]})).status===400,'Cannot delete a referenced fan');
check((await mutate({action:'delete',collection:'subjects',ids:[kitab.id]})).ok&&!(await owner()).data.subjects.some(s=>s.id===kitab.id),'Archive kitab safely');

const {PDFDocument}=await import('pdf-lib');
const pdf=await PDFDocument.create();pdf.addPage([595.28,841.89]);
const upload={pdf:await pdf.saveAsBase64(),layout:{rows:2,step:25,fields:{student:[30,40,140,20],nis:[30,60,140,20],book:[30,130,140,20],score:[180,130,60,20]}}};
check((await request('/api/report-template')).status===403,'Anonymous template read denied');
check((await request('/api/report-template',{cookie:sessions.gamma,body:upload})).status===403,'Wali cannot change template');
check((await request('/api/report-template',{uid:'owner',body:{...upload,layout:{...upload.layout,rows:40}}})).status===400,'Template out-of-bounds layout rejected');
check((await request('/api/report-template',{uid:'owner',body:upload})).ok,'Admin template uploaded');
check((await request('/api/report-template',{uid:'owner'})).pdf===upload.pdf,'Admin gets original template unchanged');
check((await request('/api/report-template',{cookie:sessions.gamma})).status===403,'Wali cannot read Arabic template');
check((await request('/api/report-template',{cookie:sessions.beta})).status===403,'Teacher cannot read Arabic template');
check((await request('/api/report-template',{uid:'owner',body:{reset:true}})).ok&&(await request('/api/report-template',{uid:'owner'})).configured===false,'Admin restores default paper');
console.log(checks+' total checks');

const {arabicConduct,reportAttendance,reportTerm,termKey}=await load('lib/report-data.ts');
const currentTerm=(await owner()).data.settings;
const settingsPayload={action:'report_settings',item:{reportTerms:{Genap:'الثاني'},period:{start:'2026-07-01',end:'2026-12-31',issueDate:'2026-12-31'}}};
check((await mutate(settingsPayload,sessions.gamma)).status===403,'Wali cannot change report settings');
check((await mutate({...settingsPayload,item:{...settingsPayload.item,period:{start:'2026-12-31',end:'2026-07-01',issueDate:''}}})).status===400,'Reversed report dates rejected');
check((await mutate(settingsPayload)).ok&&(await owner()).data.settings.reportPeriods[termKey(currentTerm)].end==='2026-12-31','Report settings persisted for the academic term');
const reportStudent=(await owner()).data.students.find(s=>s.id==='2024001');
check((await write('students',{...reportStudent,rollNumber:'90',nameArabic:'أَحْمَد',reportConduct:{[termKey(currentTerm)]:'C'}})).ok,'Admin updates Arabic identity while preserving guardian conduct');
check(['A','B','C'].map(arabicConduct).join('')==='أبت','Conduct grades use requested Arabic equivalents');
const updatedStudent=(await request('/api/data',{cookie:sessions.gamma})).data.students.find(s=>s.id===reportStudent.id);
check(updatedStudent.nameArabic==='أَحْمَد'&&updatedStudent.rollNumber==='90'&&updatedStudent.reportConduct[termKey(currentTerm)]==='B','Linked wali can read persisted report identity');
const records=['Hadir','Sakit','Izin','Dispensasi','Alfa'].map((status,i)=>({studentId:'s1',assignmentId:i,date:'2026-07-02',status}));
const summary=reportAttendance([...records,{...records[0],date:'2026-08-01'},{...records[0],studentId:'s2'}],'s1',{start:'2026-07-01',end:'2026-07-31'});
check(JSON.stringify(summary)===JSON.stringify({sick:1,excused:1,alfa:1,dispensation:1,other:2,absent:4,presence:20}),'Attendance categories exclude other students and other dates');
check(reportAttendance(records,'s1')===null,'Missing semester dates never imply perfect attendance');
check(reportTerm({reportTerms:{Nahwu:'علم النحو'}},' NAHWU ')==='علم النحو','Admin Arabic mapping overrides a Latin label');
console.log(checks+' total checks');

const {rankSearch,recordSearch}=await load('lib/search.ts');
const testSearchData={students:[
 {id:'001-22',name:'Ahmad Fawzi',nameArabic:'أَحْمَدُ',classId:'a'},
 {id:'001-221',name:'Ahmad Fahmi',classId:'b'},
 {id:'992',name:'Fawzi Ahmad',classId:'b'},
],classes:[{id:'a',name:'Kelas Satu'},{id:'b',name:'Kelas Dua'}]};
const searchEntries=testSearchData.students.map(row=>recordSearch(testSearchData,row));
check(rankSearch(searchEntries,'00122').map(x=>x.row.id).join()==='001-22,001-221','Exact NIM ranks ahead of prefix and ignores separators');
check(rankSearch(searchEntries,'faw ahm')[0].label==='Fawzi Ahmad','Name prefix ranks ahead of mixed-order initials');
check(rankSearch(searchEntries,'أحمد')[0].row.id==='001-22','Arabic name can be found without harakat');
const recordEntry=recordSearch(testSearchData,{id:'payment-1',studentId:'001-22',month:'November'});
check(rankSearch([recordEntry],'00122').length&&rankSearch([recordEntry],'ahmad november').length,'Related records searchable by NIM and mixed terms');

const teacherEmail='pengajar.qa@example.test';
const teacherRow=(await owner()).data.teachers.find(t=>t.id!=='t1');
const emailAccount={action:'account_save',item:{role:'Pengajar',teacherId:teacherRow.id,loginEmail:teacherEmail,classIds:[]}};
const registered=await mutate(emailAccount);
check(registered.ok&&registered.temporary.username===teacherEmail,'Admin registers teacher email using linked teaching data');
const pendingTeacher=await login(teacherEmail,registered.temporary.password);
check(pendingTeacher.passwordChangeRequired&&!pendingTeacher.cookie,'Temporary teacher password cannot open an authenticated session');
const activatedTeacher=await request('/api/auth',{body:{username:teacherEmail.toUpperCase(),password:registered.temporary.password,newPassword:'Teacher-QA-Personal-Password-73'}});
check(activatedTeacher.role==='Pengajar'&&activatedTeacher.cookie,'Teacher signs in with email and personal password');
check((await request('/api/data',{cookie:activatedTeacher.cookie})).data.teacherRequests.some(row=>row.id===dormantNomination.id),
 'Nomination reaches substitute once they sign in with a linked account');

check((await login(teacherEmail,'Teacher-QA-Personal-Password-73')).role==='Pengajar','Repeat teacher login needs no platform ID');
check((await mutate(nomination,adminSession)).ok,'Admin nominates substitute for a scheduled session');
const teacherRequest=(await owner()).data.teacherRequests.find(row=>row.assignmentId==='a1'&&row.date==='2026-11-17'&&row.type==='Guru pengganti');
check(teacherRequest?.status==='Menunggu Konfirmasi Pengganti','New nomination waits for substitute first');
const incoming=(await request('/api/data',{cookie:activatedTeacher.cookie})).data;
check(incoming.teacherRequests.some(row=>row.id===teacherRequest.id)&&!incoming.assignments.some(row=>row.id==='a1'),'Nominee sees request without access to the class');
check(!(await request('/api/data',{cookie:sessions.gamma})).data.teacherRequests?.some(row=>row.id===teacherRequest.id),'Parent cannot see the nomination');
const review={action:'teacher_request_review',id:teacherRequest.id,status:'Disetujui'};
const accept={action:'teacher_request_response',id:teacherRequest.id,decision:'Terima'};
check((await mutate(review,adminSession)).status===400,'Admin cannot approve before substitute responds');
check((await mutate(accept,adminSession)).status===400,'Admin cannot respond on behalf of the nominee');
check((await mutate(accept,activatedTeacher.cookie)).ok,'Nominee can accept');
const accepted=(await owner()).data.teacherRequests.find(row=>row.id===teacherRequest.id);
check(accepted.status==='Menunggu Persetujuan'&&accepted.substituteResponse==='Terima'&&accepted.substituteRespondedAt&&accepted.substituteRespondedBy,'Acceptance persists before admin approval with actor attribution');
check((await mutate(accept,activatedTeacher.cookie)).status===400,'Reject a duplicate response');
const {isAwaitingAdmin:requiresAdminNotice}=await load('lib/teacher-request-status.ts');
const adminInbox=(await request('/api/data',{cookie:adminSession})).data.teacherRequests;
check(adminInbox.some(row=>row.id===teacherRequest.id&&requiresAdminNotice(row)),'Admin session receives a request after substitute confirmation');
check((await mutate(review,adminSession)).ok,'Admin approves confirmed request');
const reviewedInbox=(await request('/api/data',{cookie:adminSession})).data.teacherRequests;
check(!reviewedInbox.some(row=>row.id===teacherRequest.id&&requiresAdminNotice(row)),'Reviewed request leaves the admin action queue');
check((await owner()).data.teacherRequests.find(row=>row.id===teacherRequest.id).status==='Disetujui','Teacher sees final approval');
const declineNomination={...nomination,item:{...nomination.item,date:'2026-12-08'}};
check((await mutate(declineNomination,adminSession)).ok,'A different session can receive a nomination');
const declinedId=(await owner()).data.teacherRequests.find(row=>row.date===declineNomination.item.date&&row.type==='Guru pengganti').id;
check((await mutate({...accept,id:declinedId,decision:'Tolak'},activatedTeacher.cookie)).ok,'Nominee can decline');
check((await owner()).data.teacherRequests.find(row=>row.id===declinedId).status==='Ditolak Pengganti'&&
 (await mutate({...review,id:declinedId},adminSession)).status===400,'Decline updates history and blocks approval');
check((await mutate(declineNomination,adminSession)).ok,'A replacement can be nominated after a decline');
const scheduled = (await owner()).data;
check(effectiveTeacher(scheduled, scheduled.assignments.find(a=>a.id==='a1'), '2026-11-17') === 't2' &&
  effectiveTeacher(scheduled, scheduled.assignments.find(a=>a.id==='a1'), '2026-11-24') === 't1', 'Approved substitute applies only to the requested date');
const substituteMark={id:'sub-mark',studentId:'2024001',assignmentId:'a1',date:'2026-11-17',status:'Hadir'};
check((await mutate({collection:'attendance',item:substituteMark},activatedTeacher.cookie)).ok,'Substitute can record approved session attendance');
check((await mutate({collection:'attendance',item:{...substituteMark,date:'2026-11-24'}},activatedTeacher.cookie)).status===403,'Substitute cannot record a different occurrence');
check((await mutate({action:'delete',collection:'attendance',ids:['2024001:a1:2026-11-17']},activatedTeacher.cookie)).ok,'Substitute can archive approved attendance only');
check((await mutate({action:'save_conduct',item:{studentId:'2024001',grade:'C',term:conductTerm}},activatedTeacher.cookie)).status===403,'Substitute cannot change conduct for the class they temporarily teach');
check((await mutate({action:'account_save',item:{role:'Admin',name:'Duplicate email',loginEmail:teacherEmail}})).status===400,'Registered email cannot be duplicated');
check(!(sql.prepare('SELECT payload FROM pondok_state WHERE id=1').get().payload.includes(registered.temporary.password)),'Temporary teacher password is not persisted in plaintext');
const historicalDate='2020-11-24';
const historicalTeacherMark={...ownTeacherMark,id:'historical',date:historicalDate};
const historicalStudentMark={...ownStudentMark,id:'historical',date:historicalDate};
check((await mutate({collection:'teacherAttendance',item:historicalTeacherMark})).ok&&
 (await mutate({collection:'attendance',item:historicalStudentMark})).ok,'Admin can add attendance after its scheduled day');
for(const [collection,person] of [['teacherAttendance','t1'],['attendance','2024001']]){
 const id=person+':a1:'+historicalDate;
 const correction={action:'attendance_correction',collection,item:{id,status:'Sakit',note:'Koreksi administrasi',date:'2020-11-25',assignmentId:'other'}};
 check((await mutate(correction,activatedTeacher.cookie)).status===403,'Only admin may correct historical attendance in '+collection);
 check((await mutate(correction)).ok,'Admin can correct historical attendance in '+collection);
 const rows=(await owner()).data[collection].filter(row=>row.id===id);
 check(rows.length===1&&rows[0].date===historicalDate&&rows[0].assignmentId==='a1'&&rows[0].status==='Sakit','Correction keeps a single original session and identity in '+collection);
}
const assignmentState=(await owner()).data;
const sampleAssignment=assignmentState.assignments.find(row=>row.id==='a1');
const anotherKitab=assignmentState.subjects.find(row=>row.id!==sampleAssignment.subjectId);
const extraAssignment={...sampleAssignment,id:'qa-second-kitab',subjectId:anotherKitab.id,time:'18:00',end:'19:00'};
check((await mutate({collection:'assignments',item:extraAssignment})).ok&&
 (await owner()).data.assignments.some(row=>row.id===sampleAssignment.id&&row.teacherId===sampleAssignment.teacherId),
 'Adding a second kitab for a teacher preserves the original assignment');
check((await mutate({collection:'assignments',item:{...extraAssignment,id:'qa-duplicate-kitab'}})).status===409,
 'Exact duplicate teaching session is rejected');
check((await mutate({collection:'assignments',item:{...extraAssignment,end:'19:30'}})).ok,
 'Admin can edit an existing teaching session');
const nickTeacher={id:'qa-nickname-teacher',name:'Pengajar NICK Uji',nip:'NIP-NICK-UJI'};
check((await mutate({collection:'teachers',item:nickTeacher})).ok,'Create a master record for nickname login');
const makeNick=await mutate({action:'account_save',item:{role:'Pengajar',teacherId:nickTeacher.id,teacherNickname:'nick.uji'}});
check(makeNick.ok&&makeNick.temporary.username==='nick.uji','Admin can create a linked teacher login from NICK');
const nicknameLogin=(secret,newPassword)=>request('/api/auth',{body:{portal:'pengajar',username:'nick.uji',password:secret,newPassword}});
check((await nicknameLogin(makeNick.temporary.password)).passwordChangeRequired,'Teacher NICK requires changing the temporary password');
const nickLogin=await nicknameLogin(makeNick.temporary.password,'Teacher-Nickname-Test-100');
check(nickLogin.role==='Pengajar'&&nickLogin.cookie,'Teacher portal accepts NICK and routes to teacher role');
const nickAccount=(await owner()).data.accounts.find(row=>row.teacherId===nickTeacher.id);
check(nickAccount.username==='nick.uji'&&!JSON.stringify(nickAccount).includes(makeNick.temporary.password),'Account directory displays NICK without password');
const resetNick=await mutate({action:'account_reset',id:nickAccount.id});
check(resetNick.ok&&resetNick.temporary.username==='nick.uji'&&
 (await nicknameLogin('Teacher-Nickname-Test-100')).status===401&&
 (await request('/api/data',{cookie:nickLogin.cookie})).status===401,'Admin reset revokes old password and active teacher sessions');
check((await nicknameLogin(resetNick.temporary.password)).passwordChangeRequired,'Teacher reset supplies a new temporary password');

console.log(checks+' total checks');

const publicAuth=body=>request('/api/auth',{body});
const administratorAuth=body=>request('/api/auth',{uid:'owner',body});
check((await publicAuth({action:'register'})).status===503,'Email workflow reports missing provider');
const sent=[];
Object.assign(globalThis.__rolesEnv,{
 RESEND_API_KEY:'test-key-not-real',SIMPON_MAIL_FROM:'test@example.test',SIMPON_PUBLIC_ORIGIN:origin,
});
const realFetch=globalThis.fetch;
const mockMail=async(url,options)=>{
 if(String(url)==='https://api.resend.com/emails'){
  sent.push(JSON.parse(options.body));
  return Response.json({id:'mail-test'});
 }
 return realFetch(url,options);
};
globalThis.fetch=mockMail;
const newestToken=()=>sent.at(-1).text.match(/Kode: ([a-f0-9]{64})/)[1];
check((await publicAuth({action:'invite_registration',email:'intruder@example.test',role:'Admin'})).status===403,'Public cannot issue Admin invitations');
check((await write('teachers',{id:'teacher-lifecycle',name:'Lifecycle QA',phone:''})).ok,'Create teacher record for registration');
let lastRegistered;
for(const [index,role,slug] of [
 [1,'Pengajar','pengajar'],[2,'Orang Tua','orang-tua'],[3,'PIC Keamanan','keamanan'],[4,'Admin','admin'],
]){
 const email='register-'+index+'@example.test',username='lifecycle-'+index,password='Registration-Only-QA-32';
 const invite=await administratorAuth({action:'invite_registration',email,role,teacherId:'teacher-lifecycle',studentId:'2024001'});
 check(invite.ok&&invite.code.length===64,'Admin grants '+role+' invitation');
 const body={action:'register',name:'Registration QA '+index,email,role,username,password,code:invite.code};
 check((await publicAuth({...body,role:'Santri'})).status===400,'Registration rejects altered role for '+role);
 check((await publicAuth(body)).ok,'Register '+role+' and send verification');
 const verify=newestToken();
 check(sent.at(-1).to[0]===email&&sent.at(-1).text.includes('/?akun=verifikasi#kode='),'Verification goes to invited email for '+role);
 check((await publicAuth(body)).status===400,'Registration invitation consumed once for '+role);
 const directory=await owner();
 const pending=directory.data.accounts.find(a=>a.username===username);
 check(pending.status==='Pending'&&!JSON.stringify(directory).includes(verify)&&!directory.data.authLifecycle,'Pending status and secret excluded for '+role);
 check((await mutate({action:'account_status',id:pending.id,active:true})).status===400,'Unverified account cannot be approved for '+role);
 check(!(await login(username,password)).cookie,'Unverified login cannot create a session for '+role);
 check((await publicAuth({action:'verify_email',token:verify})).ok,'Email verification succeeds for '+role);
 check((await publicAuth({action:'verify_email',token:verify})).status===400,'Email verification is one-time for '+role);
 check(!(await login(email,password)).cookie,'Verified account still needs approval for '+role);
 check((await mutate({action:'account_status',id:pending.id,active:true})).ok,'Admin activates '+role);
 const logged=await login(email,password);
 check(logged.role===role&&logged.redirect==='/dashboard/'+slug&&logged.cookie,'Login by verified email and role redirect for '+role);
 check((await login(username,password)).cookie,'Login also works by username for '+role);
 const denied=await guardDashboard(makeRequest('/dashboard/'+(slug==='admin'?'orang-tua':'admin'),{cookie:logged.cookie}),DB);
 check(denied.status===303,'Direct wrong role dashboard rejected for '+role);
 lastRegistered={email,username,password,cookie:logged.cookie,id:pending.id};
}
check((await administratorAuth({action:'invite_registration',email:lastRegistered.email,role:'Admin'})).status===409,'Existing email cannot be invited again');
const dupInvite=await administratorAuth({action:'invite_registration',email:'other-lifecycle@example.test',role:'PIC Keamanan'});
check((await publicAuth({action:'register',email:'other-lifecycle@example.test',role:'PIC Keamanan',username:lastRegistered.username,name:'Duplicate',password:lastRegistered.password,code:dupInvite.code})).status===409,'Duplicate username rejected');
check((await administratorAuth({action:'revoke_registration',id:(await owner()).data.accountInvitations.find(a=>a.email==='other-lifecycle@example.test').id})).ok,'Admin can revoke unused invitations');

const resetCount=sent.length;
check((await publicAuth({action:'forgot_password',email:lastRegistered.email})).status===410&&sent.length===resetCount,'Password recovery no longer sends an email');
check((await publicAuth({action:'reset_password',token:newestToken(),password:'Blocked-Password-01'})).status===410,'Public reset endpoint is disabled');
const managedReset=await mutate({action:'account_reset',id:lastRegistered.id});
check(managedReset.temporary?.password&&(await request('/api/data',{cookie:lastRegistered.cookie})).status===401,'Admin reset returns a temporary password and revokes prior sessions');
const newSecret='Reset-New-QA-Password-72';
const resetLogin=await request('/api/auth',{body:{username:lastRegistered.email,password:managedReset.temporary.password,newPassword:newSecret}});
check(resetLogin.role==='Admin','Account requires a new personal password after admin reset');
check((await mutate({action:'account_status',id:lastRegistered.id,active:false})).ok&&!(await login(lastRegistered.email,newSecret)).cookie,'Suspended account cannot sign in');
check((await mutate({action:'account_delete',id:lastRegistered.id})).ok,'Delete archives registered user');

const expiredInvite=await administratorAuth({action:'invite_registration',email:'expired@example.test',role:'PIC Keamanan'});
check((await publicAuth({action:'register',email:'expired@example.test',role:'PIC Keamanan',username:'expired-qa',name:'Expiry QA',password:newSecret,code:expiredInvite.code})).ok,'Create pending account for expiry and resend');
const expiredToken=newestToken();
const snapshot=JSON.parse(sql.prepare('SELECT payload FROM pondok_state WHERE id=1').get().payload);
const expiry=snapshot.authLifecycle.challenges.find(c=>c.email==='expired@example.test');
expiry.expires=Date.now()-1;
snapshot.authLifecycle.limits={};
sql.prepare('UPDATE pondok_state SET payload=?,revision=revision+1 WHERE id=1').run(JSON.stringify(snapshot));
check((await publicAuth({action:'verify_email',token:expiredToken})).status===410,'Expired email verification rejected');
check((await publicAuth({action:'resend_verification',email:'expired@example.test'})).ok&&newestToken()!==expiredToken,'Resend issues a new independent token');
check((await publicAuth({action:'verify_email',token:expiredToken})).status===400,'Resend invalidates prior token');
check((await publicAuth({action:'verify_email',token:newestToken()})).ok,'Replacement verification token succeeds');

const pendingSnapshot=JSON.parse(sql.prepare('SELECT payload FROM pondok_state WHERE id=1').get().payload);
pendingSnapshot.authLifecycle.limits={};
sql.prepare('UPDATE pondok_state SET payload=?,revision=revision+1 WHERE id=1').run(JSON.stringify(pendingSnapshot));
check((await publicAuth({action:'register',name:'Public admin attempt',email:'public-admin@example.test',username:'open-admin',password:newSecret,role:'Admin'})).status===403,'Admin registration still requires an invitation');
check((await write('teachers',{id:'teacher-open-signup',name:'Open signup QA',phone:''})).ok,'Create teacher for open signup');
for(const [index,role] of ['Pengajar','Orang Tua','PIC Keamanan'].entries()){
 const email='open-'+index+'@example.test';
 const username='open-test-'+index;
 check((await publicAuth({action:'register',name:'Open QA '+index,email,username,password:newSecret,role,teacherId:'t1',studentIds:['2024001']})).ok,'Public registration without code for '+role);
 const pending=(await owner()).data.accounts.find(a=>a.username===username);
 check(pending.status==='Pending'&&!pending.teacherId&&!pending.studentIds.length,'Public form cannot choose data scope for '+role);
 check((await publicAuth({action:'verify_email',token:newestToken()})).ok,'Verify open signup '+role);
 check(!(await login(email,newSecret)).cookie,'Verified signups remain pending for '+role);
 if(role!=='PIC Keamanan'){
  check((await mutate({action:'account_status',id:pending.id,active:true})).status===400,'Unlinked signup cannot be approved for '+role);
  check((await mutate({action:'account_save',id:pending.id,item:{...pending,teacherId:'teacher-open-signup',studentIds:['2024001']}})).ok,'Admin links existing data for '+role);
 }
 check((await mutate({action:'account_status',id:pending.id,active:true})).ok,'Admin approves open signup for '+role);
 check((await login(email,newSecret)).role===role,'Approved user accesses only their role for '+role);
}
globalThis.fetch=realFetch;
console.log(checks+' total checks');

globalThis.__rolesEnv.BUCKET.head=async key=>objects.has(key)?{}:null;
const backgroundId='aaccff00-1234-4321-abcd-123456789abc';
objects.set('photos/'+backgroundId,'test image');
const backgroundPath='/api/photo?id='+backgroundId;
check((await mutate({action:'background',item:{background:backgroundPath}},sessions.gamma)).status===403,'Parent cannot change system background');
check((await mutate({action:'background',item:{background:'https://outside.test/image.jpg'}})).status===400,'External background URL rejected');
check((await mutate({action:'background',item:{background:'/api/photo?id=aaccff00-1234-4321-abcd-123456789aaa'}})).status===400,'Missing background image rejected');
check((await mutate({action:'background',item:{background:backgroundPath}})).ok,'Admin saves existing uploaded background');
check((await owner()).data.settings.background===backgroundPath,'System background persists');
check((await request('/api/data',{cookie:sessions.gamma})).data.settings.background===backgroundPath,'Linked parent receives system background');
check((await mutate({action:'background',item:{background:''}})).ok,'Admin restores built-in background');

const loginById = (portal, username, secret=password, newPassword) =>
  request('/api/auth',{body:{portal,username,password:secret,newPassword}});
const roster = (await owner()).data;
const secondTeacher = roster.teachers.find(row => row.id === 't2');
check((await write('teachers',{...secondTeacher,nip:'NIP-002'})).ok,'Admin sets NIP on teacher master record');
const firstTeacher = roster.teachers.find(row => row.id === 't1');
check((await write('teachers',{...firstTeacher,nip:'nip-002'})).status===409,'Duplicate teacher identity rejected');
check((await loginById('pengajar','nip-002','Teacher-QA-Personal-Password-73')).role==='Pengajar','Existing teacher signs in with NIP');
const securityLogin = await mutate({action:'account_save', item:{name:'Security ID QA',role:'PIC Keamanan',nik:'NIK-001',username:''}});
check(securityLogin.temporary.username==='NIK-001','Admin provisions a temporary password for NIK');
check((await loginById('keamanan','NIK-001',securityLogin.temporary.password)).passwordChangeRequired,'Identity login requires temporary password change');
const securityById=await loginById('keamanan','NIK-001',securityLogin.temporary.password,'Security-Personal-Password-94');
check(securityById.role==='PIC Keamanan'&&securityById.cookie,'Security signs in with NIK');
check((await loginById('pengajar','NIK-001','Security-Personal-Password-94')).status===401,'Role selection binds identity lookup');
const studentAccount = (await owner()).data.accounts.find(row=>row.role==='Santri'&&row.username==='epsilon');
check((await loginById('santri',studentAccount.studentIds[0])).role==='Santri','Existing student signs in with NIS');
check((await loginById('admin','alpha')).role==='Admin','Dedicated Admin entry accepts only administrators');
check((await loginById('admin','epsilon')).status===401,'Dedicated Admin entry rejects valid student credentials');

const historicalRole = await create('legacy-room','Ketua Kamar');
check(historicalRole.status===400,'Retired operational role cannot be created');

const substitute = await request('/api/data',{cookie:activatedTeacher.cookie});
check(substitute.data.allTeacherSchedules.length>(substitute.data.assignments.filter(row=>row.teacherId==='t2').length)&&
  substitute.data.allTeacherSchedules.every(row=>!row.studentId&&!row.nip),'Whole teacher schedule contains only public-to-staff timetable fields');
check((await mutate({action:'teacher_request_ack',id:teacherRequest.id},securityById.cookie)).status===403,'Security cannot acknowledge teacher substitution');
check((await mutate({action:'teacher_request_ack',id:teacherRequest.id},activatedTeacher.cookie)).ok&&
  (await owner()).data.teacherRequests.find(row=>row.id===teacherRequest.id).acknowledgedAt,'Assigned substitute acknowledges approved session');

const remission = {id:'qa-remission',studentId:violation.studentId,kind:'Remisi',points:1,date:'2026-11-24',detail:'Perilaku membaik'};
check((await mutate({collection:'violations',item:{...remission,points:1000}},securityById.cookie)).status===400,'Remission cannot exceed available points');
check((await mutate({collection:'violations',item:remission},sessions.gamma)).status===403,'Parent cannot write remission');
check((await mutate({collection:'violations',item:remission},securityById.cookie)).ok,'Security records remission');
check((await mutate({collection:'violations',item:{...violation,points:0}},securityById.cookie)).status===400,'Edit cannot invalidate existing remission');
check((await mutate({action:'delete',collection:'violations',ids:[violation.id]})).status===400,'Admin cannot delete points already used for remission');
const familyReport=(await request('/api/data',{cookie:sessions.gamma})).data;
check(familyReport.violations.every(row=>!row.actor&&!row.actorId&&!row.actorRole&&!row.updatedBy),'Family response excludes officer details');
check(familyReport.violations.some(row=>row.kind==='Remisi'&&row.points===1)&&familyReport.violations.every(row=>familyReport.students.some(student=>student.id===row.studentId)), 'Parent sees linked remission records only');
check((await request('/api/backup',{cookie:sessions.gamma})).status===403,'Parent cannot export operational backup');
const exported = await request('/api/backup',{uid:'owner'});
check(exported.format==='si-pesat-operasional'&&exported.data.violations.some(row=>row.id===remission.id)&&
  !exported.data.integrations&&!exported.data.credentials&&!exported.data.sessions,'Admin backup includes remission and excludes account credentials');
const { makeLatinReport } = await load('lib/report-latin.ts');
const latin = await makeLatinReport(familyReport,familyReport.students[0]);
check(latin.filename.includes('E-Raport-Latin')&&(await PDFDocument.load(latin.bytes)).getPageCount()>0,'Family data builds printable Latin PDF');
const {readFile}=await import('node:fs/promises');
const {pondokLayout}=await load('lib/report-data.ts');
const { resolveReportSignature, formatArabicPrintDate }=await load('lib/report-signatures.ts');
const signatureForm={
 Putra:{dzuriyahLeft:'Nama Putra Kiri',dzuriyahRight:'Nama Putra Kanan',chair:'Ketua Putra',place:'Watuc jol Putra',issueDate:'2026-12-20'},
 Putri:{dzuriyahLeft:'Nama Putri Kiri',dzuriyahRight:'Nama Putri Kanan',chair:'Ketua Putri',place:'Watuc jol Putri',issueDate:'2026-12-21'},
};
const masterSnapshot=(await owner()).data;
signatureForm.Putra.issueYear='٢٠٢٧';
const signatureAction={action:'report_signatures',item:signatureForm};
check((await mutate(signatureAction,activatedTeacher.cookie)).status===403,'Only admin may configure signatures');
check((await mutate({...signatureAction,item:{...signatureForm,Putra:{...signatureForm.Putra,issueDate:'2026-02-30'}}})).status===400,
 'Invalid report signature date is rejected');
check((await mutate({...signatureAction,item:{...signatureForm,Putra:{...signatureForm.Putra,issueYear:'salah'}}})).status===400,'Invalid print year is rejected');
check((await mutate(signatureAction)).ok,'Persist split signature settings');
check((await mutate(settingsPayload)).ok,'Report period can be saved after signature configuration');
const signatureSnapshot=(await owner()).data;
const signaturePeriod=signatureSnapshot.settings.reportPeriods[termKey(signatureSnapshot.settings)];
const putraSign=resolveReportSignature(signatureSnapshot.settings,{gender:'Laki-laki',guardian:'Wali Putra',fatherName:'Ayah'},signaturePeriod);
const putriSign=resolveReportSignature(signatureSnapshot.settings,{gender:'Perempuan',fatherName:'Ayah Putri'},signaturePeriod);
check(putraSign.chair==='Ketua Putra'&&putraSign.dzuriyahRight===signatureForm.Putra.dzuriyahRight&&
 putraSign.issueDate==='2026-12-20'&&putraSign.guardian==='Wali Putra','Resolve signers, date and guardian for Putra');
check(putriSign.chair==='Ketua Putri'&&putriSign.dzuriyahLeft===signatureForm.Putri.dzuriyahLeft&&
 putriSign.issueDate==='2026-12-21'&&putriSign.guardian==='Ayah Putri','Resolve different signers, date and guardian for Putri');
check(putraSign.issueYear==='٢٠٢٧'&&putriSign.issueYear===''&&
 formatArabicPrintDate('2026-12-12','', 'واتوچونغول')==='واتوچونغول، ١٢ ديسمبر ٢٠٢٦'&&
 formatArabicPrintDate('2026-12-12','2027','واتوچونغول')==='واتوچونغول، ١٢ ديسمبر ٢٠٢٧',
 'Arabic print date includes a customizable location and Arabic-Indic year');
check(!resolveReportSignature(signatureSnapshot.settings,{guardian:'Wali'},signaturePeriod).chair,'Unknown gender never receives another category signature');
check(JSON.stringify(signatureSnapshot.students)===JSON.stringify(masterSnapshot.students)&&
 JSON.stringify(signatureSnapshot.grades)===JSON.stringify(masterSnapshot.grades),'Signature configuration does not alter students or grades');
const {validateLayout}=await load('lib/report-layout.ts');
const pondokPdf=await PDFDocument.load(await readFile('public/template-rapor-pondok.pdf'));
const pondokSize=pondokPdf.getPage(0).getSize();
check(validateLayout(pondokLayout,pondokSize.width,pondokSize.height).rows>0,'Bundled Arabic template layout matches PDF');
console.log(checks+' total checks');

const location = {id:'qa-location',studentId:violation.studentId,status:'Pulang',date:'2026-11-24',
  returnDate:'2026-11-25',detail:'Izin keluarga'};
check((await mutate({collection:'positions',item:{...location,_new:true,recorderName:'Palsu',recordedBy:'forged',recorderRole:'Admin'}},securityById.cookie)).ok,'Security adds location or leave record');
const locationOfficer=(await owner()).data.positions.find(row=>row.id===location.id);
check(locationOfficer.recorderName&&locationOfficer.recorderName!=='Palsu'&&locationOfficer.recordedBy!=='forged'&&locationOfficer.recorderRole==='PIC Keamanan',
 'Location recorder is taken from the authenticated security account');
check((await mutate({collection:'positions',item:{...location,_new:true}},securityById.cookie)).status===409&&
 (await owner()).data.positions.filter(row=>row.id===location.id).length===1,'Position retry does not create duplicates');
check((await mutate({collection:'positions',item:{...location,studentId:'2024002'}})).status===400,'Admin cannot move location history to another student');
check((await mutate({collection:'positions',item:{...location,recorderName:'Nama baru',detail:'Koreksi admin'}})).ok,
 'Admin corrects existing security record');
const correctedLocation=(await owner()).data.positions.find(row=>row.id===location.id);
check(correctedLocation.updatedBy==='owner'&&correctedLocation.recordedBy===locationOfficer.recordedBy&&
 correctedLocation.recorderName===locationOfficer.recorderName,'Location correction preserves original recorder');
const {filterLocationRecords,emptyLocationFilters,positionRecorder}=await load('lib/location-history.ts');
const sampleLocations=[location,{...location,id:'demolocation',status:'Di pondok',date:'2026-11-25'},
 {...location,id:'olderlocation',status:'Pulang',date:'2026-11-05'}];
check(filterLocationRecords(sampleLocations,{...emptyLocationFilters,kind:'Pulang',period:'week'},'2026-11-25').map(row=>row.id).join()===location.id,
 'Combines type and rolling Jakarta date period');
check(filterLocationRecords(sampleLocations,{...emptyLocationFilters,status:'Di pondok',period:'custom',start:'2026-11-25',end:'2026-11-25'},'2026-11-25').length===1,
 'Custom date range includes both endpoints and filters recorded status');
check(positionRecorder({approver:'Nama lama'})===''&&positionRecorder({recordedBy:'stored',approver:'Petugas lama'})==='Petugas lama',
 'Legacy approver is shown as recorder only with an existing recordedBy reference');

check((await mutate({collection:'positions',item:{...location,detail:'Izin keluarga diperbarui'}},securityById.cookie)).ok,'Security edits location or leave record');
check((await mutate({action:'delete',collection:'positions',ids:[location.id]},sessions.gamma)).status===403,'Parent cannot archive location');
check((await mutate({action:'delete',collection:'students',ids:[location.studentId]},securityById.cookie)).status===403,'Security cannot archive unrelated modules');
check((await mutate({action:'delete',collection:'positions',ids:[location.id]},securityById.cookie)).ok,'Security archives location or leave');
const locationArchive=(await owner()).data.trash.find(row=>row.records.positions?.some(item=>item.id===location.id));
check(locationArchive?.records.positions[0].detail==='Izin keluarga diperbarui'&&
  !(await request('/api/data',{cookie:securityById.cookie})).data.positions.some(row=>row.id===location.id),'Archive preserves edited record and removes it from active list');
check((await mutate({action:'restore',ids:[locationArchive.id]},securityById.cookie)).status===403,'Security cannot restore archives');
check((await mutate({action:'restore',ids:[locationArchive.id]})).ok,'Admin can restore location archive');
check((await mutate({action:'delete',collection:'violations',ids:[violation.id]},securityById.cookie)).status===400,'Security cannot archive points needed for remissions');
check((await mutate({action:'delete',collection:'violations',ids:[remission.id]},securityById.cookie)).ok,'Security can archive a remission record');
check((await mutate({action:'delete',collection:'violations',ids:[violation.id]},securityById.cookie)).ok,'Security can archive eligible violation record');
console.log(checks+' total checks');

const guest={uid:'platform-guest',email:'guest@example.test'};
const firstVisit=await request('/api/data',guest);
check(firstVisit.role==='Belum terhubung'&&!firstVisit.data.students.length&&!firstVisit.data.unlinkedAccounts,'Unlinked platform identity has no operational data');
await request('/api/data',guest);
let inbox=(await owner()).data.unlinkedAccounts.filter(row=>row.id===guest.uid);
check(inbox.length===1&&inbox[0].email===guest.email,'Platform guest is visible once to admin');
check(!(await request('/api/data',{cookie:securityById.cookie})).data.unlinkedAccounts,'Queue stays private to admin');
const linkAccount={action:'link_platform_account',item:{platformRequestId:guest.uid,name:'Petugas Uji',role:'PIC Keamanan',nik:'LINK-01'}};
check((await mutate(linkAccount,securityById.cookie)).status===403,'Non-admin cannot link platform identity');
check((await mutate({...linkAccount,item:{...linkAccount.item,role:'Admin'}})).status===400,'Linking cannot provision admin access');
check((await mutate(linkAccount)).ok,'Admin explicitly links listed platform identity');
check((await request('/api/data',guest)).role==='PIC Keamanan','Linked identity can open assigned dashboard');
const linked=(await owner()).data;
check(!linked.unlinkedAccounts.some(row=>row.id===guest.uid)&&linked.accounts.some(row=>row.userId===guest.uid&&row.platformEmail===guest.email),'Linked account leaves queue and appears in directory');
check((await mutate(linkAccount)).status===400,'A linked request cannot be consumed again');
console.log(checks+' total checks');

const restoreTeacher={action:'account_restore',id:account.id};
const oldEntry=(await owner()).data.archivedAccounts.find(row=>row.id===account.id);
check(oldEntry?.role==='Pengajar'&&oldEntry.deletedAt&&!oldEntry.hash,'Admin archive lists former teacher without credential material');
check(!(await request('/api/data',{cookie:securityById.cookie})).data.archivedAccounts,'Other roles cannot read archive');
check((await mutate(restoreTeacher,securityById.cookie)).status===403,'Other roles cannot restore accounts');
check((await mutate(restoreTeacher)).ok,'Admin restores archived teacher');
const recovered=(await owner()).data.accounts.find(row=>row.id===account.id);
check(recovered.status==='Suspended'&&!recovered.active&&(await login('beta-renamed',reset)).status===401,'Restored teacher stays suspended');
check(!(await owner()).data.archivedAccounts.some(row=>row.id===account.id)&&(await mutate(restoreTeacher)).status===400,'Restored record leaves archive and cannot be restored twice');
check((await mutate({action:'account_status',active:true,id:account.id})).ok&&(await login('beta-renamed',reset)).role==='Pengajar','Admin can activate restored teacher with valid relations');
const originalTeacherSession=(await login('beta-renamed',reset)).cookie;
const originalRequests=(await request('/api/data',{cookie:originalTeacherSession})).data.teacherRequests;
check(originalRequests.some(row=>row.id===teacherRequest.id&&row.status==='Disetujui'&&!row.substituteRespondedBy)&&
 originalRequests.some(row=>row.id===declinedId&&row.status==='Ditolak Pengganti'),'Requester sees final decisions without private actor IDs');
check((await mutate({...nomination,item:{...nomination.item,date:'2026-12-15'}},originalTeacherSession)).ok,'Teacher can nominate a substitute for their own session');
const incomingFromTeacher=(await request('/api/data',{cookie:activatedTeacher.cookie})).data.teacherRequests.find(row=>
 row.date==='2026-12-15'&&row.teacherId==='t1'&&row.substituteId==='t2');
check(incomingFromTeacher?.status==='Menunggu Konfirmasi Pengganti'&&incomingFromTeacher.className&&incomingFromTeacher.subjectName,
 'Teacher B receives the details of Teacher A nomination');
check((await mutate({action:'teacher_request_response',id:incomingFromTeacher.id,decision:'Terima'},activatedTeacher.cookie)).ok&&
 (await request('/api/data',{cookie:originalTeacherSession})).data.teacherRequests.find(row=>row.id===incomingFromTeacher.id)?.status==='Menunggu Persetujuan',
 'Teacher A sees Teacher B acceptance automatically on the next refresh');
const changeNominee={action:'teacher_request_change_substitute',id:incomingFromTeacher.id,item:{substituteId:'t3'}};
check((await mutate(changeNominee,activatedTeacher.cookie)).status===400,'Current nominee cannot change the nominated teacher');
check((await mutate(changeNominee,originalTeacherSession)).ok,'Requester can switch to a teacher without an account after acceptance');
const renewed=(await owner()).data.teacherRequests.find(row=>row.id===incomingFromTeacher.id);
check(renewed.status==='Menunggu Konfirmasi Pengganti'&&renewed.substituteId==='t3'&&!renewed.substituteResponse,
 'Changing teacher resets confirmation without changing the schedule');
check(!(await request('/api/data',{cookie:activatedTeacher.cookie})).data.teacherRequests.some(row=>row.id===renewed.id),
 'Previously nominated teacher loses access to the reassigned request');
const linkedSecurity=linked.accounts.find(row=>row.userId===guest.uid);
check((await mutate({action:'account_delete',id:linkedSecurity.id})).ok,'Admin can archive a security account');
check((await mutate({action:'account_restore',id:linkedSecurity.id})).ok&&
  (await request('/api/data',guest)).status===401,'Restored security account cannot sign in until activated');
console.log(checks+' total checks');

globalThis.fetch=mockMail;
const inviteEmail=(email, role, fields={}, cookie) => request('/api/auth',{
  ...(cookie?{cookie}:{uid:'owner'}), body:{action:'invite_registration',email,role,preapproved:role!=='Admin',...fields}
});
const registerInvited=(email,role,code,extra={})=>request('/api/auth',{ip:'192.0.2.23',
  body:{action:'register',name:'Invited QA',email,role,code,password:newSecret,...extra}});
const mailCount=sent.length;
const familyEmail='invite-wali@example.test';
const familyGift=await inviteEmail(familyEmail,'Orang Tua',{studentId:'2024001'});
check(familyGift.ok&&familyGift.code.length===64,'Admin issues one-use invitation');
check((await registerInvited('other-wali@example.test','Orang Tua',familyGift.code)).status===400,'Invitation bound to email');
check((await registerInvited(familyEmail,'PIC Keamanan',familyGift.code)).status===400,'Invitation bound to role');
check((await registerInvited(familyEmail,'Orang Tua',undefined,{username:'no-invite-here'})).status===403,'Open registration cannot claim an invited email');
const registeredFamily=await registerInvited(familyEmail,'Orang Tua',familyGift.code,{instant:true});
check(registeredFamily.ok&&!registeredFamily.activated&&sent.length===mailCount+1&&sent.at(-1).to[0]===familyEmail,
  'Legacy invite request sends verification email without automatic activation');
check((await loginById('wali',familyEmail,newSecret)).status===401,'Invite cannot bypass email verification');
const invitedToken=newestToken();
check((await publicAuth({action:'verify_email',token:invitedToken})).ok,'Invited wali verifies ownership of email');
const familyLogin=await loginById('wali',familyEmail,newSecret);
const inviteFamily=(await request('/api/data',{cookie:familyLogin.cookie})).data;
check(familyLogin.role==='Orang Tua'&&inviteFamily.students.map(row=>row.id).join()==='2024001','Verified wali login stays scoped to invited student');
check((await registerInvited(familyEmail,'Orang Tua',familyGift.code)).status===400,'Invitation cannot be replayed');
const staffDelegate=(await owner()).data.accounts.find(row=>row.nik==='NIK-001');
check((await inviteEmail('no-delegation@example.test','PIC Keamanan',{},securityById.cookie)).status===403,'Staff cannot invite until authorized');
check((await mutate({action:'account_save',id:staffDelegate.id,item:{...staffDelegate,username:'',canInviteOwnRole:true}})).ok,'Admin delegates only own-role invitations');
check((await inviteEmail('blocked-role@example.test','Orang Tua',{studentId:'2024001'},securityById.cookie)).status===403,'Coordinator cannot invite another role');
check((await inviteEmail('blocked-admin@example.test','Admin',{},securityById.cookie)).status===403,'Coordinator cannot invite admins');
const securityEmail='invite-petugas@example.test';
const securityGift=await inviteEmail(securityEmail,'PIC Keamanan',{},securityById.cookie);
check(securityGift.ok,'Security coordinator issues security invitation');
check((await registerInvited(securityEmail,'PIC Keamanan',securityGift.code)).ok&&
  (await publicAuth({action:'verify_email',token:newestToken()})).ok&&
  (await loginById('keamanan',securityEmail,newSecret)).role==='PIC Keamanan','Verified security staff signs in with email and no NIK');
const expiresGift=await inviteEmail('invite-revoked@example.test','PIC Keamanan',{},securityById.cookie);
check((await mutate({action:'account_save',id:staffDelegate.id,item:{...staffDelegate,username:'',canInviteOwnRole:false}})).ok&&
  (await registerInvited('invite-revoked@example.test','PIC Keamanan',expiresGift.code)).status===400,'Revoked delegation invalidates outstanding invites');
check((await write('teachers',{id:'teacher-invite',name:'Invited Teacher'})).ok,'Prepare teacher record without NIP');
const teacherInviteEmail='invite-teacher@example.test';
const teacherGift=await inviteEmail(teacherInviteEmail,'Pengajar',{teacherId:'teacher-invite'});
check((await registerInvited(teacherInviteEmail,'Pengajar',teacherGift.code)).ok&&
  (await publicAuth({action:'verify_email',token:newestToken()})).ok&&
  (await loginById('pengajar',teacherInviteEmail,newSecret)).role==='Pengajar','Verified invited teacher signs in with email and no NIP');
console.log(checks+' total checks');

globalThis.fetch=mockMail;
const { guardianRosterUpdate }=await load('lib/guardian-roster.ts');
const batch=Array.from({length:1200},(_,index)=>({nis:String(index+2000),email:'wali-'+index+'@example.test'}));
check(guardianRosterUpdate({students:batch.map(row=>({id:row.nis}))},batch).guardians===1200,'Batch roster validates over 1,000 families');
const waliEmail='group-wali@example.test';
const rosterRows=[{nis:'2024001',email:waliEmail},{nis:'2024003',email:waliEmail},{nis:'2024002',email:'group-other@example.test'}];
const rosterPreview={action:'guardian_roster_preview',rows:rosterRows};
check((await mutate(rosterPreview,securityById.cookie)).status===403,'Only admin can inspect guardian roster import');
const checkedRoster=await mutate(rosterPreview);
check(checkedRoster.relations===3&&!(await owner()).data.guardianRosterCount,'Guardian roster preview validates without writing');
check((await mutate({action:'guardian_roster_save',rows:[...rosterRows,{nis:'missing',email:waliEmail}]})).status===400&&
  !(await owner()).data.guardianRosterCount,'Invalid guardian import writes nothing');
check((await mutate({...rosterPreview,action:'guardian_roster_save',fingerprint:'stale'})).status===409,'Import requires the reviewed roster');
check((await mutate({...rosterPreview,action:'guardian_roster_save',fingerprint:checkedRoster.fingerprint})).ok&&(await owner()).data.guardianRosterCount===2&&!(await owner()).data.guardianRoster,'Roster stores reviewed relations without disclosing raw contact map');
const groupAuth=body=>request('/api/auth',{ip:'192.0.2.22',body});
check((await groupAuth({action:'request_guardian_whatsapp'})).status===400,'Cancelled WhatsApp registration is unavailable');
const requestWali=(email,nis)=>groupAuth({action:'request_guardian_registration',email,nis});
const finishWali=(email,token)=>groupAuth({action:'finish_guardian_registration',name:'Group Wali QA',email,token,password:newSecret});
check((await requestWali(waliEmail,'2024001')).ok&&sent.at(-1).to[0]===waliEmail&&sent.at(-1).text.includes('?akun=daftar-wali#kode='),'Public group registration sends a private code to email');
const groupToken=newestToken();
check((await finishWali('group-other@example.test',groupToken)).status===400,'Code bound to the requesting email');
check((await finishWali(waliEmail,groupToken)).activated,'Verified roster match auto-activates guardian');
const groupLogin=await loginById('wali',waliEmail,newSecret);
const groupData=(await request('/api/data',{cookie:groupLogin.cookie})).data;
check(groupData.students.map(row=>row.id).sort().join()==='2024001,2024003'&&!groupData.guardianRoster,'Guardian sees linked siblings only');
check((await finishWali(waliEmail,groupToken)).status===400,'Guardian code is single use');
check((await requestWali('unmatched-group@example.test','2024002')).ok,'Unmatched contact can request an email code for manual review');
const unmatched=await finishWali('unmatched-group@example.test',newestToken());
const reviewAccount=(await owner()).data.accounts.find(row=>row.email==='unmatched-group@example.test');
check(unmatched.ok&&!unmatched.activated&&reviewAccount.registrationPending&&!reviewAccount.studentIds.length&&
  reviewAccount.requestedStudentId==='2024002'&&!((await loginById('wali',reviewAccount.email,newSecret)).cookie),'Unmatched request is visible to admin and grants no child data');
console.log(checks+' total checks');
globalThis.fetch=realFetch;

const purge=(id,confirmation='HAPUS',cookie)=>mutate({action:'account_purge',id,confirmation},cookie);
const oldWali=(await owner()).data.accounts.find(row=>row.email===waliEmail);
check((await purge(oldWali.id)).status===400,'Active account must be archived first');
check((await mutate({action:'account_delete',id:oldWali.id})).ok,'Archive guardian before permanent deletion');
check((await purge(oldWali.id,'salah')).status===400,'Permanent deletion requires exact confirmation');
check((await purge(oldWali.id,'HAPUS',securityById.cookie)).status===403,'Non-admin cannot permanently delete accounts');
check((await purge(oldWali.id)).ok,'Admin permanently deletes archived account');
const afterPurge=(await owner()).data;
const rawAfterPurge=JSON.parse(sql.prepare('SELECT payload FROM pondok_state WHERE id=1').get().payload);
check(!afterPurge.archivedAccounts.some(row=>row.id===oldWali.id)&&
  !rawAfterPurge.credentials.some(row=>row.uid===oldWali.userId)&&
  !rawAfterPurge.sessions.some(row=>row.uid===oldWali.userId),'Permanent deletion releases login credentials and sessions');
check((await loginById('wali',waliEmail,newSecret)).status===401&&
  (await request('/api/data',{cookie:groupLogin.cookie})).status===401,'Old credentials and sessions no longer work');
check((await mutate({action:'account_restore',id:oldWali.id})).status===400,'Permanently deleted account cannot be restored');
const historical=(await owner()).data.accounts.find(row=>row.username==='delta');
const movementsBefore=(await owner()).data.positionEvents.filter(row=>row.actorId===historical.userId).length;
check(movementsBefore>0&&(await mutate({action:'account_delete',id:historical.id})).ok&&(await purge(historical.id)).ok,'Historic security account can be permanently deleted');
const actorRecord=JSON.parse(sql.prepare('SELECT payload FROM pondok_state WHERE id=1').get().payload).accounts.find(row=>row.userId===historical.userId);
check(actorRecord.purgedAt&&!actorRecord.name&&!actorRecord.email&&sql.prepare('PRAGMA foreign_key_check').all().length===0&&
  (await owner()).data.positionEvents.filter(row=>row.actorId===historical.userId).length===movementsBefore,'Movement history survives via a minimal actor reference');
globalThis.fetch=mockMail;
check((await requestWali(waliEmail,'2024001')).ok&&sent.at(-1).to[0]===waliEmail,'Permanently deleted email can request a new signup code');
const freshSignup=await groupAuth({action:'finish_guardian_registration',name:'New Wali QA',email:waliEmail,token:newestToken(),password:'Fresh-Wali-Password-2026'});
check(freshSignup.activated&&(await loginById('wali',waliEmail,'Fresh-Wali-Password-2026')).role==='Orang Tua','Permanently deleted email can register again and sign in');
globalThis.fetch=realFetch;
console.log(checks+' total checks');

const beforeClassOperations=await owner();
const sampleStudent=beforeClassOperations.data.students.find(s=>s.id==='2024001');
check(sampleStudent?.classId==='k1','Class roster fixture has a known member');
const classMemberBody={action:'class_member',item:{studentId:sampleStudent.id,sourceId:'k1',destinationId:''}};
check((await mutate(classMemberBody,securityById.cookie)).status===403,'Only admins can manage class membership');
check((await mutate(classMemberBody)).ok,'Remove class membership without deleting student');
check((await owner()).data.students.find(row=>row.id===sampleStudent.id)?.classId==='','Class removal leaves the student record intact');
check((await mutate(classMemberBody)).status===400,'Reject a stale source class');
check((await mutate({action:'class_member',item:{studentId:sampleStudent.id,sourceId:'',destinationId:'k1'}})).ok,'Add existing student from outside the class');
check((await mutate({action:'class_rollover',item:{source:beforeClassOperations.data.settings,destinations:{}}})).status===400,'Rollover requires active Genap');
const beforeGenap=(await owner()).data;
check((await mutate({collection:'settings',item:{...beforeGenap.settings,semester:'Genap'}})).ok,'Switching semester archives the class roster');
const genap=(await owner()).data;
const archiveKey=JSON.stringify([beforeGenap.settings.year,beforeGenap.settings.semester]);
check(genap.classArchives[archiveKey].some(row=>row.members.some(member=>member.id===sampleStudent.id)),'Term archive stores the roster at close');
const {nextSchoolYear,classDirectory,promotable}=await load('lib/class-directory.ts');
const nextYear=nextSchoolYear(genap.settings.year);
const roomIds=new Set(genap.classes.map(row=>row.id));
const destinations=Object.fromEntries(genap.students.filter(row=>promotable(row)&&roomIds.has(row.classId)).map(row=>[row.classId,row.classId==='k1'?'class:k2':row.classId==='k2'?'graduate':'stay']));
const rollover={action:'class_rollover',item:{source:{year:genap.settings.year,semester:'Genap'},destinations}};
check((await mutate(rollover,securityById.cookie)).status===403,'Security cannot roll over a school year');
check((await mutate({...rollover,item:{...rollover.item,destinations:{...destinations,k1:'class:k1'}}})).status===400,'Reject promoting a class into itself');
check((await mutate(rollover)).ok,'Promote and graduate in a single write');
const afterClassOperations=(await owner()).data;
check(afterClassOperations.settings.year===nextYear&&afterClassOperations.settings.semester==='Ganjil','Rollover activates the next year');
check(afterClassOperations.students.find(row=>row.id===sampleStudent.id)?.classId==='k2','Promotion changes the original student class');
const graduates=genap.students.filter(row=>row.classId==='k2'&&promotable(row));
check(graduates.length>0&&graduates.every(row=>afterClassOperations.students.find(student=>student.id===row.id)?.status==='Alumni'),'Final class becomes alumni without deleting data');
check(afterClassOperations.students.length===genap.students.length&&JSON.stringify(afterClassOperations.grades)===JSON.stringify(genap.grades)&&
 JSON.stringify(afterClassOperations.attendance)===JSON.stringify(genap.attendance),'Student count, grades and attendance survive rollover');
const archived=classDirectory(afterClassOperations,genap.settings,'Putra');
check(!archived.current&&!archived.fromGrades&&archived.rows.some(row=>row.id==='k1'&&row.members.some(member=>member.id===sampleStudent.id)),'Old term still shows pre-promotion members under PA filter');
check((await mutate(rollover)).status===400,'Rollover cannot be submitted twice for the same source term');
const restrictedArchiveResponse=await request('/api/data',{cookie:securityById.cookie});
check(restrictedArchiveResponse.status===200&&!restrictedArchiveResponse.data.classArchives,'Security gets no institution-wide roster archives');
console.log(checks + ' total checks');

const beforeRoomTest=(await owner()).data;
const occupant=beforeRoomTest.students.find(row=>beforeRoomTest.rooms.some(room=>room.name===row.room));
const oldRoom=beforeRoomTest.rooms.find(room=>room.name===occupant.room);
const newRoom={id:'qa-new-room',name:'Kamar Pengujian',chief:''};
const roomRemove={action:'delete',collection:'rooms',ids:[newRoom.id]};
check((await write('rooms',newRoom)).ok,'Admin creates a room');
check((await write('rooms',{...newRoom,id:'qa-copy-room',name:' kamar   pengujian '})).status===409,'Reject duplicate room name');
const transfer={action:'room_transfer',item:{studentId:occupant.id,sourceId:oldRoom.id,roomId:newRoom.id}};
check((await mutate(transfer,securityById.cookie)).status===403,'Only admin can transfer rooms');
check((await mutate(transfer)).ok,'Admin transfers a student');
const movedStudent=(await owner()).data.students.find(row=>row.id===occupant.id);
check(movedStudent.room===newRoom.name&&movedStudent.classId===occupant.classId&&movedStudent.history.at(-1).room===oldRoom.name,'Transfer updates master data and retains room history');
check((await mutate(transfer)).status===400,'Stale room transfer rejected');
check((await mutate(roomRemove)).status===400,'Occupied room cannot be removed');
check((await mutate({...transfer,item:{...transfer.item,sourceId:newRoom.id,roomId:oldRoom.id}})).ok,'Admin moves student back');
check((await mutate(roomRemove)).ok&&!(await owner()).data.rooms.some(room=>room.id===newRoom.id),'Empty room can be archived');
console.log(checks+' total checks');

const customSource=(await owner()).data.settings;
const customTerm={year:'2028/2029',semester:'Semester Percobaan'};
const customSave={action:'academic_period_save',item:{...customTerm,start:'2028-07-01',end:'2028-11-30'}};
check((await mutate(customSave,securityById.cookie)).status===403,'Only Admin can configure academic periods');
check((await mutate({...customSave,item:{...customSave.item,end:'2028-01-01'}})).status===400,'Reject reversed academic period dates');
check((await mutate(customSave)).ok&&(await owner()).data.settings.semester===customSource.semester,'Custom period saves without activating');
const customState=(await owner()).data;
const customDestinations=Object.fromEntries(customState.students.filter(row=>promotable(row)&&row.classId&&roomIds.has(row.classId)).map(row=>[row.classId,'stay']));
const customPlans={action:'class_rollover',item:{source:customSource,target:customTerm,destinations:customDestinations}};
check((await mutate({...customPlans,item:{...customPlans.item,target:{...customTerm,semester:'Unknown'}}})).status===400,'Unknown rollover period rejected');
check((await mutate(customPlans)).ok,'Admin can roll over from Ganjil into a custom semester');
const afterCustom=(await owner()).data;
check(afterCustom.settings.semester===customTerm.semester&&JSON.stringify(afterCustom.grades)===JSON.stringify(customState.grades),'Custom activation retains original grades');
check((await mutate({...customSave,item:{...customSave.item,end:'2028-12-01'}})).ok,'Admin can edit period dates');
const additionalTerm={...customTerm,semester:'Semester Lanjutan'};
check((await mutate({...customSave,item:{...customSave.item,...additionalTerm}})).ok&&
 (await mutate({action:'academic_period_activate',item:additionalTerm})).ok,'Admin can activate a registered period without moving students');
const afterActivate=(await owner()).data;
check(JSON.stringify(afterActivate.students)===JSON.stringify(afterCustom.students)&&
 afterActivate.classArchives[JSON.stringify([customTerm.year,customTerm.semester])],'Activation retains membership and archives the old roster');
console.log(checks+' total checks');

const accessAtRetirement=await owner();
check((await request('/api/data?token=retired-attendance-link')).status===410,'Retired attendance link cannot read data');
check((await request('/api/data?token=retired-attendance-link',{body:{revision:accessAtRetirement.revision,action:'attendance_batch',items:[]}})).status===410,'Retired attendance link cannot write data');
check((await request('/api/data')).status===401,'Attendance data still requires login');
check((await mutate({action:'link',assignmentId:'a1'})).status===400,'Admin can no longer create a public attendance link');
check((await mutate({action:'revoke'})).status===400,'Obsolete revoke operation is removed');
console.log(checks+' total checks');

const officer={id:'qa-officer',name:'Petugas Pengujian',nik:'NIK-QA-15',nick:'piket-qa15',phone:'0800000000',responsibility:'Piket'};
check((await mutate({action:'security_save',item:officer},securityById.cookie)).status===403,'Only admin can edit security master data');
check((await mutate({action:'security_save',item:officer})).ok,'Admin creates security master record');
check((await mutate({action:'security_save',item:{...officer,id:'qa-duplicate',nik:'NIK-DUPLICATE'}})).status===409,'Duplicate security nickname blocked');
const provisionedOfficer=await mutate({action:'account_save',item:{name:officer.name,role:'PIC Keamanan',nik:officer.nik}});
check(provisionedOfficer.temporary?.username===officer.nick,'Security account provisions NICK instead of NIK');
const officerPassword='Personal-Piket-QA15';
const officerLogin=await loginById('keamanan',officer.nick,provisionedOfficer.temporary.password,officerPassword);
check(officerLogin.role==='PIC Keamanan'&&officerLogin.cookie,'Security portal accepts NICK');
check(!(await request('/api/data',{cookie:officerLogin.cookie})).data.securityStaff,'Security master identity is admin-only');
const officerAccount=(await owner()).data.accounts.find(account=>account.nik===officer.nik);
const renamedOfficer=await mutate({action:'account_save',id:officerAccount.id,item:{...officerAccount,securityNickname:'piket-qa-baru'}});
check(renamedOfficer.ok&&(await owner()).data.securityStaff.find(row=>row.id===officer.id).nick==='piket-qa-baru','Account edit updates security directory nickname');
check((await loginById('keamanan','piket-qa-baru',officerPassword)).role==='PIC Keamanan'&&
 (await loginById('keamanan',officer.nik,officerPassword)).role==='PIC Keamanan','New NICK and existing NIK sign in with original password');
console.log(checks+' total checks');

const {securitySummary,permissionTrend}=await load('lib/security-dashboard.ts');
const securityFilter={date:'2026-12-07',mode:'month'};
const securitySample={
 students:[{id:'s1',name:'Nadia',status:'Aktif'},{id:'s2',name:'Farah',status:'Aktif',position:'Di pondok'},{id:'s3',name:'Ari',status:'Boyong'}],
 positions:[{studentId:'s1',date:'2026-12-06',status:'Pulang',detail:'Acara keluarga'},
  {studentId:'s1',date:'2026-12-07',status:'Pulang'},{studentId:'s2',date:'2026-12-07',status:'Di pondok'}],
 positionEvents:[{id:'trip',studentId:'s1',kind:'Keluar',at:'2026-11-30T10:00:00Z',destination:'Rumah'}],
 violations:[{studentId:'s1',date:'2026-12-06',category:'Ringan'},{studentId:'s1',date:'2026-12-07',category:'Sedang'},
  {studentId:'s2',date:'2026-12-07',category:'Berat'},{studentId:'s1',date:'2026-12-07',category:'Berat',kind:'Remisi'}],
};
const securityView=securitySummary(securitySample,securityFilter);
check(securityView.boyong.length===1&&securityView.home.length===1&&securityView.outside[0].date==='2026-11-30',
 'Security cards count unique students and keep open trips from earlier periods');
check(securityView.total===3&&securityView.onLeave===1&&securityView.inside===1,'Security totals reflect the master roster and current known position');
check(Object.values(securityView.violations).join(',')==='1,1,1','Security categories count violations and exclude remissions');
const trendSecurity=permissionTrend(securityView.daily,securityFilter);
check(trendSecurity.days.length===7&&trendSecurity.days[0].izin===0&&trendSecurity.today===1&&trendSecurity.yesterday===1&&trendSecurity.peak.length===2,
 'Daily leave trend includes zero days, compares previous day and reports tied peaks');
const returnedSecurity=securitySummary({...securitySample,positionEvents:[...securitySample.positionEvents,
 {id:'back',tripId:'trip',studentId:'s1',kind:'Kembali',at:'2026-12-07T11:00:00Z'}]},securityFilter);
check(!returnedSecurity.outside.length&&returnedSecurity.onLeave===0&&returnedSecurity.inside===2,'Return clears current outside status and leave count');
console.log(checks+' total checks');

const exitToEdit=(await owner()).data.positionEvents.find(event=>event.id===returnBody.item.tripId);
const correctionTrip={action:'position_trip_edit',item:{id:exitToEdit.id,at:'2020-01-04T11:05',expectedAt:'2020-01-05T09:00',
 destination:'Perbaiki tujuan',reason:'Koreksi',returnedAt:'2020-01-05T00:11',note:'perbaiki jam'}};
check((await mutate(correctionTrip,sessions.gamma)).status===403,'Guardian cannot edit a movement pair');
check((await mutate({...correctionTrip,item:{...correctionTrip.item,returnedAt:'2020-01-04T10:00'}},securityById.cookie)).status===400,
 'Reject returning before departure while editing');
check((await mutate(correctionTrip,securityById.cookie)).ok,'Security can edit trip departure and return together');
const correctedTrip=positionTrips((await owner()).data.positionEvents).find(row=>row.id===exitToEdit.id);
check(correctedTrip.destination==='Perbaiki tujuan'&&correctedTrip.returned.note==='perbaiki jam'&&
 correctedTrip.actorId===exitToEdit.actorId,'Editing preserves original recording identity and valid pair');
check((await mutate({action:'position_trip_archive',item:{id:exitToEdit.id}},securityById.cookie)).ok,'Security can archive a complete trip');
const tripArchive=(await owner()).data.trash.find(row=>row.records.positionEvents?.some(event=>event.id===exitToEdit.id));
check(tripArchive?.records.positionEvents.length===2&&!(await owner()).data.positionEvents.some(event=>event.id===exitToEdit.id||event.tripId===exitToEdit.id),
 'Archive removes both movement events from active view together');
check((await mutate({action:'restore',ids:[tripArchive.id]})).ok&&positionTrips((await owner()).data.positionEvents).find(row=>row.id===exitToEdit.id)?.returned,
 'Admin can restore a valid archived pair');
const searchNickname=recordSearch({students:[{id:'NIS-1234',name:'Ahmad Fauzi',nickname:'Fawzi',registryNumber:'009-21'}]},{id:'visit',studentId:'NIS-1234'});
check(rankSearch([searchNickname],'Fawzi').length&&rankSearch([searchNickname],'00921').length&&rankSearch([searchNickname],'fau ah').length,
 'Position search ranks student nickname, normalized student number and partial name');
console.log(checks+' total checks');

const {familyReportTerms,familyReportSelection}=await load('lib/family-report-selection.ts');
const familyGradeFixture={
 settings:{year:'2028/2029',semester:'Ganjil',pondok:'SIM-PON'},
 classes:[{id:'current',name:'Kelas saat ini'}],
 grades:[
  {id:'s1:m1:2027/2028:Genap',studentId:'s1',subjectId:'m1',year:'2027/2028',semester:'Genap',final:81,reportClassName:'Kelas tahun lalu'},
  {id:'legacy',studentId:'s1',subjectId:'m1',year:'2027/2028',semester:'Genap',final:50},
  {studentId:'s1',subjectId:'m1',year:'2028/2029',semester:'Ganjil',final:92},
  {studentId:'s2',subjectId:'m1',year:'2026/2027',semester:'Ganjil',final:93},
 ],
};
const selectedFamilyChild={id:'s1',classId:'current',name:'Santri Uji'};
const previousFamilyTerm={year:'2027/2028',semester:'Genap'};
const familyTermList=familyReportTerms(familyGradeFixture.settings,familyGradeFixture.grades,selectedFamilyChild.id);
check(familyTermList.some(term=>term.year==='2027/2028')&&!familyTermList.some(term=>term.year==='2026/2027'),'Parent period catalog excludes grades for other students');
const familyOldReport=familyReportSelection(familyGradeFixture,selectedFamilyChild,previousFamilyTerm);
check(!familyOldReport.active&&familyOldReport.records.length===1&&familyOldReport.average===81&&familyOldReport.className==='Kelas tahun lalu',
 'Family historical report uses matching term, canonical grade, and recorded historical class');
check(familyReportSelection(familyGradeFixture,selectedFamilyChild,{...previousFamilyTerm,semester:'Ganjil'}).records.length===0,
 'Family report does not fall back to different semester grades');
const scopedFamily=(await request('/api/data',{cookie:sessions.gamma})).data;
check(scopedFamily.classes.every(room=>scopedFamily.students.some(student=>student.classId===room.id))&&
 scopedFamily.grades.every(grade=>scopedFamily.students.some(student=>student.id===grade.studentId)),'Parent timetable and report stay scoped to linked students');
console.log(checks+' total checks');

const waliNik='0000000000000001';
const nikWali=await mutate({action:'account_save',item:{role:'Orang Tua',name:'Wali NIK Uji',studentIds:['2024001'],
 guardianNik:waliNik,guardianBirth:'1980-03-21',username:''}});
check(nikWali.ok&&nikWali.temporary?.username===waliNik,'Admin provisions a linked guardian with NIK and no Gmail');
const birthLogin={portal:'wali',username:waliNik,password:'21/03/1980'};
const firstNikLogin=await request('/api/auth',{body:birthLogin});
check(firstNikLogin.passwordChangeRequired&&!firstNikLogin.cookie,'Birth date is limited to first login and cannot open a session');
const nikSecret='Wali-Private-NIK-Password-80';
const nikLogged=await request('/api/auth',{body:{...birthLogin,newPassword:nikSecret}});
check(nikLogged.role==='Orang Tua'&&nikLogged.cookie,'Guardian first login requires a personal password');
check((await request('/api/auth',{body:birthLogin})).status===401,'Birth date cannot be reused after the first login');
check((await request('/api/data',{cookie:nikLogged.cookie})).data.students.map(s=>s.id).join(',')==='2024001','NIK account sees only its linked child');
const nikAccount=(await owner()).data.accounts.find(row=>row.guardianNik===waliNik);
const nikChanged='0000000000000002';
check((await mutate({action:'account_save',id:nikAccount.id,item:{...nikAccount,guardianNik:nikChanged}})).ok&&
 (await request('/api/auth',{body:{...birthLogin,username:nikChanged,password:nikSecret}})).role==='Orang Tua','Updating the NIK changes login without replacing the account or password');
const staffInput={role:'Admin',name:'Staf Gmail Uji',staffGmail:'qa-teacher-simpon'+'@gmail.com',staffUsername:'staf-qa',username:''};
check((await mutate({action:'account_save',item:{...staffInput,staffGmail:'simpon.auth@invalid.test'}})).status===400,'Managed staff rejects non-Gmail address');
const managedStaff=await mutate({action:'account_save',item:staffInput});
check(managedStaff.temporary?.username==='staf-qa','Staff account provisions a separate username alongside Gmail');
check((await request('/api/auth',{body:{portal:'admin',username:'staf-qa',password:managedStaff.temporary.password,
 newPassword:'Staff-Private-Password-79'}})).role==='Admin','Staff login works without entering Gmail');
console.log(checks+' total checks');

const nikSample='0000000000000003';
const nikStudent=(await owner()).data.students.find(row=>row.id==='2024001');
const anotherNikStudent=(await owner()).data.students.find(row=>row.id!==nikStudent.id);
check((await mutate({collection:'students',item:{...nikStudent,nik:'123'}})).status===400,'Student NIK requires sixteen digits');
check((await mutate({collection:'students',item:{...nikStudent,nik:nikSample}})).ok,'Admin saves student NIK');
check((await owner()).data.students.find(row=>row.id===nikStudent.id).nik===nikSample,'Student NIK preserves leading zeros');
check((await mutate({collection:'students',item:{...anotherNikStudent,nik:nikSample}})).status===409,'Duplicate student NIK is rejected');
const nikFamilyData=(await request('/api/data',{cookie:sessions.gamma})).data;
check(nikFamilyData.students.some(row=>row.id===nikStudent.id)&&nikFamilyData.students.every(row=>row.nik===undefined),'NIK stays private to admin');
check((await mutate({collection:'students',item:{...nikStudent,nik:'0000000000000004'}})).ok &&
 (await owner()).data.students.find(row=>row.id===nikStudent.id).nik==='0000000000000004','Admin replaces NIK without replacing the student');
console.log(checks+' total checks');

const demoNik='0000000000000005';
const demoChild={id:'uji-wali-live',name:'UJI Wali Live',nik:demoNik,birth:'2012-08-07',classId:(await owner()).data.classes[0].id,password:'Only-Test-Santri-99',username:'uji-wali-live',status:'Aktif'};
check((await mutate({collection:'students',item:demoChild})).ok,'Admin saves the student for default guardian access');
const demoWali=(username,password)=>request('/api/auth',{body:{portal:'wali',username,password}});
check((await demoWali(demoChild.id,'08082012')).status===401,'Wrong birthday cannot provision a guardian');
check((await demoWali(demoNik,'07082012')).status===401,'Student NIK no longer provisions guardian access');
const demoLogin=await demoWali(demoChild.id,'07082012');
check(demoLogin.role==='Orang Tua'&&demoLogin.cookie&&!demoLogin.passwordChangeRequired,'NISP and eight birthday digits sign in without registration');
const demoAgain=await demoWali(demoChild.id,'07082012');
check(demoAgain.role==='Orang Tua','Guardian can re-use the default login after provisioning');
const demoView=await request('/api/data',{cookie:demoAgain.cookie});
check(demoView.data.students.map(row=>row.id).join(',')===demoChild.id&&!demoView.data.students[0].nik,'Guardian sees only the linked child and receives no NIK field');
const savedDemoChild=(await owner()).data.students.find(row=>row.id===demoChild.id);
check((await mutate({collection:'students',item:{...savedDemoChild,guardianLoginUsername:'uji-wali-baru',guardianLoginPassword:'Reset-Wali-Uji-234'}})).ok,'Admin changes guardian credentials from Data Santri');
check((await demoWali(demoChild.id,'07082012')).status===401&&(await demoWali('uji-wali-baru','Reset-Wali-Uji-234')).role==='Orang Tua','Reset switches guardian login and disables the old default');
check((await request('/api/data',{cookie:demoAgain.cookie})).status===401,'Changing guardian credentials revokes old sessions');
console.log(checks+' total checks');

const demoSavedState=JSON.parse(sql.prepare('SELECT payload FROM pondok_state WHERE id=1').get().payload);
const demoWaliAccount=demoSavedState.accounts.find(row=>row.role==='Orang Tua'&&row.studentIds.includes(demoChild.id));
const demoCredential=demoSavedState.credentials.find(row=>row.uid===demoWaliAccount.userId);
demoCredential.username='wali+'+demoNik;
sql.prepare('UPDATE pondok_state SET payload=?,revision=revision+1 WHERE id=1').run(JSON.stringify(demoSavedState));
check((await demoWali(demoNik,'Reset-Wali-Uji-234')).status===401 &&
 (await demoWali(demoChild.id,'Reset-Wali-Uji-234')).role==='Orang Tua','Wali created with the old NIK moves to NISP and retains the reset password');
const attendanceStudent=(await owner()).data.students.find(row=>row.id===demoChild.id);
check((await mutate({collection:'students',item:{...attendanceStudent,rollNumber:'77',registryNumber:'UJI-REG-77'}})).ok,'Admin sets a number for the current class');
const anotherClass=(await owner()).data.classes.find(row=>row.id!==attendanceStudent.classId);
check((await mutate({collection:'students',item:{...attendanceStudent,classId:anotherClass.id,rollNumber:'77',registryNumber:'UJI-REG-77'}})).ok,
 'Admin moves the student to a different class');
const movedAttendanceStudent=(await owner()).data.students.find(row=>row.id===demoChild.id);
check(movedAttendanceStudent.classId===anotherClass.id&&Number(movedAttendanceStudent.rollNumber)>0&&movedAttendanceStudent.rollNumber!=='77'&&movedAttendanceStudent.registryNumber==='UJI-REG-77',
 'Class transfer assigns a new attendance number and keeps the registry number');
console.log(checks+' total checks');

const {initializeRollNumbers,nextRollNumber,duplicateRollNumber}=await load('lib/classroom.ts');
const rollRoster=[
 {id:'z',name:'Zaid',classId:'uji',rollNumber:''},
 {id:'b',name:'Budi',classId:'uji',rollNumber:''},
 {id:'a',name:'Ahmad',classId:'uji',rollNumber:''},
 {id:'x',name:'Lain',classId:'kelas-lain',rollNumber:'1'},
];
initializeRollNumbers(rollRoster,'uji');
check(rollRoster.slice(0,3).map(row=>row.rollNumber).join(',')==='3,2,1','Initial attendance numbers use alphabetical names within the class');
rollRoster.push({id:'new',name:'Aba',classId:'uji',rollNumber:nextRollNumber(rollRoster,'uji')});
check(rollRoster.map(row=>row.rollNumber).join(',')==='3,2,1,1,4','New student appends regardless of alphabetical name without renumbering existing students');
check(duplicateRollNumber(rollRoster,{id:'b',name:'Budi',classId:'uji',rollNumber:'01'}),'Duplicate checker recognizes numeric equivalence with leading zeros');
const manualRoll={action:'class_roll_number',item:{studentId:movedAttendanceStudent.id,classId:anotherClass.id,rollNumber:'999999'}};
check((await mutate(manualRoll)).ok&&(await owner()).data.students.find(row=>row.id===movedAttendanceStudent.id).rollNumber==='999999','Admin saves a manual attendance number');
const {newestTeacherRequests,teacherRequestNoticeKey,isAwaitingAdmin}=await load('lib/teacher-request-status.ts');
const notices=newestTeacherRequests([
 {id:'later',submittedAt:'2026-12-09T10:00:00.000Z',status:'Disetujui',type:'Guru pengganti'},
 {id:'older',submittedAt:'2026-12-08T10:00:00.000Z',status:'Menunggu Persetujuan',type:'Guru pengganti'},
]);
check(notices.map(row=>row.id).join(',')==='later,older'&&notices.filter(isAwaitingAdmin).map(row=>row.id).join(',')==='older',
 'Newest submission leads history while only pending approval requires action');
check(teacherRequestNoticeKey(notices[1])!==teacherRequestNoticeKey({...notices[1],status:'Ditolak'}),
 'Request status transitions get a separate read indicator');
console.log(checks+' total checks');

const {classSubjectAverages}=await load('lib/grade-summary.ts');
const benchmarkPeriod=JSON.stringify(['2026/2027','Ganjil']);
const benchmarkGrades=[
 {id:'u1:m1:2026/2027:Ganjil',studentId:'u1',classId:'k1',year:'2026/2027',semester:'Ganjil',subjectId:'m1',final:80,general:10},
 {id:'old',studentId:'u1',classId:'k1',year:'2026/2027',semester:'Ganjil',subjectId:'m1',final:45},
 {studentId:'u2',year:'2026/2027',semester:'Ganjil',subjectId:'m1',final:60},
 {studentId:'u2',classId:'k1',year:'2026/2027',semester:'Ganjil',subjectId:'m2',final:92},
 {studentId:'u3',classId:'k2',year:'2026/2027',semester:'Ganjil',subjectId:'m1',final:100},
 {studentId:'u2',classId:'k1',year:'2026/2027',semester:'Genap',subjectId:'m1',final:100},
];
const cohort=classSubjectAverages(benchmarkGrades,[{id:'u2',classId:'k1'}],benchmarkPeriod);
check(cohort.get('k1').get('m1')===70&&cohort.get('k1').get('m2')===92&&cohort.get('k2').get('m1')===100,
 'Class subject mean excludes duplicates, other classes, and other terms, and ignores manually stored general scores');
console.log(checks+' total checks');

check((await mutate({collection:'teachers',item:{id:'membership-test-teacher',name:'Teacher Membership Test'}})).ok,'Creates isolated teacher profile');
check((await create('membership-test-teacher','Pengajar',{teacherId:'membership-test-teacher'})).ok,'Creates isolated teacher login');
const membershipTestSession=(await login('membership-test-teacher')).cookie;
check(Boolean(membershipTestSession),'Teacher has a valid session for permission check');
const inactiveFixtures = [
 {source:'putra-2026-induk-9101',nisp:'test-inactive-9101',name:'Santri Tes Aktifkan',status:'Non Aktif'},
 {source:'putra-2026-induk-9102',nisp:'test-inactive-9102',name:'Santri Tes Alumni',status:'Nonaktif Sementara'},
];
check((await mutate({action:'student_import_save',rows:inactiveFixtures})).added===2,'Creates isolated inactive fixture records');
for (const [index,status] of ['Aktif','Alumni'].entries()) {
 const studentId=inactiveFixtures[index].nisp;
 const action={action:'student_membership_status',item:{studentId,status}};
 const before=(await owner()).data.students.find(row=>row.id===studentId);
 check((await mutate(action,membershipTestSession)).status===403,'Other roles cannot change student membership');
 check((await mutate(action)).ok,'Admin saves status '+status);
 const after=(await owner()).data.students.filter(row=>row.id===studentId);
 check(after.length===1&&JSON.stringify(after[0])===JSON.stringify({...before,status}),'Status change keeps one record and preserves biodata');
 check((await mutate(action)).status===409,'A repeated transition does not change an already moved record');
}
console.log(checks+' total checks');

const batchFixtures = [1,2].map(index=>({
 source:'putra-2026-induk-920'+index,nisp:'test-inactive-920'+index,name:'Santri Tes Massal '+index,status:'Non Aktif',
}));
check((await mutate({action:'student_import_save',rows:batchFixtures})).added===2,'Creates isolated mass membership fixtures');
const batchIds=batchFixtures.map(row=>row.nisp);
const membershipBatch=(studentIds,status='Alumni')=>mutate({action:'student_membership_status',item:{studentIds,status}});
check((await membershipBatch([...batchIds,inactiveFixtures[0].nisp])).status===409&&
 (await owner()).data.students.filter(row=>batchIds.includes(row.id)).every(row=>row.status==='Non Aktif'),
 'A stale record rejects the entire membership batch');
check((await membershipBatch([...batchIds,batchIds[0]])).changed===2&&
 (await owner()).data.students.filter(row=>batchIds.includes(row.id)&&row.status==='Alumni').length===2,
 'Batch updates two distinct student records once');
console.log(checks+' total checks');
