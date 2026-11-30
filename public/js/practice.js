/* JEKPE · Practice & assessments: quiz bank, builder, player, results */
const Q = (q, opts, a, why, topic) => topic ? { q, opts, a, why, topic } : { q, opts, a, why };
const BUILTIN = [
  { id: 'b1', course_id: null, title: 'Algebra Warm-up', desc: 'Quick basics to sharpen your maths.', created_by: null, questions: [
    Q('Solve: 2x + 6 = 14', ['x = 2', 'x = 4', 'x = 6', 'x = 10'], 1, 'Subtract 6 to get 2x = 8, then divide by 2.'),
    Q('What is (a + b)²?', ['a² + b²', 'a² + 2ab + b²', '2a + 2b', 'a² − b²'], 1, 'Expand (a+b)(a+b) = a² + 2ab + b².'),
    Q('Simplify: 3x + 2x', ['5x', '6x', '5x²', 'x⁵'], 0, 'Like terms add: 3 + 2 = 5.'),
    Q('If y = 3x − 1 and x = 4, what is y?', ['9', '11', '12', '13'], 1, '3(4) − 1 = 11.')] },
  { id: 'b2', course_id: null, minutes: 3, title: 'Intro to Programming', desc: 'Core ideas every beginner should know.', created_by: null, questions: [
    Q('What does a loop do?', ['Stores data', 'Repeats instructions', 'Draws a page', 'Deletes files'], 1, 'Loops repeat a block of code.'),
    Q('Which is a valid variable name in most languages?', ['2score', 'my-score', 'my_score', 'my score'], 2, 'Names cannot start with a digit or contain spaces/hyphens.'),
    Q('What does HTML stand for?', ['HyperText Markup Language', 'High Transfer Mode Link', 'Home Tool Markup Language', 'Hyper Tabular Machine Logic'], 0, 'HTML structures web pages.'),
    Q('Which data type stores true/false?', ['String', 'Integer', 'Boolean', 'Array'], 2, 'Booleans hold true or false.')] }
];
const allQuizzes = d => BUILTIN.concat(d.quizzes);
const findQuiz = (d, id) => allQuizzes(d).find(z => String(z.id) === String(id));
const pctOf = a => Math.round(a.score / a.total * 100);

