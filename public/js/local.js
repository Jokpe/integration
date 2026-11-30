/* JEKPE · Offline mode: when no backend is reachable, the same API is served from this browser's localStorage */
const LK = 'jekpe_local_db';
const ldb = () => { let s = {}; try { s = JSON.parse(localStorage.getItem(LK)) || {}; } catch {} return { users: [], ...Object.fromEntries(COLS.map(c => [c, []])), ...s }; };
/* Offline-only demo accounts use PBKDF2 with a random per-user salt — never a fast unsalted hash. */
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function lhash(p, saltHex) {
  const salt = saltHex ? Uint8Array.from(saltHex.match(/../g) || [], x => parseInt(x, 16)) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(p), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 120000, hash: 'SHA-256' }, key, 256);
  return 'pbkdf2$' + hex(salt) + '$' + hex(bits);
}
async function lcheck(p, stored) {
  const m = /^pbkdf2\$([0-9a-f]{32})\$([0-9a-f]{64})$/.exec(String(stored || ''));
  if (!m) return false;
  const recomputed = await lhash(p, m[1]);
  return recomputed === stored;
}
const lfail = (status, msg) => { throw Object.assign(Error(msg), { status }); };
/* Offline mirrors of the server-side school-management API. Same record shapes, same collections. */
const lphone = v => { const d = String(v || '').replace(/\D/g, ''); return /^0\d{9}$/.test(d) ? d : ''; };
const lgrade = p => p >= 80 ? 'A' : p >= 70 ? 'B' : p >= 60 ? 'C' : p >= 50 ? 'D' : 'F';
const lschoolTarget = (me, b = {}) => {
  const asked = +b.institution_id || 0;
  if (me.role === 'school_admin' && me.institution_id) return me.institution_id;
  if (me.role === 'teacher' && me.institution_id) return asked && asked !== me.institution_id ? 0 : me.institution_id;
  if (me.role === 'admin') return asked || (ldb().institutions[0] || {}).id || 0;
  return 0;
};
const lschoolStudent = (db, iid, id) => db.users.find(u => u.id === +id && u.institution_id === iid && u.role === 'student');
const lschoolClass = (db, iid, id) => db.courses.find(c => c.id === +id && c.institution_id === iid && c.kind === 'class');
const lschoolPublic = u => { const { password, local_token, prefs, ...pub } = u; return pub; };
const lnewCode = () => 'LS-' + Math.random().toString(36).slice(2, 7).toUpperCase();
const lupsert = (db, col, rec) => { const arr = db[col] || (db[col] = []), i = arr.findIndex(x => String(keyOf(col, x)) === String(keyOf(col, rec))); if (i < 0) arr.push(rec); else arr[i] = rec; return rec; };
const lsave = db => localStorage.setItem(LK, JSON.stringify(db));
async function localApi(path, b = {}) {
  const db = ldb(), u = +sessionStorage.getItem('jekpe_uid') || 0, pathname = String(path || '').split('?')[0];
  const qs = new URLSearchParams(String(path || '').split('?')[1] || '');
  if (path === '/api/public') return { users: db.users.length, courses: db.courses.length, projects: db.projects.length };
  if (path === '/api/signup') {
    const v = k => String(b[k] || '').trim(), [name, email, school, level, programme, year] = ['name', 'email', 'school', 'level', 'programme', 'year'].map(v), pw = String(b.password || '');
    if (![name, email, pw, school, level, programme, year].every(Boolean)) lfail(400, 'Please complete all fields.');
    if (!email.includes('@') || !email.split('@').pop().includes('.')) lfail(400, 'Please enter a valid email address.');
    if (pw.length < 8) lfail(400, 'Password must contain at least 8 characters.');
    if (db.users.some(x => x.email === email.toLowerCase())) lfail(409, 'This email is already registered. Please log in instead.');
    db.users.push({ id: newId(), name, email: email.toLowerCase(), password: await lhash(pw), local_token: hex(crypto.getRandomValues(new Uint8Array(16))), school, level, programme, year, created_at: now() });
    localStorage.setItem(LK, JSON.stringify(db)); return { ok: true };
  }
  if (path === '/api/login') {
    const user = db.users.find(x => x.email === String(b.email || '').trim().toLowerCase());
    if (!user || !(await lcheck(String(b.password || ''), user.password))) lfail(401, 'Incorrect email or password.');
    sessionStorage.setItem('jekpe_local_session', user.local_token || '');
    return { token: 'local', uid: user.id };
  }
  const sessionUser = db.users.find(x => x.id === u);
  if (!u || !sessionUser || sessionUser.local_token !== sessionStorage.getItem('jekpe_local_session')) lfail(401, 'Please log in to continue.');
  if (path === '/api/state') return { ...db, users: db.users.map(({ password, local_token, ...x }) => x), messages: db.messages.filter(m => m.group_id || m.sender_id === u || m.receiver_id === u), notes: db.notes.filter(n => n.user_id === u) };
  if (path === '/api/sync') {
    for (const op of b.ops || []) {
      const arr = db[op.c]; if (!arr) continue;
      for (const r of op.put || []) { const i = arr.findIndex(x => keyOf(op.c, x) === keyOf(op.c, r)); i < 0 ? arr.push(r) : (arr[i] = r); }
      for (const k of op.del || []) { const i = arr.findIndex(x => String(keyOf(op.c, x)) === String(k)); if (i >= 0) { const [g] = arr.splice(i, 1); if (op.c === 'boards') db.strokes = db.strokes.filter(s => s.board_id !== g.id); } }
    }
    localStorage.setItem(LK, JSON.stringify(db)); return { ok: true, rejected: 0 };
  }
  /* ---- school-management console (offline mirrors of the hardened server routes) ---- */
  if (pathname === '/api/school/info') {
    if (!['school_admin', 'admin'].includes(sessionUser.role)) lfail(403, 'School administrators only.');
    const i = db.institutions.find(x => x.id === sessionUser.institution_id); if (!i) lfail(404, 'Institution not found.'); return { institution: { ...i } };
  }
  if (pathname === '/api/school/messaging') return { email: 'console', sms: 'console' };
  if (pathname === '/api/school/outbox') return [];
  if (pathname === '/api/school/code') {
    if (!['school_admin', 'admin'].includes(sessionUser.role)) lfail(403, 'School administrators only.');
    const i = db.institutions.find(x => x.id === sessionUser.institution_id); if (!i) lfail(404, 'Institution not found.');
    i.code = lnewCode(); lsave(db); return { code: i.code };
  }
  if (pathname === '/api/school/user') {
    if (!['school_admin', 'admin'].includes(sessionUser.role)) lfail(403, 'School administrators only.');
    const t = db.users.find(x => x.id === +b.id && x.institution_id === sessionUser.institution_id && ['student', 'teacher'].includes(x.role));
    if (!t) lfail(403, 'You can only manage members of your own institution.');
    if (b.role) t.role = ['student', 'teacher'].includes(b.role) ? b.role : t.role;
    if (typeof b.suspended === 'boolean') t.suspended = b.suspended;
    lsave(db); return { ok: true };
  }
  if (pathname === '/api/school/import') {
    if (!['school_admin', 'admin'].includes(sessionUser.role)) lfail(403, 'School administrators only.');
    const inst = db.institutions.find(x => x.id === sessionUser.institution_id); const results = [];
    for (const r of (Array.isArray(b.rows) ? b.rows : []).slice(0, 200)) {
      const name = String(r.name || '').trim(), email = String(r.email || '').trim().toLowerCase();
      if (!name || !email.includes('@')) { results.push({ email, status: 'invalid' }); continue; }
      if (db.users.some(x => x.email === email)) { results.push({ email, name, status: 'exists' }); continue; }
      const pw = lnewCode().replace(/[^A-Z0-9]/g, '').slice(0, 10);
      db.users.push({ id: newId(), name, email, password: await lhash(pw), local_token: hex(crypto.getRandomValues(new Uint8Array(16))), school: inst ? inst.name : sessionUser.school, level: inst ? inst.type : 'SHS', programme: String(r.programme || '—').slice(0, 100), year: String(r.year || '—').slice(0, 40), phone: lphone(r.phone), role: /teach|lectur/i.test(r.role || '') ? 'teacher' : 'student', institution_id: sessionUser.institution_id, verified: true, must_reset: true, created_at: now() });
      results.push({ email, name, role: /teach|lectur/i.test(r.role || '') ? 'teacher' : 'student', status: 'created', password: pw });
    }
    lsave(db); return { results };
  }
  if (pathname === '/api/announce') {
    if (!['school_admin', 'admin', 'teacher'].includes(sessionUser.role)) lfail(403, 'Only school staff can announce.');
    const msg = String(b.message || '').slice(0, 240); if (!msg) lfail(400, 'Write a message first.');
    let to = [];
    if (b.scope === 'institution' && ['school_admin', 'admin'].includes(sessionUser.role)) to = db.users.filter(x => x.institution_id === (+b.target || sessionUser.institution_id)).map(x => x.id);
    else if (b.scope === 'course' && sessionUser.role === 'teacher') to = db.members.filter(m => m.course_id === +b.target).map(m => m.user_id);
    else if (b.scope === 'all' && sessionUser.role === 'admin') to = db.users.map(x => x.id);
    else lfail(403, 'You cannot announce to that audience.');
    to = [...new Set(to)].filter(id => id !== u);
    to.forEach(id => db.notes.push({ id: newId(), user_id: id, type: 'announcement', message: `📢 ${String(b.title || '') ? b.title + ': ' : ''}${msg}`, link: '/notifications', read: false, created_at: now(), school_record: true, institution_id: sessionUser.institution_id }));
    lsave(db); return { sent: to.length };
  }
  if (pathname === '/api/school/data') {
    if (!['admin', 'school_admin', 'teacher'].includes(sessionUser.role)) lfail(403, 'School staff only.');
    const iid = lschoolTarget(sessionUser, { institution_id: qs.get('institution_id') }), inst = db.institutions.find(x => x.id === iid);
    if (!iid || !inst) lfail(404, 'Institution not found.');
    const scoped = a => (a || []).filter(x => x.institution_id === iid);
    const students = scoped(db.users).filter(x => x.role === 'student').sort((a, b) => a.name.localeCompare(b.name)).map(lschoolPublic);
    const teachers = scoped(db.users).filter(x => x.role === 'teacher').sort((a, b) => a.name.localeCompare(b.name)).map(lschoolPublic);
    const classes = scoped(db.courses).filter(x => x.kind === 'class');
    const attendance = scoped(db.attempts).filter(x => x.kind === 'attendance').slice(-800).reverse();
    const assessments = scoped(db.attempts).filter(x => x.kind === 'assessment').slice(-800).reverse();
    const reports = scoped(db.certificates).filter(x => x.type === 'report_card').slice(-200).reverse();
    const announcements = scoped(db.notes).filter(x => x.school_record && x.type === 'announcement').slice(-50).reverse();
    return { institution: { ...inst }, students, teachers, classes, enrollments: scoped(db.members), attendance, assessments, reports, announcements,
      stats: { students: students.length, teachers: teachers.length, classes: classes.length, attendance: attendance.length, assessments: assessments.length, reports: reports.length } };
  }
  if (pathname === '/api/school/profile') {
    if (!['admin', 'school_admin'].includes(sessionUser.role)) lfail(403, 'School administrators only.');
    const iid = lschoolTarget(sessionUser, b), i = db.institutions.find(x => x.id === iid); if (!i) lfail(404, 'Institution not found.');
    if (!b.name) lfail(400, 'Enter the school name.');
    Object.assign(i, { name: String(b.name).slice(0, 120), region: b.region || i.region, address: String(b.address || '').slice(0, 200), district: String(b.district || '').slice(0, 80), circuit: String(b.circuit || '').slice(0, 80), community: String(b.community || '').slice(0, 80), digital_address: String(b.digital_address || '').slice(0, 100), phone: String(b.phone || '').slice(0, 30), email: String(b.email || '').slice(0, 254), headmaster: String(b.headmaster || '').slice(0, 100), pass_mark: +b.pass_mark || 0 });
    db.users.filter(x => x.institution_id === iid).forEach(x => { x.school = i.name; }); lsave(db); return { institution: { ...i } };
  }
  if (pathname === '/api/school/student') {
    if (!['admin', 'school_admin'].includes(sessionUser.role)) lfail(403, 'Only school administrators can add students.');
    const iid = lschoolTarget(sessionUser, b), inst = db.institutions.find(x => x.id === iid); if (!iid || !inst) lfail(404, 'Institution not found.');
    const email = String(b.email || '').trim().toLowerCase(), name = String(b.name || '').trim();
    const old = b.id ? db.users.find(x => x.id === +b.id) : null;
    if (b.id && (!old || old.institution_id !== iid || old.role !== 'student')) lfail(404, 'Student not found in your institution.');
    if (!old && (!name || !email.includes('@'))) lfail(400, 'Enter a name and a valid email address.');
    const wantedEmail = email || (old && old.email) || '';
    if (db.users.some(x => x.email === wantedEmail && x !== old)) lfail(409, 'That email already belongs to another account.');
    const sno = String(b.student_no || '').trim();
    if (sno && db.users.some(x => x.institution_id === iid && x.student_no === sno && x !== old)) lfail(409, 'That admission number is already used in this school.');
    const fields = ['student_no', 'date_of_birth', 'gender', 'guardian_name', 'guardian_sex', 'ghana_card_id', 'community_name', 'digital_address', 'class_name', 'classroom', 'admission_date', 'programme', 'year', 'address'];
    let user, pw = null;
    if (old) { if (name) old.name = name; old.email = wantedEmail; if (b.phone !== undefined) old.phone = lphone(b.phone); fields.forEach(f => { if (b[f] !== undefined) old[f] = String(b[f]).slice(0, f === 'address' || f === 'digital_address' ? 200 : 100); }); user = old; }
    else { pw = lnewCode().replace(/[^A-Z0-9]/g, '').slice(0, 10); user = { id: newId(), name, email: wantedEmail, password: await lhash(pw), local_token: hex(crypto.getRandomValues(new Uint8Array(16))), school: inst.name, level: ['KG', 'Basic', 'JHS', 'SHS', 'Tertiary'].includes(b.level) ? b.level : inst.type, programme: String(b.programme || '—').slice(0, 100), year: String(b.year || '—').slice(0, 40), phone: lphone(b.phone), role: 'student', institution_id: iid, verified: true, must_reset: false, created_at: now(), created_by: u }; fields.forEach(f => { if (b[f] !== undefined) user[f] = String(b[f]).slice(0, 100); }); db.users.push(user); }
    lsave(db); return { student: lschoolPublic(user), ...(pw ? { password: pw } : {}) };
  }
  if (pathname === '/api/school/class') {
    if (!['admin', 'school_admin'].includes(sessionUser.role)) lfail(403, 'Only school administrators can manage classes.');
    const iid = lschoolTarget(sessionUser, b), inst = db.institutions.find(x => x.id === iid); if (!iid || !inst) lfail(404, 'Institution not found.');
    const name = String(b.name || b.course_name || '').trim(); if (!name) lfail(400, 'Enter a class name.');
    const subjects = (Array.isArray(b.subjects) ? b.subjects : String(b.subjects || '').split(',')).map(x => String(x).trim()).filter(Boolean).slice(0, 20);
    if (!subjects.length) lfail(400, 'Choose at least one subject.');
    const id = b.id ? +b.id : newId(), old = b.id ? db.courses.find(x => x.id === id) : null;
    if (b.id && (!old || old.institution_id !== iid || old.kind !== 'class')) lfail(404, 'Class not found.');
    const c = { ...(old || {}), id, course_name: name, code: String(b.code || '').slice(0, 30) || name.slice(0, 24), kind: 'class', school_record: true, institution_id: iid, school: inst.name, level: b.level || inst.type, programme: String(b.programme || '').slice(0, 100), subjects, teacher_id: +b.teacher_id || null, teacher_name: (db.users.find(x => x.id === +b.teacher_id) || {}).name || '', room: String(b.room || '').slice(0, 40), term: String(b.term || '').slice(0, 20), academic_year: String(b.academic_year || '').slice(0, 20), updated_at: now() };
    lupsert(db, 'courses', c); lsave(db); return { class: c };
  }
  if (pathname === '/api/school/enroll') {
    if (!['admin', 'school_admin', 'teacher'].includes(sessionUser.role)) lfail(403, 'School staff only.');
    const iid = lschoolTarget(sessionUser, b), c = lschoolClass(db, iid, b.class_id); if (!c) lfail(404, 'Class not found.');
    let n = 0;
    for (const sid of [...new Set((Array.isArray(b.student_ids) ? b.student_ids : []).map(Number))].slice(0, 200)) {
      const st = lschoolStudent(db, iid, sid); if (!st) continue;
      lupsert(db, 'members', { user_id: st.id, course_id: c.id, role: 'student', institution_id: iid, school_record: true, class_name: c.course_name, subjects: c.subjects || [], student_no: st.student_no || '', term: String(b.term || c.term || ''), academic_year: String(b.academic_year || c.academic_year || ''), updated_at: now() });
      st.class_name = c.course_name; n++;
    }
    lsave(db); return { enrolled: n };
  }
  if (pathname === '/api/school/attendance') {
    if (!['admin', 'school_admin', 'teacher'].includes(sessionUser.role)) lfail(403, 'School staff only.');
    const iid = lschoolTarget(sessionUser, b), c = lschoolClass(db, iid, b.class_id); if (!c) lfail(404, 'Class not found.');
    const date = String(b.date || ''), subject = String(b.subject || (c.subjects || [])[0] || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !subject) lfail(400, 'Choose a valid date and subject.');
    const week = Math.max(1, Math.min(20, +b.week || 1)), term = String(b.term || c.term || '1'); let saved = 0;
    for (const row of (Array.isArray(b.records) ? b.records : []).slice(0, 200)) {
      const st = lschoolStudent(db, iid, row && row.student_id); if (!st) continue;
      const status = ['Present', 'Absent', 'Late', 'Excused'].includes(row.status) ? row.status : 'Present';
      lupsert(db, 'attempts', { id: `att:${iid}:${c.id}:${subject}:${date}:${st.id}`, user_id: st.id, student_id: st.id, institution_id: iid, course_id: c.id, class_id: c.id, class_name: c.course_name, subject, term, week, date, status, remark: String(row.remark || '').slice(0, 200), kind: 'attendance', school_record: true, score: status === 'Present' ? 1 : 0, total: 1, verified: true, server_graded: true, recorded_by: u, created_at: now(), updated_at: now() }); saved++;
    }
    lsave(db); return { saved };
  }
  if (pathname === '/api/school/assessment') {
    if (!['admin', 'school_admin', 'teacher'].includes(sessionUser.role)) lfail(403, 'School staff only.');
    const iid = lschoolTarget(sessionUser, b), st = lschoolStudent(db, iid, b.student_id), c = lschoolClass(db, iid, b.class_id);
    if (!st || !c) lfail(404, 'Learner or class not found.');
    const subject = String(b.subject || (c.subjects || [])[0] || ''); if (!subject) lfail(400, 'Choose a subject.');
    const num = (v, max) => Math.max(0, Math.min(max, Number(v) || 0)), tests = [1, 2, 3, 4].map(i => num(b['test' + i], 25)), exam = num(b.exam, 100);
    const parts = tests.some(Boolean) || exam > 0, totalA = tests.reduce((a, x) => a + x, 0), totalB = exam;
    const pct = parts ? Math.round(totalA * .5 + totalB * .5) : Math.round(num(b.score, num(b.total, 100)) / Math.max(1, num(b.total, 100)) * 100);
    const type = String(b.type || 'SBA').slice(0, 40), term = String(b.term || c.term || '1').slice(0, 20), week = Math.max(1, Math.min(20, +b.week || 1));
    const rec = { id: `sba:${iid}:${c.id}:${subject}:${term}:${week}:${type}:${st.id}`, user_id: st.id, student_id: st.id, institution_id: iid, course_id: c.id, class_id: c.id, class_name: c.course_name, subject, term, week, type, title: String(b.title || `${subject} ${type}`).slice(0, 100), test1: tests[0], test2: tests[1], test3: tests[2], test4: tests[3], exam, total_a: totalA, total_b: totalB, score: pct, total: 100, percent: pct, grade: lgrade(pct), position: String(b.position || '').slice(0, 30), remark: String(b.remark || '').slice(0, 240), kind: 'assessment', school_record: true, verified: true, server_graded: true, recorded_by: u, created_at: now(), updated_at: now() };
    lupsert(db, 'attempts', rec); lsave(db); return { assessment: rec };
  }
  if (pathname === '/api/school/report') {
    if (!['admin', 'school_admin', 'teacher'].includes(sessionUser.role)) lfail(403, 'School staff only.');
    const iid = lschoolTarget(sessionUser, b), st = lschoolStudent(db, iid, b.student_id), c = lschoolClass(db, iid, b.class_id);
    if (!st || !c) lfail(404, 'Learner or class not found.');
    const term = String(b.term || '1').slice(0, 20), year = String(b.academic_year || new Date().getFullYear()).slice(0, 20);
    const subjects = (Array.isArray(b.subjects) ? b.subjects : []).slice(0, 20).map(s => { const total = Math.max(1, Math.min(100, Number(s.total) || 100)), score = Math.max(0, Math.min(total, Number(s.score) || 0)), pct = Math.round(score / total * 100); return { subject: String(s.subject || '').slice(0, 80), score, total, percent: pct, grade: lgrade(pct), remark: String(s.remark || '').slice(0, 160) }; }).filter(s => s.subject);
    const average = subjects.length ? Math.round(subjects.reduce((a, s) => a + s.percent, 0) / subjects.length) : 0;
    const id = `rc:${iid}:${st.id}:${term}:${year}`, old = db.certificates.find(x => x.id === id);
    const rec = { ...(old || {}), id, user_id: st.id, title: String(b.title || `${term} Report Card — ${year}`).slice(0, 120), type: 'report_card', kind: 'report_card', school_record: true, course: c.course_name, class_name: c.course_name, institution: (db.institutions.find(x => x.id === iid) || {}).name || st.school, institution_id: iid, term, academic_year: year, subjects, score: average, total: 100, grade: lgrade(average), position: String(b.position || '').slice(0, 30), remarks: String(b.remark || '').slice(0, 400), issuer_id: u, issuer_name: sessionUser.name, issuer_role: sessionUser.role, code: (old && old.code) || lnewCode(), issued_at: (old && old.issued_at) || now(), revoked: false, updated_at: now() };
    lupsert(db, 'certificates', rec);
    if (!old) db.notes.push({ id: newId(), user_id: st.id, type: 'certificate', message: `📄 Your ${term} report card is ready.`, link: '/certificate/' + encodeURIComponent(id), read: false, created_at: now() });
    lsave(db); return { report: rec };
  }
  lfail(404, 'Not found');
}
/* Seed demo accounts the first time offline mode is used, so the UI is usable immediately.
   A second migration flag adds the school-management demo data for browsers seeded by older builds. */
