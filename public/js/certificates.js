/* JEKPE · Certificates: my certificates, issuing (teachers / school admins / admins), printable certificate,
   public verification page, and certified exams (timed and graded on the server, so scores cannot be faked). */
const CERT_KICKER = { completion: 'Certificate of Completion', excellence: 'Certificate of Excellence', participation: 'Certificate of Participation', exam: 'Certificate of Achievement', custom: 'Certificate of Achievement' };
const CERT_TEXT = { completion: 'for successfully completing', excellence: 'in recognition of outstanding performance in', participation: 'for active participation in', exam: 'for passing the certified exam', custom: 'in recognition of' };
const isStaff = role => ['teacher', 'school_admin', 'admin'].includes(role);
const verifyUrl = c => ((typeof location.href === 'string' ? location.href : '').split('#')[0] || '') + '#/verify/' + c.code;
const certCard = c => `<a class="cert-card${c.revoked ? ' revoked' : ''}" href="#/certificate/${c.id}"><span class="cert-ico">🎓</span><div><h3>${esc(c.title)}</h3><p>${esc(c.course || c.institution || '')}</p><small>${esc(c.issuer_name)} · ${esc(String(c.issued_at).slice(0, 10))}${c.score != null ? ' · ' + c.score + '%' : ''}${c.revoked ? ' · REVOKED' : ''}</small></div></a>`;

