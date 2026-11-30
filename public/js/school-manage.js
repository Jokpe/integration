/* JEKPE · V11 school-management data entry.
   Admission, class setup, register, SBA, summary/report cards and notices are all saved
   through the hardened JEKPE API into the existing users/courses/members/attempts/
   certificates/notes collections — no second database, no client-side write access. */
const V11_SUBJECTS = {
  kg: ['LITERACY (LANGUAGES)', 'NUMERACY (NUMBERS)', 'CREATIVE ART', 'OUR-WORLD OUR-PEOPLE'],
  lower: ['CORE MATHEMATICS', 'CORE ENGLISH', 'GHANAIAN LANGUAGE', 'SCIENCE', 'CREATIVE ART', 'HISTORY', 'RELIGIOUS EDUCATION (RME)', 'PHYSICAL EDUCATION'],
  upper: ['CORE MATHEMATICS', 'CORE ENGLISH', 'SCIENCE', 'CREATIVE ART', 'GHANAIAN LANGUAGE', 'HISTORY', 'RELIGIOUS EDUCATION (RME)', 'PHYSICAL EDUCATION'],
  jhs: ['CORE MATHEMATICS', 'CORE ENGLISH', 'CORE SCIENCE', 'SOCIAL STUDIES', 'COMPUTING (ICT)', 'RELIGIOUS EDUCATION (RME)', 'FRENCH LANGUAGE', 'GHANAIAN LANGUAGE', 'BASIC DESIGN TECHNOLOGY', 'CREATIVE ARTS'],
  shs: ['CORE MATHEMATICS', 'CORE ENGLISH', 'CORE SCIENCE', 'SOCIAL STUDIES', 'ELECTIVE PHYSICS', 'ELECTIVE CHEMISTRY', 'ELECTIVE BIOLOGY', 'ELECTIVE MATHEMATICS', 'BUSINESS ACCOUNTING', 'BUSINESS MANAGEMENT', 'ECONOMICS', 'GOVERNMENT', 'GEOGRAPHY', 'HISTORY', 'ENGLISH LITERATURE', 'RELIGIOUS STUDIES', 'GRAPHIC DESIGN', 'LEATHER WORK', 'SCULPTURE', 'GENERAL KNOWLEDGE IN ART', 'ENGINEERING SCIENCE', 'BIOMEDICAL SCIENCE', 'AVIATION AERONAUTICS', 'MANUFACTURING ENGINEERING']
};
const V11_LEVELS = ['KG1', 'KG2', 'Basic1', 'Basic2', 'Basic3', 'Basic4', 'Basic5', 'Basic6', 'JHS1', 'JHS2', 'JHS3', 'SHS1', 'SHS2', 'SHS3'];
const v11Subjects = level => {
  const l = String(level || '');
  if (/^KG/i.test(l)) return V11_SUBJECTS.kg;
  if (/^Basic[1-3]/i.test(l)) return V11_SUBJECTS.lower;
  if (/^Basic[4-6]/i.test(l)) return V11_SUBJECTS.upper;
  if (/^JHS/i.test(l)) return V11_SUBJECTS.jhs;
  if (/^SHS/i.test(l)) return V11_SUBJECTS.shs;
  return [...new Set([...V11_SUBJECTS.lower, ...V11_SUBJECTS.jhs, ...V11_SUBJECTS.shs])];
};
const smTab = () => new URLSearchParams((location.hash.split('?')[1] || '')).get('tab') || 'students';
const smHref = tab => '#/school/manage?tab=' + encodeURIComponent(tab);
const smField = (label, input, hint = '') => `<label class="sm-field"><span>${label}</span>${input}${hint ? `<small>${hint}</small>` : ''}</label>`;
const smCard = (icon, title, body, sub = '') => `<section class="school-card"><header class="sm-head"><span class="sm-icon">${icon}</span><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div></header>${body}</section>`;
const smPill = (text, kind = '') => `<span class="pill ${kind}">${esc(text)}</span>`;
const smToast = msg => { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 4000); };

