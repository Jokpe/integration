/* JEKPE regression smoke test — zero dependencies: node test/smoke.js */
const { spawn } = require('child_process'), http = require('http'), fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'jekpe-test-')), PORT = 31000 + Math.floor(Math.random() * 1000);
const child = spawn(process.execPath, ['server.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT), DATA_DIR: DATA, ADMIN_EMAIL: 'admin@test.local', ADMIN_PASSWORD: 'AdminPass123!', NODE_ENV: 'development' }, stdio: ['ignore', 'pipe', 'pipe'] });
let log = ''; child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
const req = (method, p, body, token) => new Promise((ok, no) => {
  const data = body ? JSON.stringify(body) : null, r = http.request({ host: '127.0.0.1', port: PORT, path: p, method, headers: { ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) } }, res => {
    let s = ''; res.on('data', c => s += c); res.on('end', () => { let j; try { j = JSON.parse(s); } catch { j = s; } ok({ status: res.statusCode, body: j, headers: res.headers }); });
  });
  r.on('error', no); if (data) r.write(data); r.end();
});
const wait = async () => { for (let i = 0; i < 80; i++) { try { const r = await req('GET', '/healthz'); if (r.status === 200) return; } catch {} await new Promise(r => setTimeout(r, 100)); } throw Error('server did not start\n' + log); };
(async () => {
  await wait();
  let r = await req('POST', '/api/signup', { name: 'Ama', email: 'ama@test.local', password: 'Student123!', school: 'Test SHS', level: 'SHS', programme: 'Science', year: '2', role: 'teacher' });
  assert.strictEqual(r.status, 201);
  r = await req('POST', '/api/login', { email: 'ama@test.local', password: 'Student123!' });
  assert.strictEqual(r.status, 200); const token = r.body.token;
  let state = await req('GET', '/api/state', null, token);
  const me = state.body.users.find(u => u.id === r.body.uid);
  assert.strictEqual(me.role, 'student', 'signup must never self-assign teacher/admin');
  r = await req('POST', '/api/sync', { ops: [{ c: 'notes', put: [{ id: 99999999, user_id: 1, type: 'warning', message: 'fake', link: '/settings' }] }] }, token);
  assert.strictEqual(r.body.rejected, 1, 'notification injection must be rejected');
  r = await req('POST', '/api/logout', null, token);
  assert.strictEqual(r.status, 200);
  r = await req('GET', '/api/state', null, token);
  assert.strictEqual(r.status, 401, 'token must be revoked on logout');
  r = await req('POST', '/api/login', { email: 'admin@test.local', password: 'AdminPass123!' });
  assert.strictEqual(r.body.must_reset, true, 'bootstrapped admin must reset the temporary password');
  const admin = r.body.token;
  r = await req('POST', '/api/sync', { ops: [] }, admin);
  assert.strictEqual(r.status, 403, 'must_reset must block all mutations');
  r = await req('POST', '/api/password', { current: 'AdminPass123!', next: 'NewAdminPass123!' }, admin);
  assert.strictEqual(r.status, 200);
  r = await req('POST', '/api/login', { email: 'admin@test.local', password: 'NewAdminPass123!' });
  assert.strictEqual(r.status, 200); const admin2 = r.body.token;
  r = await req('POST', '/api/sync', { ops: [{ c: 'quizzes', put: [{ id: 201, course_id: null, title: 'Timed', minutes: 5, created_by: r.body.uid, questions: [{ q: '2+2?', opts: ['3', '4'], a: 1 }] }] }] }, admin2);
  assert.strictEqual(r.body.rejected, 0);
  r = await req('POST', '/api/login', { email: 'ama@test.local', password: 'Student123!' });
  const stu = r.body.token;
  r = await req('POST', '/api/quiz/start', { quiz_id: 201 }, stu);
  assert.strictEqual(r.status, 200); assert.ok(!('a' in r.body.questions[0]), 'answer key must not reach the browser');
  r = await req('POST', '/api/quiz/submit', { token: r.body.token, answers: { 0: 1 } }, stu);
  assert.strictEqual(r.body.pct, 100);
  state = await req('GET', '/api/state', null, stu);
  assert.ok(state.body.attempts.some(a => a.server_graded && a.score === 1), 'attempt must be server-graded');

  /* ---- V11 school management: every record lands in an existing JEKPE collection ---- */
  const instResp = await req('POST', '/api/admin/institution', { name: 'Smoke School', type: 'SHS', region: 'Greater Accra', admin_name: 'Smoke School Admin', admin_email: 'sa@test.local' }, admin2);
  assert.strictEqual(instResp.status, 200, JSON.stringify(instResp.body));
  const iid = instResp.body.institution.id, saPw = instResp.body.admin.password;
  assert.ok(iid && saPw, 'institution and school administrator credentials must be created');

  r = await req('GET', '/api/school/data?institution_id=' + iid, null, stu);
  assert.strictEqual(r.status, 403, 'students must not access the school console');
  let saLogin = await req('POST', '/api/login', { email: 'sa@test.local', password: saPw });
  assert.strictEqual(saLogin.body.must_reset, true);
  r = await req('POST', '/api/school/data', {}, saLogin.body.token);
  assert.strictEqual(r.status, 403, 'a temporary password must block school writes');
  r = await req('POST', '/api/password', { current: saPw, next: 'SchoolPass123!' }, saLogin.body.token);
  assert.strictEqual(r.status, 200);
  saLogin = await req('POST', '/api/login', { email: 'sa@test.local', password: 'SchoolPass123!' });
  assert.strictEqual(saLogin.status, 200); const sa = saLogin.body.token;

  r = await req('POST', '/api/school/profile', { institution_id: iid, name: 'Smoke School', district: 'Accra', circuit: 'North', community: 'Cantonments', headmaster: 'Dr Test', pass_mark: 50 }, sa);
  assert.strictEqual(r.status, 200);

  r = await req('POST', '/api/school/student', { institution_id: iid, name: 'Kofi School', email: 'kofi@test.local', student_no: 'SS-001', gender: 'Male', date_of_birth: '2010-04-12', class_name: 'SHS1 Science', guardian_name: 'Auntie A', notify: { email: false, sms: false } }, sa);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  const sid = r.body.student.id;
  assert.ok(r.body.password && !('password' in r.body.student), 'temporary password is shown once and never returned on the public record');
  r = await req('POST', '/api/school/student', { institution_id: iid, name: 'Duplicate', email: 'other@test.local', student_no: 'SS-001' }, sa);
  assert.strictEqual(r.status, 409, 'admission numbers must be unique within a school');

  r = await req('POST', '/api/school/class', { institution_id: iid, name: 'SHS1 Science', level: 'SHS', programme: 'General Science', subjects: ['CORE MATHEMATICS', 'CORE ENGLISH'], term: '1', academic_year: '2026' }, sa);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body)); const cid = r.body.class.id;
  assert.strictEqual(r.body.class.kind, 'class'); assert.strictEqual(r.body.class.subjects.length, 2);

  r = await req('POST', '/api/school/enroll', { institution_id: iid, class_id: cid, student_ids: [sid], term: '1', academic_year: '2026' }, sa);
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.enrolled, 1);

  r = await req('POST', '/api/school/attendance', { institution_id: iid, class_id: cid, subject: 'CORE MATHEMATICS', date: '2026-03-02', term: '1', week: 1, records: [{ student_id: sid, status: 'Present' }] }, sa);
  assert.strictEqual(r.status, 200); assert.strictEqual(r.body.saved, 1);
  r = await req('POST', '/api/school/attendance', { institution_id: iid, class_id: cid, subject: 'CORE MATHEMATICS', date: '2026-03-02', term: '1', week: 1, records: [{ student_id: sid, status: 'Absent' }] }, sa);
  assert.strictEqual(r.body.saved, 1, 'the same attendance key must be upserted, not duplicated');

  r = await req('POST', '/api/school/assessment', { institution_id: iid, student_id: sid, class_id: cid, subject: 'CORE MATHEMATICS', term: '1', week: 2, test1: 20, exam: 80 }, sa);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.assessment.percent, 50, 'V11 score is 50% tests + 50% exam');
  assert.strictEqual(r.body.assessment.grade, 'D');

  r = await req('POST', '/api/school/report', { institution_id: iid, student_id: sid, class_id: cid, term: '1', academic_year: '2026', remark: 'Keep going', subjects: [{ subject: 'CORE MATHEMATICS', score: 82, total: 100 }] }, sa);
  assert.strictEqual(r.status, 200, JSON.stringify(r.body));
  assert.strictEqual(r.body.report.grade, 'A'); assert.ok(r.body.report.code);

  r = await req('GET', '/api/school/data?institution_id=' + iid, null, sa);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.stats.students, 1); assert.strictEqual(r.body.stats.classes, 1);
  assert.strictEqual(r.body.stats.attendance, 1, 'attendance upserts must not create duplicates');
  assert.strictEqual(r.body.stats.assessments, 1); assert.strictEqual(r.body.stats.reports, 1);
  assert.ok(r.body.students[0] && !('password' in r.body.students[0]), 'school data must never expose password hashes');

  state = await req('GET', '/api/state', null, admin2);
  assert.ok(state.body.users.some(x => x.id === sid && x.student_no === 'SS-001'), 'admission must be stored in users');
  assert.ok(state.body.courses.some(x => x.id === cid && x.kind === 'class'), 'class must be stored in courses');
  assert.ok(state.body.members.some(x => x.user_id === sid && x.course_id === cid), 'enrolment must be stored in members');
  assert.ok(state.body.attempts.some(x => x.kind === 'attendance' && x.student_id === sid), 'attendance must be stored in attempts');
  assert.ok(state.body.attempts.some(x => x.kind === 'assessment' && x.percent === 50), 'SBA must be stored in attempts');
  assert.ok(state.body.certificates.some(x => x.type === 'report_card' && x.user_id === sid), 'report card must be stored in certificates');

  console.log('All JEKPE smoke tests passed.');
})().catch(e => { console.error(e); process.exitCode = 1; }).finally(() => { child.kill('SIGKILL'); fs.rmSync(DATA, { recursive: true, force: true }); });