function certificates(d) {
  const me = d.users.find(x => x.id === uid()), by = (a, b) => String(b.issued_at).localeCompare(String(a.issued_at));
  const mine = d.certificates.filter(c => c.user_id === uid()).sort(by), issued = d.certificates.filter(c => c.issuer_id === uid() && c.user_id !== uid()).sort(by);
  shell(`<main class="page-container"><section class="page-intro"><p class="eyebrow">RECOGNITION</p><h1>🎓 Certificates</h1><p>Certificates from your teachers, your school and certified exams. Anyone can check one is genuine using its verification code.</p></section>${fl()}
  ${isStaff(me.role) ? '<p style="margin-bottom:16px"><a class="primary-btn" href="#/certificates/issue" style="text-decoration:none">＋ Issue certificates</a></p>' : ''}
  <section class="course-section"><div class="section-title-row"><div><h2>My certificates</h2><p>${mine.length} earned</p></div></div>${mine.length ? `<div class="cert-grid">${mine.map(certCard).join('')}</div>` : '<div class="empty-state"><span>🎓</span><h3>No certificates yet</h3><p>Pass a certified exam or earn recognition from your teachers.</p><a class="chat-link" href="#/practice">Go to Practice →</a></div>'}</section>
  ${issued.length ? `<section class="course-section"><div class="section-title-row"><div><h2>Issued by me</h2><p>${issued.length} certificate${issued.length > 1 ? 's' : ''}</p></div></div><div class="cert-grid">${issued.slice(0, 30).map(certCard).join('')}</div></section>` : ''}</main>`);
}
function issueCert(d) {
  const me = d.users.find(x => x.id === uid()); if (!me || !isStaff(me.role)) { flash('error', 'Only teachers, lecturers and administrators can issue certificates.'); return go('/certificates'); }
  const mineC = new Set(d.members.filter(m => m.user_id === uid()).map(m => m.course_id)), courses = (me.role === 'admin' ? d.courses : d.courses.filter(c => mineC.has(c.id))).sort(byName), inst = me.role === 'school_admin';
  shell(`<main class="page-container"><a class="back-link" href="#/certificates">← Certificates</a><section class="page-intro"><p class="eyebrow">RECOGNISE LEARNERS</p><h1>Issue certificates</h1><p>${me.role === 'teacher' ? 'You can issue to members of the courses you belong to.' : me.role === 'school_admin' ? 'You can issue to members of your institution.' : 'You can issue to any learner.'}</p></section>${fl()}
  <form class="project-panel project-form" id="ic"><label>Choose learners from<select id="src">${inst ? '<option value="inst">Everyone in my institution</option>' : ''}${courses.map(c => `<option value="${c.id}">${esc(c.course_name)}</option>`).join('')}</select></label>
  <div class="inline-fields"><button type="button" class="tool" id="sa2">Select all</button><button type="button" class="tool" id="sn">Select none</button></div><div id="rl" class="recipient-list"></div>
  <label>Certificate title<input id="ct" maxlength="120" placeholder="e.g. Core Mathematics — Term 1 Completion" required></label>
  <div class="inline-fields"><label>Type<select id="cy"><option value="completion">Completion</option><option value="excellence">Excellence</option><option value="participation">Participation</option><option value="custom">Other achievement</option></select></label><label>Course / subject<input id="cc2" maxlength="120"></label></div>
  <label>Remarks <span>(optional)</span><input id="cr" maxlength="240" placeholder="A short personal note"></label><button class="primary-action">Issue certificates</button></form></main>`);
  const draw = () => {
    const v = $('#src').value, users = v === 'inst' ? (me.institution_id ? d.users.filter(u => u.institution_id === me.institution_id && u.id !== uid() && u.role !== 'school_admin') : []) : d.members.filter(m => m.course_id === +v && m.user_id !== uid()).map(m => d.users.find(u => u.id === m.user_id)).filter(Boolean);
    $('#rl').innerHTML = users.length ? users.sort((a, b) => a.name.localeCompare(b.name)).map(u => `<label class="check"><input type="checkbox" class="rc" value="${u.id}" checked> ${esc(u.name)} <small>${esc(u.programme)}</small></label>`).join('') : '<p class="xp-hint">No learners in this list yet.</p>';
    const c = courses.find(x => x.id === +v); $('#cc2').value = c ? c.course_name : '';
  };
  $('#src').onchange = draw; draw();
  const all = on => document.querySelectorAll('.rc').forEach(x => { x.checked = on; }); $('#sa2').onclick = () => all(true); $('#sn').onclick = () => all(false);
  $('#ic').onsubmit = async e => {
    e.preventDefault(); const ids = [...document.querySelectorAll('.rc')].filter(x => x.checked).map(x => +x.value);
    try { const j = await api('/api/certificates/issue', { user_ids: ids, title: $('#ct').value, type: $('#cy').value, course: $('#cc2').value, remarks: $('#cr').value }); await loadState(); flash('success', `Issued ${j.issued} certificate${j.issued !== 1 ? 's' : ''}${j.skipped ? ` (${j.skipped} skipped — not allowed)` : ''}. Learners were notified.`); go('/certificates'); }
    catch (err) { flash('error', err.message); issueCert(D()); }
  };
}
function certificateView(d, id) {
  const c = d.certificates.find(x => String(x.id) === String(id)), u = c && d.users.find(x => x.id === c.user_id);
  if (!c || !u) { flash('error', 'Certificate not found.'); return go('/certificates'); }
  const canRevoke = !c.revoked && (c.issuer_id === uid() || (d.users.find(x => x.id === uid()) || {}).role === 'admin');
  shell(`<main class="page-container cert-wrap"><a class="back-link no-print" href="#/certificates">← Certificates</a>${fl()}
  <div class="cert${c.revoked ? ' revoked' : ''}"><div class="cert-border"><div class="cert-logo"><span class="mini-logo">J</span> JEKPE</div><p class="cert-kicker">${CERT_KICKER[c.type] || CERT_KICKER.custom}</p><p>This certificate is proudly presented to</p><h1 class="cert-name">${esc(u.name)}</h1>
  <p>${CERT_TEXT[c.type] || CERT_TEXT.custom}</p><h2 class="cert-title">${esc(c.title)}</h2><p class="cert-sub">${esc(c.course || '')}${c.score != null ? ` · Score ${c.score}%` : ''}</p>${c.remarks ? `<p class="cert-remarks">“${esc(c.remarks)}”</p>` : ''}
  <div class="cert-foot"><div><b>${esc(c.issuer_name)}</b><small>${esc(roleLabel(c.issuer_role))} · ${esc(c.institution || '')}</small></div><div class="cert-seal">🎓</div><div><b>${esc(String(c.issued_at).slice(0, 10))}</b><small>Date issued</small></div></div>
  <p class="cert-code">Verification code <b>${esc(c.code)}</b> · verify at ${esc(verifyUrl(c))}</p></div></div>
  <div class="cert-actions no-print"><button class="primary-btn" id="pr">🖨 Print / Save as PDF</button><button class="secondary-btn" id="cp">Copy verification link</button>${canRevoke ? '<button class="secondary-btn" id="rv">Revoke</button>' : ''}</div></main>`);
  $('#pr').onclick = () => window.print();
  $('#cp').onclick = () => { navigator.clipboard && navigator.clipboard.writeText(verifyUrl(c)); toast('Verification link copied'); };
  if ($('#rv')) $('#rv').onclick = async () => { if (!confirm('Revoke this certificate? It will no longer verify.')) return; try { await api('/api/certificates/revoke', { id: c.id }); await loadState(); flash('success', 'Certificate revoked.'); } catch (e) { flash('error', e.message); } certificateView(D(), id); };
}
async function verifyPage(code) {
  document.body.className = ''; app.innerHTML = '<main class="signup-container"><section class="signup-card"><p>Checking certificate…</p></section></main>'; let r;
  try { r = await api('/api/verify?code=' + encodeURIComponent(code), null, 'GET'); } catch { r = null; }
  document.body.className = '';
  app.innerHTML = `<main class="signup-container"><header class="brand"><div class="logo">J</div><h1>JEKPE</h1><p>Certificate verification</p></header><section class="signup-card verify-card">
  ${!r ? '<h2>Verification unavailable</h2><p>This page needs the JEKPE server. Please try again later.</p>' : r.valid ? `<div class="verify-ok">✔ Valid certificate</div><h2>${esc(r.name)}</h2><p>${esc(CERT_KICKER[r.type] || 'Certificate')}</p><h3>${esc(r.title)}</h3><p>${esc(r.course || '')}${r.score != null ? ' · Score ' + r.score + '%' : ''}</p><p class="xp-hint">Issued by <b>${esc(r.issuer_name)}</b> (${esc(roleLabel(r.issuer_role))}), ${esc(r.institution || '')} on ${esc(String(r.issued_at).slice(0, 10))}</p><p class="xp-hint">Code ${esc(r.code)}</p>`
    : r.revoked ? '<div class="verify-bad">✖ This certificate has been revoked</div><p>Please contact the issuing institution.</p>' : `<div class="verify-bad">✖ Not found</div><p>No certificate matches the code <b>${esc(code)}</b>. Check the code and try again.</p>`}
  <p class="login-link"><a href="#/login">Go to JEKPE</a></p></section><footer>${FOOT}</footer></main>`;
}
/* Certified exam: questions arrive WITHOUT answers; the server times and grades the attempt. */
async function certExam(d, z) {
  let s; try { s = await api('/api/exam/start', { quiz_id: z.id }); } catch (e) { flash('error', e.message); return go('/practice/' + z.id); }
  const Q = s.questions, ans = {}, end = Date.now() + s.minutes * 60000; let i = 0, done = false;
  const tick = () => { const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)), el = $('#tm'); if (el) { el.textContent = '⏱ ' + mmss(left); el.classList.toggle('low', left <= 60); } if (left <= 0) finish(true); };
  const draw = () => {
    const q = Q[i];
    shell(`<main class="page-container quiz-page"><section class="quiz-card"><div class="exam-bar"><b>🎓 ${esc(s.title)}</b><span class="timer" id="tm">⏱ --:--</span></div><p class="xp-hint">Certified exam · pass mark ${s.pass}% · the server times and grades this attempt</p>
    <div class="palette">${Q.map((x, k) => `<button class="pal${k === i ? ' cur' : ''}${ans[x.i] !== undefined ? ' done' : ''}" data-g="${k}">${k + 1}</button>`).join('')}</div>
    <h2>${i + 1}. ${esc(q.q)}</h2><div class="opt-list">${q.opts.map((o, k) => `<button class="opt${ans[q.i] === k ? ' picked' : ''}" data-k="${k}"><b>${'ABCD'[k]}</b>${esc(o)}</button>`).join('')}</div>
    <div class="exam-nav"><button class="secondary-btn" id="pv"${i ? '' : ' disabled'}>← Previous</button>${i + 1 < Q.length ? '<button class="primary-btn" id="nx">Next →</button>' : ''}<button class="primary-btn submit" id="sub">Submit exam</button></div></section></main>`);
    document.querySelectorAll('.opt').forEach(b => b.onclick = () => { ans[q.i] = +b.dataset.k; draw(); });
    document.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { i = +b.dataset.g; draw(); });
    $('#pv').onclick = () => { i--; draw(); }; if ($('#nx')) $('#nx').onclick = () => { i++; draw(); };
    $('#sub').onclick = () => { const n = Q.filter(x => ans[x.i] === undefined).length; if (!n || confirm(`${n} unanswered. Submit anyway?`)) finish(false); };
    tick();
  };
  const finish = async auto => {
    if (done) return; done = true; clearInterval(window.__examTimer); let r;
    try { r = await api('/api/exam/submit', { token: s.token, answers: ans }); } catch (e) { flash('error', e.message); return go('/practice/' + z.id); }
    await loadState();
    shell(`<main class="page-container quiz-page"><section class="quiz-card result"><div class="score-ring" style="--p:${r.pct}"><b>${r.pct}%</b></div>
    <h2>${r.late ? '⏰ Time ran out — this attempt does not count' : r.passed ? '🎉 You passed!' : 'Not passed this time'}</h2><p class="xp-hint">${r.score} of ${r.total} correct · pass mark ${r.pass}% · time used ${mmss(r.secs)}${auto ? ' · submitted automatically' : ''}</p>
    ${r.certificate ? `<p><a class="lp-btn big" href="#/certificate/${r.certificate}">🎓 View your certificate</a></p>` : '<p class="xp-hint">You can try again (up to 3 attempts per day).</p>'}<h3>Review</h3>
    ${r.review.map((x, k) => `<div class="fb ${x.yours === x.correct ? 'good' : 'bad'}"><strong>${k + 1}. ${esc(x.q)}</strong><br>Your answer: ${x.yours === null ? '<em>not answered</em>' : esc(x.opts[x.yours])}${x.yours === x.correct ? '' : '<br>Correct: ' + esc(x.opts[x.correct])}${x.why ? '<br><em>' + esc(x.why) + '</em>' : ''}</div>`).join('')}
    <div class="hero-cta" style="margin-top:18px"><a class="secondary-btn" href="#/practice" style="text-decoration:none">All quizzes</a></div></section></main>`);
  };
  draw(); window.__examTimer = setInterval(tick, 500);
}