let localStart = null;
const startLocal = () => {
  if (!localStart) localStart = (async () => {
    try {
      if (!localStorage.getItem('jekpe_local_seeded')) {
        const db = ldb();
        const demo = async (name, email, pw, role, extra = {}) => ({ id: newId(), name, email, role, school: 'JEKPE Demo School', level: 'SHS', programme: 'General Science', year: '2026', verified: true, must_reset: false, password: await lhash(pw), local_token: hex(crypto.getRandomValues(new Uint8Array(16))), created_at: now(), ...extra });
        const ensure = async (email, make) => { if (!db.users.some(x => x.email === email)) db.users.push(await make()); };
        await ensure('demo@jekpe.local', () => demo('Demo Student', 'demo@jekpe.local', 'Demo1234!', 'student', { student_no: 'JDS-001', gender: 'Female', date_of_birth: '2009-05-14', guardian_name: 'Kwame Mensah' }));
        await ensure('teacher@jekpe.local', () => demo('Demo Teacher', 'teacher@jekpe.local', 'Teacher123!', 'teacher', { phone: '0244000001' }));
        lsave(db); localStorage.setItem('jekpe_local_seeded', '1');
      }
      if (!localStorage.getItem('jekpe_school_seeded')) {
        const db = ldb();
        if (!db.institutions.some(i => i.code === 'DEMO-1')) db.institutions.push({ id: 70001, name: 'JEKPE Demo School', type: 'SHS', region: 'Greater Accra', code: 'DEMO-1', verified: true, created_at: now(), district: 'Accra Metropolitan', circuit: 'Accra North', community: 'Cantonments', digital_address: 'GA-123-4567', address: 'Demo School Road, Accra', phone: '0244000000', email: 'office@demo.jekpe.local', headmaster: 'Dr Ama Ofori', pass_mark: 50 });
        const inst = db.institutions.find(i => i.code === 'DEMO-1');
        db.users.forEach(x => { if (!x.institution_id && /@jekpe\.local$/.test(x.email || '')) { x.institution_id = inst.id; x.school = inst.name; } });
        const demo = async (name, email, pw, role, extra = {}) => ({ id: newId(), name, email, role, school: inst.name, institution_id: inst.id, level: 'SHS', programme: 'General Science', year: '2026', verified: true, must_reset: false, password: await lhash(pw), local_token: hex(crypto.getRandomValues(new Uint8Array(16))), created_at: now(), ...extra });
        const ensure = async (email, make) => { if (!db.users.some(x => x.email === email)) db.users.push(await make()); };
        await ensure('demo@jekpe.local', () => demo('Demo Student', 'demo@jekpe.local', 'Demo1234!', 'student', { student_no: 'JDS-001', gender: 'Female', date_of_birth: '2009-05-14', guardian_name: 'Kwame Mensah', class_name: 'SHS1 General Science' }));
        await ensure('teacher@jekpe.local', () => demo('Demo Teacher', 'teacher@jekpe.local', 'Teacher123!', 'teacher', { phone: '0244000001' }));
        await ensure('school@jekpe.local', () => demo('Demo School Admin', 'school@jekpe.local', 'School123!', 'school_admin', { programme: 'School administration', phone: '0244000002' }));
        await ensure('admin@jekpe.local', () => demo('Demo Admin', 'admin@jekpe.local', 'Admin1234!', 'admin', { programme: 'Platform administration' }));
        if (!db.courses.some(c => c.kind === 'class')) db.courses.push({ id: newId(), course_name: 'SHS1 General Science', code: 'SHS1GS', kind: 'class', school_record: true, institution_id: inst.id, school: inst.name, level: 'SHS', programme: 'General Science', subjects: ['CORE MATHEMATICS', 'CORE ENGLISH', 'CORE SCIENCE', 'SOCIAL STUDIES', 'ELECTIVE PHYSICS', 'ELECTIVE CHEMISTRY', 'ELECTIVE BIOLOGY', 'ELECTIVE MATHEMATICS'], teacher_name: 'Demo Teacher', term: '1', academic_year: '2026', created_at: now() });
        lsave(db); localStorage.setItem('jekpe_school_seeded', '1');
      }
    } catch (e) { console.warn('Offline demo seed skipped:', e); }
    window.addEventListener('storage', e => { if (e.key === LK && sessionStorage.getItem('jekpe_token')) loadState(); });
  })();
  return localStart;
};