function practice(d) {
  const my = d.members.filter(m => m.user_id === uid()).map(m => m.course_id);
  const list = allQuizzes(d).filter(z => !z.course_id || my.includes(z.course_id) || z.created_by === uid());
  const mine = d.attempts.filter(x => x.user_id === uid()), avg = mine.length ? Math.round(mine.reduce((s, x) => s + pctOf(x), 0) / mine.length) : 0;
  const best = id => { const a = mine.filter(x => x.quiz_id === String(id)); return a.length ? Math.max(...a.map(pctOf)) : null; };
  shell(`<main class="page-container"><section class="page-intro"><p class="eyebrow">TEST YOURSELF</p><h1>Practice Hub</h1><p>Take quizzes, learn from instant explanations and build your own tests for classmates. <a class="text-link" href="#/weak">🎯 See your weak spots →</a></p></section>${fl()}
  <section class="stats-grid three"><article class="stat-card"><span class="stat-number">${mine.length}</span><span class="stat-label">Attempts</span></article><article class="stat-card"><span class="stat-number">${avg}%</span><span class="stat-label">Average score</span></article><article class="stat-card"><span class="stat-number">${new Set(mine.filter(x => x.quiz_id !== 'review').map(x => x.quiz_id)).size}</span><span class="stat-label">Quizzes tried</span></article></section>
  <section class="course-section"><div class="section-title-row"><div><h2>Available quizzes</h2><p>Open to everyone or shared in your courses</p></div><a class="dashboard-course-link" href="#/practice/new">＋ Create quiz</a></div>
  <div class="course-grid">${list.map(z => { const c = d.courses.find(x => x.id === z.course_id), b = best(z.id);
    return `<article class="course-card"><div class="course-icon">📝</div><h3>${esc(z.title)}</h3><p>${z.questions.length} questions · ${esc(c ? c.course_name : 'Open to everyone')}${z.minutes ? ' · ⏱ ' + z.minutes + ' min' : ''}${z.certified ? ' · 🎓 Certified' : ''}</p>
    <div class="progress"><i style="width:${b || 0}%"></i></div><p>${b === null ? 'Not attempted yet' : 'Best score: ' + b + '%'}</p><div class="course-actions"><a class="chat-link" href="#/practice/${z.id}">Practice now →</a></div></article>`; }).join('')}</div></section></main>`);
}
const canPlayQuiz = (d, z) => !!z && (!z.course_id || z.created_by === uid() || isStaff((d.users.find(x => x.id === uid()) || {}).role) || d.members.some(m => m.user_id === uid() && m.course_id === z.course_id));
const shuffled = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
function quizDetail(d, id) {
  const z = findQuiz(d, id); if (!canPlayQuiz(d, z)) { flash('error', 'Quiz not found or you are not a member of this course.'); return go('/practice'); }
  const c = d.courses.find(x => x.id === z.course_id), A = d.attempts.filter(x => x.quiz_id === String(z.id)), me = A.filter(x => x.user_id === uid()).slice(-5).reverse(), bestBy = {};
  A.forEach(a => { bestBy[a.user_id] = Math.max(bestBy[a.user_id] || 0, pctOf(a)); });
  const top = Object.entries(bestBy).map(([u, p]) => ({ u: d.users.find(x => x.id === +u), p })).filter(x => x.u).sort((a, b) => b.p - a.p).slice(0, 5);
  shell(`<main class="page-container"><a class="back-link" href="#/practice">← Practice Hub</a><section class="page-intro"><p class="eyebrow">${esc(c ? c.course_name.toUpperCase() : 'OPEN TO EVERYONE')}</p><h1>${esc(z.title)}</h1><p>${esc(z.desc || '')} ${z.questions.length} questions · each attempt earns +5 points.</p></section>
  ${z.certified ? `<p class="cert-note">🎓 Certified exam · pass mark ${z.pass}% · timed and graded by the server · 3 attempts per day · passing earns a certificate</p>` : ''}<p>${z.certified ? '' : `<a class="lp-btn big" href="#/practice/${z.id}/play">▶ ${z.minutes ? 'Practice (untimed)' : 'Start quiz'}</a>`}${z.minutes ? ` <a class="lp-btn big exam-btn" href="#/practice/${z.id}/exam">⏱ Timed exam · ${z.minutes} min</a>` : ''}${z.created_by === uid() ? ' <button class="secondary-btn" id="delq">Delete quiz</button>' : ''}</p>
  <div class="project-workspace-grid" style="margin-top:22px"><section class="project-panel"><h2>🏅 Top scores</h2><div class="leader-list">${top.length ? top.map((x, i) => `<div class="leader${x.u.id === uid() ? ' me' : ''}"><span>${['🥇', '🥈', '🥉'][i] || i + 1}</span><strong>${esc(x.u.name)}</strong><small>${esc(x.u.school)}</small><b>${x.p}%</b></div>`).join('') : '<p>No attempts yet. Be the first!</p>'}</div></section>
  <section class="project-panel"><h2>Your recent attempts</h2><div class="leader-list">${me.length ? me.map(a => `<div class="leader"><span>📈</span><strong>${a.score}/${a.total}</strong><small>${a.created_at}</small><b>${pctOf(a)}%</b></div>`).join('') : '<p>You have not tried this quiz yet.</p>'}</div></section></div></main>`);
  if (z.created_by === uid()) $('#delq').onclick = () => { if (confirm('Delete this quiz?')) { W(d => { d.quizzes = d.quizzes.filter(x => x.id !== z.id); }); flash('success', 'Quiz deleted.'); go('/practice'); } };
}
function quizForm(d) {
  const staffQ = isStaff((d.users.find(x => x.id === uid()) || {}).role);
  const mine = d.courses.filter(c => d.members.some(m => m.user_id === uid() && m.course_id === c.id));
  shell(`<main class="page-container"><a class="back-link" href="#/practice">← Practice Hub</a><section class="page-intro"><p class="eyebrow">SHARE KNOWLEDGE</p><h1>Create a quiz</h1><p>Build multiple-choice questions for your course community or for everyone.</p></section>${fl()}
  <form class="project-panel project-form" id="qf"><label>Share with<select name="course"><option value="">Everyone</option>${mine.map(c => `<option value="${c.id}">${esc(c.course_name)} community</option>`).join('')}</select></label>
  <label>Quiz title<input name="title" maxlength="100" placeholder="e.g. Data Structures – Week 3" required></label><label>Description <span>(optional)</span><input name="desc" maxlength="200"></label><label>Exam time limit in minutes <span>(0 = untimed practice only)</span><input type="number" name="minutes" min="0" max="180" value="0"></label>${staffQ ? '<label class="check"><input type="checkbox" name="certified"> 🎓 Certified exam (needs a time limit) — graded on the server; passing awards a certificate</label><label>Pass mark (%)<input type="number" name="pass" min="1" max="100" value="70"></label>' : ''}
  <div id="qs"></div><div class="inline-fields"><button type="button" class="secondary-btn" id="addq">＋ Add question</button><button class="primary-action">Publish quiz</button></div></form></main>`);
  const qs = $('#qs');
  const add = () => qs.insertAdjacentHTML('beforeend', `<div class="qblock"><div class="qhead"><b></b><button type="button" class="msg-del" data-rm>Remove</button></div><input class="q-t" placeholder="Question" required><input class="q-tp" placeholder="Topic (optional, e.g. Fractions)" maxlength="40">${[0, 1, 2, 3].map(i => `<input class="q-o" placeholder="Option ${'ABCD'[i]}" required>`).join('')}<div class="inline-fields"><label>Correct answer<select class="q-a">${['A', 'B', 'C', 'D'].map((x, i) => `<option value="${i}">${x}</option>`).join('')}</select></label><input class="q-w" placeholder="Explanation (optional)"></div></div>`);
  add(); $('#addq').onclick = add;
  qs.onclick = e => { if (e.target.hasAttribute('data-rm') && qs.children.length > 1) e.target.closest('.qblock').remove(); };
  $('#qf').onsubmit = e => {
    e.preventDefault(); const v = vals(e.target), cid = v.course ? +v.course : null;
    if (v.certified && !(+v.minutes > 0)) { flash('error', 'A certified exam needs a time limit in minutes.'); return quizForm(D()); }
    const questions = [...qs.children].map(b => Q(b.querySelector('.q-t').value.trim(), [...b.querySelectorAll('.q-o')].map(x => x.value.trim()), +b.querySelector('.q-a').value, b.querySelector('.q-w').value.trim(), b.querySelector('.q-tp').value.trim()));
    let id; W(d => { id = d.seq++; d.quizzes.push({ id, course_id: cid, title: v.title.trim(), desc: v.desc.trim(), minutes: Math.min(180, Math.max(0, +v.minutes || 0)), ...(v.certified ? { certified: true, pass: Math.min(100, Math.max(1, +v.pass || 70)) } : {}), questions, created_by: uid(), created_at: now() });
      const me = d.users.find(x => x.id === uid()); if (cid) d.members.filter(m => m.course_id === cid && m.user_id !== uid()).forEach(m => note(d, m.user_id, 'quiz', `📝 ${me.name} shared a new quiz: "${v.title.trim()}".`, '/practice/' + id)); });
    flash('success', 'Quiz published!'); go('/practice/' + id);
  };
}
function play(d, id) {
  const z = findQuiz(d, id); if (!canPlayQuiz(d, z)) { flash('error', 'Quiz not found or you are not a member of this course.'); return go('/practice'); }
  if (z.certified) return go('/practice/' + z.id);
  const list = shuffled(z.questions.map((q, qi) => ({ ...q, qi }))); let i = 0, score = 0; const missed = [], outcomes = [];
  const draw = () => {
    if (i >= list.length) return finish(); const q = list[i];
    shell(`<main class="page-container quiz-page"><a class="back-link" href="#/practice/${z.id}">← Exit quiz</a><section class="quiz-card"><div class="progress"><i style="width:${(i + 1) / list.length * 100}%"></i></div><p class="xp-hint">Question ${i + 1} of ${list.length} · Score ${score}</p><h2>${esc(q.q)}</h2>
    <div class="opt-list">${q.opts.map((o, k) => `<button class="opt" data-k="${k}"><b>${'ABCD'[k]}</b>${esc(o)}</button>`).join('')}</div><div id="fb"></div></section></main>`);
    document.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const k = +b.dataset.k, ok = k === q.a;
      document.querySelectorAll('.opt').forEach(x => { x.disabled = true; if (+x.dataset.k === q.a) x.classList.add('right'); });
      outcomes.push({ qi: q.qi, k, ok }); if (ok) score++; else { b.classList.add('wrong'); missed.push({ q, k }); }
      $('#fb').innerHTML = `<div class="fb ${ok ? 'good' : 'bad'}"><strong>${ok ? 'Correct! 🎉' : 'Not quite.'}</strong> ${esc(q.why || '')}</div><button class="primary-btn" id="nx">${i + 1 < list.length ? 'Next question →' : 'See results'}</button>`;
      $('#nx').onclick = () => { i++; draw(); };
    });
  };
  const finish = () => {
    const answers = z.questions.map(q => { const o = outcomes.find(x => x.qi === q.qi); return o ? o.k : null; });
    W(d => d.attempts.push({ id: d.seq++, user_id: uid(), quiz_id: String(z.id), answers, total: list.length, created_at: now() })); recordOutcomes(z, outcomes);
    const p = Math.round(score / list.length * 100), msg = p >= 80 ? 'Outstanding work! 🌟' : p >= 50 ? 'Good effort — review and try again! 💪' : 'Keep practising, you will get there! 📚';
    shell(`<main class="page-container quiz-page"><section class="quiz-card result"><div class="score-ring" style="--p:${p}"><b>${p}%</b></div><h2>${msg}</h2><p class="xp-hint">You got ${score} of ${list.length} correct · +5 points earned</p>
    ${missed.length ? `<h3>Review your mistakes</h3>${missed.map(m => `<div class="fb bad"><strong>${esc(m.q.q)}</strong><br>Your answer: ${esc(m.q.opts[m.k])}<br>Correct: ${esc(m.q.opts[m.q.a])}${m.q.why ? '<br><em>' + esc(m.q.why) + '</em>' : ''}</div>`).join('')}` : '<div class="fb good">Perfect score — no mistakes to review!</div>'}
    <div class="hero-cta" style="margin-top:18px"><button class="primary-btn" id="again">↻ Retake quiz</button><a class="secondary-btn" href="#/practice/${z.id}" style="text-decoration:none">Leaderboard</a><a class="secondary-btn" href="#/practice" style="text-decoration:none">All quizzes</a></div></section></main>`);
    $('#again').onclick = () => play(D(), id);
  };
  draw();
}