async function schoolManage(d) {
  const me = d.users.find(x => x.id === uid());
  if (!me || !['admin', 'school_admin', 'teacher'].includes(me.role)) { flash('error', 'School staff only.'); return go('/dashboard'); }
  const qs = new URLSearchParams(location.hash.split('?')[1] || '');
  const iid = me.role === 'admin' ? +(qs.get('institution') || localStorage.getItem('jekpe_school_iid') || (d.institutions[0] || {}).id || 0) : me.institution_id;
  if (!iid) { shell('<main class="page-container"><section class="page-intro"><h1>School records</h1><p>Create an institution from the admin console first.</p></section></main>'); return; }
  let data;
  try { data = await api('/api/school/data?institution_id=' + encodeURIComponent(iid), null, 'GET'); }
  catch (e) { flash('error', e.message); return go('/dashboard'); }
  if (location.hash.split('?')[0] !== '#/school/manage') return;
  const tab = smTab(), inst = data.institution || {};
  if (me.role === 'admin') localStorage.setItem('jekpe_school_iid', String(iid));
  const students = data.students || [], teachers = data.teachers || [], classes = data.classes || [];
  const enrollments = data.enrollments || [], attendance = data.attendance || [], assessments = data.assessments || [], reports = data.reports || [], notices = data.announcements || [];
  const studentName = id => (students.find(s => s.id === +id) || {}).name || 'Unknown learner';
  const className = id => (classes.find(c => c.id === +id) || {}).course_name || '—';
  const classOpts = (selected = '', all = true) => `${all ? '<option value="">Choose a class…</option>' : ''}${classes.map(c => `<option value="${c.id}"${String(selected) === String(c.id) ? ' selected' : ''}>${esc(c.course_name)}${c.academic_year ? ' · ' + esc(c.academic_year) : ''}</option>`).join('')}`;
  const studentOpts = (selected = '', all = true) => `${all ? '<option value="">Choose a learner…</option>' : ''}${students.map(s => `<option value="${s.id}"${String(selected) === String(s.id) ? ' selected' : ''}>${esc(s.name)}${s.student_no ? ' · ' + esc(s.student_no) : ''}</option>`).join('')}`;
  const subjectOpts = (subjects, selected = '') => `<option value="">Choose a subject…</option>${subjects.map(x => `<option${x === selected ? ' selected' : ''}>${esc(x)}</option>`).join('')}`;
  const teacherOpts = selected => `<option value="">Unassigned</option>${teachers.map(t => `<option value="${t.id}"${+selected === t.id ? ' selected' : ''}>${esc(t.name)}</option>`).join('')}`;
  const tabs = [['students', '🧾 Admission'], ['classes', '🏫 Classes'], ['attendance', '📅 Register'], ['scores', '📊 SBA scores'], ['reports', '📄 Report cards'], ['announce', '📢 Notices'], ['school', '⚙️ School profile']];
  const selector = me.role === 'admin' ? `<form class="sm-school-pick" id="sm-school"><label>School<select name="institution">${(d.institutions || []).map(i => `<option value="${i.id}"${+i.id === iid ? ' selected' : ''}>${esc(i.name)}</option>`).join('')}</select></label></form>` : '';
  const stats = [['Learners', data.stats.students], ['Classes', data.stats.classes], ['Register entries', data.stats.attendance], ['SBA scores', data.stats.assessments], ['Report cards', data.stats.reports], ['Staff', data.stats.teachers]];

  let body = '';
  if (tab === 'students') {
    const s = data.students[0] || {};
    body = `<div class="school-grid">
      ${smCard('🧾', 'Learner admission', `<p class="xp-hint">V11 admission fields are saved to the JEKPE <b>users</b> collection. ${LOCAL ? 'Offline mode: the temporary password is shown once and saved in this browser only.' : 'A new learner gets a temporary password shown once and may be emailed by the server.'}</p>
      <form class="sm-form" id="student-form">
      <input type="hidden" name="id" id="st-id"><div class="sm-fields">
      ${smField('Full name', '<input name="name" id="st-name" maxlength="100" required placeholder="Ama Mensah">')}
      ${smField('Email address', '<input name="email" id="st-email" type="email" maxlength="254" required placeholder="ama@example.com">')}
      ${smField('Admission number', `<input name="student_no" id="st-no" maxlength="40" placeholder="${esc(inst.name || 'School')}/2026/001">`)}
      ${smField('Sex', '<select name="gender" id="st-gender"><option value="">Select…</option><option>Female</option><option>Male</option></select>')}
      ${smField('Date of birth', '<input name="date_of_birth" id="st-dob" type="date">')}
      ${smField('Phone', '<input name="phone" id="st-phone" inputmode="tel" maxlength="30" placeholder="0244123456">')}
      ${smField('Ghana Card ID', '<input name="ghana_card_id" id="st-ghana" maxlength="40" placeholder="GHA-123456789-1">')}
      ${smField('Guardian name', '<input name="guardian_name" id="st-guardian" maxlength="100">')}
      ${smField('Guardian sex', '<select name="guardian_sex" id="st-gsex"><option value="">Select…</option><option>Female</option><option>Male</option></select>')}
      ${smField('Class', `<input name="class_name" id="st-class" maxlength="80" list="sm-classes" placeholder="SHS1 General Science"><datalist id="sm-classes">${classes.map(c => `<option value="${esc(c.course_name)}">`).join('')}</datalist>`)}
      ${smField('Classroom', '<input name="classroom" id="st-room" maxlength="80" placeholder="SHS1A">')}
      ${smField('Community', '<input name="community_name" id="st-community" maxlength="80">')}
      ${smField('Digital address', '<input name="digital_address" id="st-digital" maxlength="100" placeholder="GA-123-4567">')}
      ${smField('Date admitted', '<input name="admission_date" id="st-admitted" type="date">')}
      ${smField('Programme / course', '<input name="programme" id="st-programme" maxlength="100" placeholder="General Science">')}
      ${smField('Year', '<input name="year" id="st-year" maxlength="40" placeholder="2026">')}
      ${smField('Home address', '<input name="address" id="st-address" maxlength="200">')}
      </div><label class="check"><input type="checkbox" name="notify" value="email" checked> Email temporary login details</label>
      <div class="sm-actions"><button class="primary-action" id="st-save">Save learner</button><button type="button" class="secondary-btn" id="st-clear">Clear form</button></div><div class="form-error" id="st-error"></div></form>`, `Stored in: users · ${students.length} learners`)}
      ${smCard('👥', 'Admission register', `<div class="sm-list">${students.map(s => `<article class="sm-record"><div class="sm-record-main"><b>${esc(s.name)}</b><small>${esc(s.student_no || 'No admission no.')} · ${esc(s.gender || '—')} · ${esc(s.class_name || s.programme || '—')}</small><small>${esc(s.email)} · ${esc(s.phone || 'No phone')}</small></div><div class="sm-record-side">${smPill(s.must_reset ? 'Awaiting first login' : 'Active', s.must_reset ? 'warn' : 'ok')}<button class="tool" data-edit-student="${s.id}">Edit</button></div></article>`).join('') || '<p class="empty-state compact">No learners admitted yet. Use the form to add the first one.</p>'}</div>`, `V11 admission table → users`)}
    </div>`;
  } else if (tab === 'classes') {
    body = `<div class="school-grid">
      ${smCard('🏫', 'Class & subjects', `<p class="xp-hint">V11 class level and subject setup is stored in the JEKPE <b>courses</b> collection. Subject buttons insert the V11 national subject names.</p>
      <form class="sm-form" id="class-form"><input type="hidden" name="id" id="cl-id"><div class="sm-fields">
      ${smField('Class name', '<input name="name" id="cl-name" maxlength="80" required placeholder="SHS1 General Science">')}
      ${smField('Class level', `<select name="level" id="cl-level">${V11_LEVELS.map(l => `<option${/^SHS1$/i.test(l) ? ' selected' : ''}>${l}</option>`).join('')}<option value="Tertiary">Tertiary</option></select>`)}
      ${smField('Programme / course', '<input name="programme" id="cl-programme" maxlength="100" placeholder="General Science">')}
      ${smField('Class teacher', `<select name="teacher_id" id="cl-teacher">${teacherOpts('')}</select>`)}
      ${smField('Room', '<input name="room" id="cl-room" maxlength="40" placeholder="SHS1A">')}
      ${smField('Term', '<select name="term" id="cl-term"><option>1</option><option>2</option><option>3</option></select>')}
      ${smField('Academic year', '<input name="academic_year" id="cl-year" maxlength="20" value="' + esc(new Date().getFullYear()) + '">')}
      </div>${smField('Subjects (comma separated)', '<textarea name="subjects" id="cl-subjects" rows="3" maxlength="1200" required placeholder="CORE MATHEMATICS, CORE ENGLISH, CORE SCIENCE"></textarea>')}
      <div class="chip-row" id="cl-suggest"><span>V11 subjects:</span>${v11Subjects('SHS1').slice(0, 14).map(x => `<button type="button" class="chip" data-subject="${esc(x)}">＋ ${esc(x)}</button>`).join('')}</div>
      <div class="sm-actions"><button class="primary-action">Save class</button><button type="button" class="secondary-btn" id="cl-clear">Clear form</button></div><div class="form-error" id="cl-error"></div></form>`, `Stored in: courses`)}
      ${smCard('🤝', 'Enrol learners', `<p class="xp-hint">Enrolment is stored in the JEKPE <b>members</b> collection and also joins the course community.</p>
      <form class="sm-form" id="enrol-form">${smField('Class', classOpts())}${smField('Term', '<select name="term"><option>1</option><option>2</option><option>3</option></select>')}${smField('Academic year', '<input name="academic_year" maxlength="20" value="' + esc(new Date().getFullYear()) + '">')}
      <div class="sm-checklist">${students.map(s => `<label><input type="checkbox" data-student-check value="${s.id}"> ${esc(s.name)}</label>`).join('') || '<p class="empty-state compact">Admit learners first.</p>'}</div>
      <button class="primary-action">Enrol selected learners</button><div class="form-error" id="en-error"></div></form>`, `Stored in: members · ${enrollments.length} links`)}
    </div>
    ${smCard('📚', 'Classes in this school', `<div class="sm-class-grid">${classes.map(c => `<article class="sm-class"><header><h3>${esc(c.course_name)}</h3>${smPill(c.level || inst.type || 'Class')}</header><p>${esc(c.teacher_name || 'No teacher assigned')} · ${esc(c.term || '—')} · ${esc(c.academic_year || '—')}</p><div class="mini-row">${(c.subjects || []).map(x => smPill(x)).join('')}</div><div class="sm-actions"><button class="tool" data-edit-class="${c.id}">Edit</button><span class="sm-count">${enrollments.filter(m => +m.course_id === +c.id).length} learners</span></div></article>`).join('') || '<p class="empty-state compact">No classes created yet.</p>'}</div>`, 'V11 class settings → courses')}`;
  } else if (tab === 'attendance') {
    body = `<div class="school-grid">
      ${smCard('📅', 'Daily register', `<p class="xp-hint">Marks are saved to the JEKPE <b>attempts</b> collection as ${LOCAL ? 'browser-verified' : 'server-verified'} attendance records. Each learner/date/subject pair is updated in place.</p>
      <form class="sm-form" id="att-form"><div class="sm-fields">
      ${smField('Date', '<input name="date" type="date" id="att-date" value="' + new Date().toISOString().slice(0, 10) + '" required>')}
      ${smField('Class', `<select name="class_id" id="att-class">${classOpts()}</select>`)}
      ${smField('Subject', `<select name="subject" id="att-subject">${subjectOpts(V11_SUBJECTS.shs)}</select>`)}
      ${smField('Term', '<select name="term" id="att-term"><option>1</option><option>2</option><option>3</option></select>')}
      ${smField('Week (1–20)', '<input name="week" id="att-week" type="number" min="1" max="20" value="1">')}
      </div><div class="table-wrap"><table class="admin-table sm-mark-table"><thead><tr><th>Learner</th><th>Status</th><th>Remark</th></tr></thead><tbody>${students.map(s => `<tr><td><b>${esc(s.name)}</b><small>${esc(s.student_no || '')}</small></td><td><select name="status:${s.id}"><option>Present</option><option>Absent</option><option>Late</option><option>Excused</option></select></td><td><input name="remark:${s.id}" maxlength="200" placeholder="Optional"></td></tr>`).join('') || '<tr><td colspan="3">No learners yet.</td></tr>'}</tbody></table></div>
      <button class="primary-action">Save register</button><div class="form-error" id="att-error"></div></form>`, 'V11 register → attempts (kind: attendance)')}
      ${smCard('🗂', 'Recent register entries', `<div class="sm-list">${attendance.slice(0, 30).map(a => `<article class="sm-record"><div class="sm-record-main"><b>${esc(studentName(a.student_id))}</b><small>${esc(a.date)} · ${esc(a.subject)} · ${esc(a.class_name || className(a.class_id))}</small></div><div class="sm-record-side">${smPill(a.status, a.status === 'Present' ? 'ok' : a.status === 'Absent' ? 'bad' : 'warn')}<small>W${esc(a.week)} · T${esc(a.term)}</small></div></article>`).join('') || '<p class="empty-state compact">No register entries yet.</p>'}</div>`, `${attendance.length} records`)}
    </div>`;
  } else if (tab === 'scores') {
    body = `<div class="school-grid">
      ${smCard('📊', 'School-based assessment', `<p class="xp-hint">V11 Test 1–4 (25 marks each) and Exam (100 marks) are combined as <b>50% A + 50% B</b> ${LOCAL ? 'in this browser' : 'on the server'} and stored in <b>attempts</b>.</p>
      <form class="sm-form" id="sba-form"><div class="sm-fields">
      ${smField('Learner', studentOpts())}${smField('Class', classOpts())}
      ${smField('Subject', `<select name="subject" id="sba-subject">${subjectOpts(v11Subjects('SHS1'))}</select>`)}
      ${smField('Term', '<select name="term" id="sba-term"><option>1</option><option>2</option><option>3</option></select>')}
      ${smField('Week (1–20)', '<input name="week" id="sba-week" type="number" min="1" max="20" value="1">')}
      ${smField('Assessment type', '<select name="type"><option>SBA</option><option>Class test</option><option>Practical</option><option>Mid-term</option></select>')}
      ${smField('Title', '<input name="title" maxlength="100" placeholder="e.g. Week 3 algebra test">')}
      ${smField('Test 1 / 25', '<input name="test1" type="number" min="0" max="25" value="0">')}
      ${smField('Test 2 / 25', '<input name="test2" type="number" min="0" max="25" value="0">')}
      ${smField('Test 3 / 25', '<input name="test3" type="number" min="0" max="25" value="0">')}
      ${smField('Test 4 / 25', '<input name="test4" type="number" min="0" max="25" value="0">')}
      ${smField('Exam / 100', '<input name="exam" type="number" min="0" max="100" value="0">')}
      ${smField('Position', '<input name="position" maxlength="30" placeholder="e.g. 3rd">')}
      ${smField('Remark', '<input name="remark" maxlength="240">')}
      </div><button class="primary-action">Save SBA record</button><div class="form-error" id="sba-error"></div></form>`, 'Stored in: attempts (kind: assessment)')}
      ${smCard('🏆', 'Recent scores', `<div class="sm-list">${assessments.slice(0, 30).map(a => `<article class="sm-record"><div class="sm-record-main"><b>${esc(studentName(a.student_id))}</b><small>${esc(a.subject)} · ${esc(a.class_name || className(a.class_id))} · ${esc(a.type || 'SBA')} · W${esc(a.week)}</small></div><div class="sm-record-side"><b class="sm-score">${esc(a.percent ?? a.score)}%</b>${smPill(a.grade || '—', a.grade === 'A' || a.grade === 'B' ? 'ok' : a.grade === 'F' ? 'bad' : '')}</div></article>`).join('') || '<p class="empty-state compact">No SBA scores recorded yet.</p>'}</div>`, `${assessments.length} scores`)}
    </div>`;
  } else if (tab === 'reports') {
    body = `<div class="school-grid">
      ${smCard('📄', 'Build a report card', `<p class="xp-hint">Subject rows below are taken from the selected class. Results are stored as JEKPE <b>certificates</b> and the learner is notified.</p>
      <form class="sm-form" id="report-form"><div class="sm-fields">
      ${smField('Learner', studentOpts())}${smField('Class', `<select name="class_id" id="rep-class">${classOpts()}</select>`)}
      ${smField('Term', '<select name="term"><option>1</option><option>2</option><option>3</option></select>')}
      ${smField('Academic year', '<input name="academic_year" maxlength="20" value="' + esc(new Date().getFullYear()) + '">')}
      ${smField('Position', '<input name="position" maxlength="30" placeholder="e.g. 2nd">')}
      ${smField('Class teacher remark', '<input name="remark" maxlength="400">')}
      </div><div class="sm-subject-rows" id="rep-rows"></div><button class="primary-action">Save report card</button><div class="form-error" id="rep-error"></div></form>`, 'V11 summary + report card → certificates')}
      ${smCard('🎓', 'Issued report cards', `<div class="sm-list">${reports.slice(0, 30).map(r => `<article class="sm-record"><div class="sm-record-main"><b>${esc(studentName(r.user_id))}</b><small>${esc(r.title)} · ${esc(r.class_name || r.course)}</small><small>Code ${esc(r.code)} · ${esc(r.issued_at)}</small></div><div class="sm-record-side"><b class="sm-score">${esc(r.score)}%</b>${smPill(r.grade || '—', r.grade === 'A' || r.grade === 'B' ? 'ok' : '')}</div></article>`).join('') || '<p class="empty-state compact">No report cards saved yet.</p>'}</div>`, `${reports.length} report cards`)}
    </div>`;
  } else if (tab === 'announce') {
    body = `<div class="school-grid">
      ${smCard('📢', 'School notice', `<p class="xp-hint">Notices are delivered through JEKPE notifications and stored in the <b>notes</b> collection.</p>
      <form class="sm-form" id="notice-form">${smField('Title', '<input name="title" id="no-title" maxlength="80" required placeholder="e.g. Mock exams">')}${smField('Message', '<textarea name="message" id="no-msg" rows="4" maxlength="240" required placeholder="Share the details with the whole school…"></textarea>')}<button class="primary-action">Send to school</button><div class="form-error" id="no-error"></div></form>`, `Audience: ${students.length} learners + ${teachers.length} staff`)}
      ${smCard('🔔', 'Recent notices', `<div class="sm-list">${notices.map(n => `<article class="sm-record"><div class="sm-record-main"><b>${esc(n.message)}</b><small>${esc(n.created_at)}</small></div><div class="sm-record-side">${smPill('Sent', 'ok')}</div></article>`).join('') || '<p class="empty-state compact">No notices sent from this console yet.</p>'}</div>`, 'Stored in: notes')}
    </div>`;
  } else {
    body = `<div class="school-grid">
      ${smCard('⚙️', 'School information', `<p class="xp-hint">These fields extend the JEKPE <b>institutions</b> collection with V11 school settings.</p>
      <form class="sm-form" id="profile-form"><div class="sm-fields">
      ${smField('School name', `<input name="name" id="pf-name" maxlength="120" value="${esc(inst.name || '')}" required>`)}
      ${smField('Region', `<input name="region" maxlength="60" value="${esc(inst.region || '')}">`)}
      ${smField('Address', `<input name="address" maxlength="200" value="${esc(inst.address || '')}">`)}
      ${smField('District', `<input name="district" maxlength="80" value="${esc(inst.district || '')}">`)}
      ${smField('Circuit', `<input name="circuit" maxlength="80" value="${esc(inst.circuit || '')}">`)}
      ${smField('Community', `<input name="community" maxlength="80" value="${esc(inst.community || '')}">`)}
      ${smField('Digital address', `<input name="digital_address" maxlength="100" value="${esc(inst.digital_address || '')}">`)}
      ${smField('Phone', `<input name="phone" maxlength="30" value="${esc(inst.phone || '')}">`)}
      ${smField('Email', `<input name="email" type="email" maxlength="254" value="${esc(inst.email || '')}">`)}
      ${smField('Headmaster / headmistress', `<input name="headmaster" maxlength="100" value="${esc(inst.headmaster || '')}">`)}
      ${smField('Pass mark', `<input name="pass_mark" type="number" min="0" max="100" value="${esc(inst.pass_mark || 50)}">`)}
      </div><button class="primary-action">Save school settings</button><div class="form-error" id="pf-error"></div></form>`, `Join code: ${esc(inst.code || '—')}`)}
      ${smCard('🗺', 'How the V11 data maps', `<div class="sm-map">
      <p><b>Admission table</b> → users · name, sex, admission number, date of birth, Ghana Card, guardian, class, community, digital address, phone, admission date.</p>
      <p><b>Class settings</b> → courses · level, course, term, subjects, class teacher and classroom.</p>
      <p><b>Register</b> → attempts · one ${LOCAL ? 'browser-verified' : 'server-verified'} record per learner/date/subject.</p>
      <p><b>SBA</b> → attempts · Test 1–4, exam, 50/50 total, position, grade and remarks.</p>
      <p><b>Summary / report card</b> → certificates · subject scores, average, position and teacher comment.</p>
      <p><b>Notices</b> → notes · sent through JEKPE notifications.</p>
      </div>`, 'Existing JEKPE tables only')}
    </div>`;
  }

  shell(`<main class="page-container school-manage-page"><section class="page-intro"><p class="eyebrow">${esc(inst.name || 'SCHOOL RECORDS')}</p><h1>📋 School records</h1><p>Enter V11 learner data in friendly cards. ${LOCAL ? 'Offline mode: values are validated and saved in this browser only. Run start-windows.bat (or node server.js) for shared server storage.' : 'Every value is validated by the JEKPE server and saved in the existing database.'}</p></section>${fl()}
  ${selector}<section class="stats-grid sm-stats">${stats.map(([label, n]) => `<article class="stat-card"><span class="stat-number">${esc(n)}</span><span class="stat-label">${esc(label)}</span></article>`).join('')}</section>
  <nav class="tabs sm-tabs">${tabs.map(([k, label]) => `<a class="${tab === k ? 'on' : ''}" href="${smHref(k)}">${label}</a>`).join('')}</nav>${body}</main>`);

  const reload = async (msg) => { try { await loadState(); } catch {} flash('success', msg); schoolManage(D()); };
  const fail = (id, e) => { const box = $(id); if (box) box.textContent = e.message || 'Could not save.'; smToast(e.message || 'Could not save.'); };
  if ($('#sm-school')) $('#sm-school').onchange = e => { localStorage.setItem('jekpe_school_iid', e.target.value); go('/school/manage?tab=' + tab + '&institution=' + encodeURIComponent(e.target.value)); };

  /* Learners */
  if ($('#student-form')) {
    const setStudent = s => { $('#st-id').value = s.id || ''; ['name', 'email', 'student_no', 'gender', 'date_of_birth', 'phone', 'ghana_card_id', 'guardian_name', 'guardian_sex', 'class_name', 'classroom', 'community_name', 'digital_address', 'admission_date', 'programme', 'year', 'address'].forEach((k, i) => { const el = [$('#st-name'), $('#st-email'), $('#st-no'), $('#st-gender'), $('#st-dob'), $('#st-phone'), $('#st-ghana'), $('#st-guardian'), $('#st-gsex'), $('#st-class'), $('#st-room'), $('#st-community'), $('#st-digital'), $('#st-admitted'), $('#st-programme'), $('#st-year'), $('#st-address')][i]; if (el) el.value = s[k] || ''; }); $('#st-save').textContent = 'Update learner'; $('#st-name').scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    document.querySelectorAll('[data-edit-student]').forEach(b => b.onclick = () => setStudent(students.find(s => s.id === +b.dataset.editStudent) || {}));
    $('#st-clear').onclick = () => { $('#student-form').reset(); $('#st-id').value = ''; $('#st-save').textContent = 'Save learner'; };
    $('#student-form').onsubmit = async e => { e.preventDefault(); const v = vals(e.target); delete v.notify; v.notify = { email: !!e.target.querySelector('[name="notify"]').checked, sms: false }; v.institution_id = iid;
      try { const r = await api('/api/school/student', v); await reload(r.password ? `${v.name} saved. Temporary password: ${r.password}` : `${v.name} updated.`); } catch (err) { fail('#st-error', err); } };
  }
  /* Classes */
  if ($('#class-form')) {
    const suggest = () => { const box = $('#cl-suggest'); if (box) box.innerHTML = '<span>V11 subjects:</span>' + v11Subjects($('#cl-level').value).map(x => `<button type="button" class="chip" data-subject="${esc(x)}">＋ ${esc(x)}</button>`).join(''); document.querySelectorAll('[data-subject]').forEach(b => b.onclick = () => { const t = $('#cl-subjects'), cur = t.value.split(',').map(x => x.trim()).filter(Boolean); if (!cur.includes(b.dataset.subject)) cur.push(b.dataset.subject); t.value = cur.join(', '); }); };
    suggest(); $('#cl-level').onchange = suggest; document.querySelectorAll('[data-subject]').forEach(b => b.onclick = () => { const t = $('#cl-subjects'), cur = t.value.split(',').map(x => x.trim()).filter(Boolean); if (!cur.includes(b.dataset.subject)) cur.push(b.dataset.subject); t.value = cur.join(', '); });
    document.querySelectorAll('[data-edit-class]').forEach(b => b.onclick = () => { const c = classes.find(x => x.id === +b.dataset.editClass) || {}; $('#cl-id').value = c.id || ''; $('#cl-name').value = c.course_name || ''; $('#cl-level').value = c.level || 'SHS1'; $('#cl-programme').value = c.programme || ''; $('#cl-teacher').value = c.teacher_id || ''; $('#cl-room').value = c.room || ''; $('#cl-term').value = c.term || '1'; $('#cl-year').value = c.academic_year || new Date().getFullYear(); $('#cl-subjects').value = (c.subjects || []).join(', '); $('#cl-name').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
    $('#cl-clear').onclick = () => { $('#class-form').reset(); $('#cl-id').value = ''; };
    $('#class-form').onsubmit = async e => { e.preventDefault(); const v = vals(e.target); v.institution_id = iid; v.subjects = String(v.subjects || '').split(',').map(x => x.trim()).filter(Boolean);
      try { await api('/api/school/class', v); await reload('Class saved.'); } catch (err) { fail('#cl-error', err); } };
    $('#enrol-form').onsubmit = async e => { e.preventDefault(); const v = vals(e.target), ids = [...document.querySelectorAll('[data-student-check]:checked')].map(x => +x.value); if (!v.class_id || !ids.length) return fail('#en-error', new Error('Choose a class and at least one learner.'));
      try { const r = await api('/api/school/enroll', { institution_id: iid, class_id: +v.class_id, student_ids: ids, term: v.term, academic_year: v.academic_year }); await reload(`${r.enrolled} learners enrolled.`); } catch (err) { fail('#en-error', err); } };
  }
  /* Register */
  if ($('#att-form')) {
    const fillSubjects = () => { const c = classes.find(x => +x.id === +$('#att-class').value), list = (c && c.subjects && c.subjects.length ? c.subjects : v11Subjects('SHS1')); $('#att-subject').innerHTML = subjectOpts(list); };
    $('#att-class').onchange = fillSubjects; fillSubjects();
    $('#att-form').onsubmit = async e => { e.preventDefault(); const f = e.target, v = vals(f), records = students.map(s => ({ student_id: s.id, status: v['status:' + s.id] || 'Present', remark: v['remark:' + s.id] || '' })); if (!v.class_id || !v.subject) return fail('#att-error', new Error('Choose a class and subject first.'));
      try { const r = await api('/api/school/attendance', { institution_id: iid, class_id: +v.class_id, subject: v.subject, date: v.date, term: v.term, week: +v.week, records }); await reload(`Register saved for ${r.saved} learners.`); } catch (err) { fail('#att-error', err); } };
  }
  /* SBA */
  if ($('#sba-form')) {
    const fillSba = () => { const c = classes.find(x => +x.id === +$('#sba-form [name="class_id"]').value), list = (c && c.subjects && c.subjects.length ? c.subjects : v11Subjects('SHS1')); $('#sba-subject').innerHTML = subjectOpts(list); };
    $('#sba-form [name="class_id"]').onchange = fillSba; fillSba();
    $('#sba-form').onsubmit = async e => { e.preventDefault(); const v = vals(e.target); if (!v.student_id || !v.class_id) return fail('#sba-error', new Error('Choose a learner and a class.'));
      try { await api('/api/school/assessment', { ...v, institution_id: iid, student_id: +v.student_id, class_id: +v.class_id, week: +v.week }); await reload('SBA record saved.'); } catch (err) { fail('#sba-error', err); } };
  }
  /* Report cards */
  if ($('#report-form')) {
    const fillReport = () => { const c = classes.find(x => +x.id === +$('#rep-class').value), subs = (c && c.subjects && c.subjects.length ? c.subjects : v11Subjects('SHS1')); $('#rep-rows').innerHTML = `<h3>Subject scores</h3>${subs.map(s => `<div class="sm-subject-row"><label><span>${esc(s)}</span><input name="subject" type="hidden" value="${esc(s)}"></label><input name="score" type="number" min="0" max="100" placeholder="Score"><input name="total" type="number" min="1" max="100" value="100"><input name="remark" maxlength="160" placeholder="Remark"></div>`).join('')}`; };
    $('#rep-class').onchange = fillReport; fillReport();
    $('#report-form').onsubmit = async e => { e.preventDefault(); const v = vals(e.target), rows = [...$('#rep-rows').querySelectorAll('.sm-subject-row')].map(r => ({ subject: r.querySelector('[name="subject"]').value, score: +r.querySelector('[name="score"]').value || 0, total: +r.querySelector('[name="total"]').value || 100, remark: r.querySelector('[name="remark"]').value })).filter(x => x.subject && (x.score || x.remark));
      if (!v.student_id || !v.class_id) return fail('#rep-error', new Error('Choose a learner and a class.')); if (!rows.length) return fail('#rep-error', new Error('Enter at least one subject score.'));
      try { await api('/api/school/report', { ...v, institution_id: iid, student_id: +v.student_id, class_id: +v.class_id, subjects: rows }); await reload('Report card saved.'); } catch (err) { fail('#rep-error', err); } };
  }
  /* Notices and school profile */
  if ($('#notice-form')) $('#notice-form').onsubmit = async e => { e.preventDefault(); const v = vals(e.target); try { const r = await api('/api/announce', { scope: 'institution', target: iid, title: v.title, message: v.message }); await reload(`Notice sent to ${r.sent} people.`); } catch (err) { fail('#no-error', err); } };
  if ($('#profile-form')) $('#profile-form').onsubmit = async e => { e.preventDefault(); const v = vals(e.target); v.institution_id = iid; try { await api('/api/school/profile', v); await reload('School settings saved.'); } catch (err) { fail('#pf-error', err); } };
}