const mmss = s => String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
function exam(d, id) {
  const z = findQuiz(d, id); if (!canPlayQuiz(d, z)) { flash('error', 'Quiz not found or you are not a member of this course.'); return go('/practice'); }
  if (!z.minutes) { flash('error', 'This quiz has no exam timer.'); return go('/practice/' + z.id); }
  if (z.certified) return certExam(d, z);
  /* Timed exams are started and graded on the server: the browser never receives the answer key. */
  let ses = null, list = [], ans = [], i = 0, end = 0, done = false, timer = null;
  shell('<main class="page-container quiz-page"><section class="quiz-card"><h2>Preparing your timed exam…</h2></section></main>');
  api('/api/quiz/start', { quiz_id: z.id }).then(j => {
    ses = j; list = j.questions; ans = list.map(() => null); end = Date.now() + j.minutes * 60000; draw(); timer = setInterval(tick, 500);
  }).catch(e => { flash('error', e.message); go('/practice/' + z.id); });
  const tick = () => {
    const left = Math.max(0, Math.ceil((end - Date.now()) / 1000)), el = $('#tm');
    if (el) { el.textContent = '⏱ ' + mmss(left); el.classList.toggle('low', left <= 60); }
    if (left <= 0) finish(true);
  };
  const draw = () => {
    const q = list[i];
    shell(`<main class="page-container quiz-page"><section class="quiz-card"><div class="exam-bar"><b>${esc(z.title)}</b><span class="timer" id="tm">⏱ --:--</span></div>
    <div class="palette">${list.map((_, k) => `<button class="pal${k === i ? ' cur' : ''}${ans[k] !== null ? ' done' : ''}" data-g="${k}">${k + 1}</button>`).join('')}</div>
    <h2>${i + 1}. ${esc(q.q)}</h2><div class="opt-list">${q.opts.map((o, k) => `<button class="opt${ans[i] === k ? ' picked' : ''}" data-k="${k}"><b>${'ABCD'[k]}</b>${esc(o)}</button>`).join('')}</div>
    <div class="exam-nav"><button class="secondary-btn" id="pv"${i ? '' : ' disabled'}>← Previous</button>${i + 1 < list.length ? '<button class="primary-btn" id="nx">Next →</button>' : ''}<button class="primary-btn submit" id="sub">Submit exam</button></div>
    <p class="xp-hint" style="margin-top:12px">Answers are graded by the server and revealed only after submission. Leaving this page cancels the attempt.</p></section></main>`);
    document.querySelectorAll('.opt').forEach(b => b.onclick = () => { ans[i] = +b.dataset.k; draw(); });
    document.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { i = +b.dataset.g; draw(); });
    $('#pv').onclick = () => { i--; draw(); }; if ($('#nx')) $('#nx').onclick = () => { i++; draw(); };
    $('#sub').onclick = () => { const n = ans.filter(a => a === null).length; if (!n || confirm(`${n} question${n > 1 ? 's are' : ' is'} unanswered. Submit anyway?`)) finish(false); };
    tick();
  };
  const finish = auto => {
    if (done || !ses) return; done = true; clearInterval(timer);
    api('/api/quiz/submit', { token: ses.token, answers: ans }).then(async j => {
      await loadState();
      shell(`<main class="page-container quiz-page"><section class="quiz-card result"><div class="score-ring" style="--p:${j.pct}"><b>${j.pct}%</b></div><h2>${auto ? '⏰ Time’s up! Your exam was submitted automatically.' : 'Exam submitted'}</h2>
      <p class="xp-hint">${j.score} of ${j.total} correct · time used ${mmss(j.secs)}</p><h3>Review</h3>
      ${j.review.map((r, k) => `<div class="fb ${r.yours === r.correct ? 'good' : 'bad'}"><strong>${k + 1}. ${esc(r.q)}</strong><br>Your answer: ${r.yours === null ? '<em>not answered</em>' : esc(r.opts[r.yours] || '')}${r.yours === r.correct ? '' : '<br>Correct: ' + esc(r.opts[r.correct] || '')}${r.why ? '<br><em>' + esc(r.why) + '</em>' : ''}</div>`).join('')}
      <div class="hero-cta" style="margin-top:18px"><a class="primary-btn" href="#/practice/${z.id}" style="text-decoration:none">Leaderboard</a><a class="secondary-btn" href="#/practice" style="text-decoration:none">All quizzes</a></div></section></main>`);
      if (onData) onData();
    }).catch(e => { flash('error', e.message); go('/practice/' + z.id); });
  };
}
