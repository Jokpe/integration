/* JEKPE · Weak-topic practice.
   Every practice answer is remembered per question (private to the learner). Questions you miss come back sooner
   (Leitner boxes: 1, 2, 4, 8, 16 days), topics are scored, and a short daily review counts toward your daily goal and streak. */
const LEITNER = [0, 1, 2, 4, 8, 16];
const BUILTIN_TOPICS = { b1: ['Equations', 'Expansion', 'Simplifying', 'Substitution'], b2: ['Loops', 'Variables', 'Web basics', 'Data types'] };
const topicOf = (z, qi, d) => (BUILTIN_TOPICS[z.id] || [])[qi] || (z.questions[qi] && z.questions[qi].topic) || ((d.courses.find(c => c.id === z.course_id) || {}).course_name) || z.title;
const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const answerable = d => allQuizzes(d).filter(z => !z.certified && z.questions.every(q => q.a !== undefined));   // certified exams never leak answers into practice

function recordMany(list) {   // list = [{ z, qi, ok }]
  if (!list.length) return;
  W(d => { const me = uid();
    for (const o of list) { const q = o.z.questions[o.qi]; if (!q || o.z.certified) continue; const id = me + ':' + o.z.id + ':' + o.qi; let r = d.qstats.find(x => x.id === id);
      if (!r) { r = { id, user_id: me, quiz_id: String(o.z.id), qi: o.qi, qt: q.q.slice(0, 60), topic: String(topicOf(o.z, o.qi, d)).slice(0, 60), box: 1, due: dayStr(0), right: 0, wrong: 0, last_day: '' }; d.qstats.push(r); }
      if (o.ok) { r.right++; r.box = Math.min(5, r.box + 1); } else { r.wrong++; r.box = 1; }
      r.due = dayStr(LEITNER[r.box]); r.last_day = dayStr(0); } });
}
const recordOutcomes = (z, outs) => recordMany(outs.map(o => ({ z, qi: o.qi, ok: o.ok })));

function pool(d) {   // questions the learner has answered before, with their current text still available
  const byId = new Map(answerable(d).map(z => [String(z.id), z]));
  return d.qstats.filter(r => r.user_id === uid()).map(r => { const z = byId.get(r.quiz_id), q = z && z.questions[r.qi]; return q && (!r.qt || q.q.startsWith(r.qt)) ? { r, z, q, topic: r.topic } : null; }).filter(Boolean);
}
const unseen = d => { const seen = new Set(d.qstats.filter(r => r.user_id === uid()).map(r => r.quiz_id + ':' + r.qi)); const out = [];
  answerable(d).forEach(z => z.questions.forEach((q, qi) => { if (!seen.has(z.id + ':' + qi)) out.push({ z, qi, q, topic: topicOf(z, qi, d), isNew: true }); })); return out; };
const dueCount = d => pool(d).filter(x => x.r.due <= dayStr(0)).length;
function topicStats(d) {
  const m = {}; pool(d).forEach(x => { const t = m[x.topic] || (m[x.topic] = { topic: x.topic, right: 0, wrong: 0, due: 0 }); t.right += x.r.right; t.wrong += x.r.wrong; if (x.r.due <= dayStr(0)) t.due++; });
  return Object.values(m).map(t => ({ ...t, n: t.right + t.wrong, acc: t.right + t.wrong ? Math.round(t.right / (t.right + t.wrong) * 100) : 0 })).sort((a, b) => (a.n < 2) - (b.n < 2) || a.acc - b.acc);
}
const statusOf = t => t.n < 3 ? ['New', 'new'] : t.acc < 60 ? ['Weak', 'weak'] : t.acc < 80 ? ['Getting there', 'mid'] : ['Strong', 'strong'];
function pickReview(d, topic) {   // due questions first, then the weakest, then unseen ones so a new learner can still start
  const P = pool(d).filter(x => !topic || x.topic === topic), t = dayStr(0), wrongRate = x => x.r.wrong / Math.max(1, x.r.right + x.r.wrong);
  const due = P.filter(x => x.r.due <= t).sort((a, b) => a.r.box - b.r.box || wrongRate(b) - wrongRate(a)), rest = P.filter(x => x.r.due > t && wrongRate(x) > .3).sort((a, b) => wrongRate(b) - wrongRate(a));
  let L = [...due, ...rest].slice(0, 10).map(x => ({ z: x.z, qi: x.r.qi, q: x.q, topic: x.topic }));
  if (L.length < 10) L = L.concat(shuffle(unseen(d).filter(x => !topic || x.topic === topic)).slice(0, 10 - L.length));
  return shuffle(L);
}

function weakPage(d) {
  const T = topicStats(d), due = dueCount(d), P = pool(d), fresh = unseen(d).length, miss = P.filter(x => x.r.wrong > 0).sort((a, b) => b.r.wrong - a.r.wrong).slice(0, 5);
  shell(`<main class="page-container"><section class="page-intro"><p class="eyebrow">PRACTISE SMARTER</p><h1>🎯 Weak Spots</h1><p>JEKPE remembers which questions you miss and brings them back at the right time. A short review each day keeps your streak alive and your weak topics improving.</p></section>${fl()}
  <section class="goal-card${due ? '' : ' done'}"><div class="goal-ring" style="--p:${due ? 100 : 0}"><b>${due}</b><small>due</small></div><div class="goal-body"><p class="eyebrow">TODAY’S REVIEW</p><h2>${due ? `${due} question${due > 1 ? 's' : ''} ready to review` : P.length ? 'You are all caught up 🎉' : 'Start your first review'}</h2>
  <p class="xp-hint">${P.length ? 'Missed questions return tomorrow; ones you get right return after longer gaps (2, 4, 8, 16 days).' : 'Answer a few questions now and JEKPE will start tracking your strengths and weak spots.'} Reviewing counts toward your daily goal.</p>
  ${due || fresh ? `<a class="primary-btn" href="#/weak/review" style="text-decoration:none">▶ ${due ? 'Start today’s review' : 'Practise something new'} (up to 10)</a>` : '<p class="xp-hint">No questions available yet — take a quiz from the <a href="#/practice">Practice Hub</a>.</p>'}</div></section>
  <div class="project-workspace-grid"><section class="project-panel"><h2>Your topics</h2>${T.length ? T.map(t => { const [lab, cls] = statusOf(t); return `<div class="topic-row"><div class="topic-top"><b>${esc(t.topic)}</b><span class="pill tp ${cls}">${lab}</span></div><div class="progress"><i class="acc ${cls}" style="width:${t.acc}%"></i></div>
    <div class="topic-bot"><small>${t.acc}% correct · ${t.right}/${t.n} answers${t.due ? ` · ${t.due} due` : ''}</small><a class="text-link" href="#/weak/topic?t=${encodeURIComponent(t.topic)}">Practise →</a></div></div>`; }).join('') : '<p class="xp-hint">No topic data yet. Your topics appear here after you answer practice questions.</p>'}</section>
  <section class="project-panel"><h2>Questions you miss most</h2>${miss.length ? `<div class="leader-list">${miss.map(x => `<a class="leader" href="#/practice/${x.z.id}" style="text-decoration:none;color:inherit"><span>❓</span><strong>${esc(x.q.q.slice(0, 70))}</strong><small>${esc(x.topic)}</small><b>${x.r.wrong}✗</b></a>`).join('')}</div>` : '<p class="xp-hint">Nothing missed yet — keep practising!</p>'}
  ${P.length ? '<p style="margin-top:14px"><a class="text-link" href="#" id="rz">Reset my weak-spot history</a></p>' : ''}</section></div></main>`);
  if ($('#rz')) $('#rz').onclick = e => { e.preventDefault(); if (confirm('Delete your question history and topic scores? This cannot be undone.')) { W(x => { x.qstats = x.qstats.filter(r => r.user_id !== uid()); }); weakPage(D()); } };
}
function startReview(d, topic) {
  const L = pickReview(d, topic); if (!L.length) { flash('error', topic ? 'No questions found for that topic.' : 'No questions available yet. Take a quiz first.'); return go('/weak'); }
  reviewSession(L, topic ? 'Topic: ' + topic : 'Daily review');
}
function reviewSession(items, title) {
  let i = 0, score = 0; const out = [];
  const draw = () => {
    if (i >= items.length) return finish(); const it = items[i], perm = shuffle(it.q.opts.map((_, k) => k)), right = perm.indexOf(it.q.a);
    shell(`<main class="page-container quiz-page"><a class="back-link" href="#/weak">← Weak Spots</a><section class="quiz-card"><div class="progress"><i style="width:${i / items.length * 100}%"></i></div><p class="xp-hint">${esc(title)} · Question ${i + 1} of ${items.length} · <span class="pill tp ${it.isNew ? 'new' : 'mid'}">${esc(it.topic)}${it.isNew ? ' · new' : ''}</span></p>
    <h2>${esc(it.q.q)}</h2><div class="opt-list">${perm.map((k, n) => `<button class="opt" data-k="${n}"><b>${'ABCD'[n]}</b>${esc(it.q.opts[k])}</button>`).join('')}</div><div id="fb"></div></section></main>`);
    document.querySelectorAll('.opt').forEach(b => b.onclick = () => {
      const n = +b.dataset.k, ok = n === right; document.querySelectorAll('.opt').forEach(x => { x.disabled = true; if (+x.dataset.k === right) x.classList.add('right'); });
      if (!ok) b.classList.add('wrong'); if (ok) score++; out.push({ z: it.z, qi: it.qi, ok, topic: it.topic });
      $('#fb').innerHTML = `<div class="fb ${ok ? 'good' : 'bad'}"><strong>${ok ? 'Correct! 🎉' : 'Not quite.'}</strong> ${esc(it.q.why || '')}${ok ? '' : `<br>Answer: ${esc(it.q.opts[it.q.a])}`}<br><small>${ok ? 'This question will come back later.' : 'This question will come back tomorrow.'}</small></div><button class="primary-btn" id="nx">${i + 1 < items.length ? 'Next question →' : 'See results'}</button>`;
      $('#nx').onclick = () => { i++; draw(); };
    });
  };
  const finish = () => {
    recordMany(out); W(d => d.attempts.push({ id: d.seq++, user_id: uid(), quiz_id: 'review', score, total: items.length, practice: true, created_at: now() }));
    const by = {}; out.forEach(o => { const t = by[o.topic] || (by[o.topic] = { r: 0, n: 0 }); t.n++; if (o.ok) t.r++; }); const p = Math.round(score / items.length * 100);
    shell(`<main class="page-container quiz-page"><section class="quiz-card result"><div class="score-ring" style="--p:${p}"><b>${p}%</b></div><h2>${p >= 80 ? 'Great review! 🌟' : p >= 50 ? 'Good work — keep going! 💪' : 'These topics need more practice 📚'}</h2>
    <p class="xp-hint">${score} of ${items.length} correct · counts toward your daily goal and streak 🔥 · +5 points</p><h3>By topic</h3>${Object.entries(by).map(([t, v]) => `<div class="topic-row"><div class="topic-top"><b>${esc(t)}</b><small>${v.r}/${v.n}</small></div><div class="progress"><i class="acc ${v.r / v.n >= .8 ? 'strong' : v.r / v.n >= .6 ? 'mid' : 'weak'}" style="width:${v.r / v.n * 100}%"></i></div></div>`).join('')}
    <div class="hero-cta" style="margin-top:18px"><a class="primary-btn" href="#/weak/review" style="text-decoration:none">↻ Another review</a><a class="secondary-btn" href="#/weak" style="text-decoration:none">Weak Spots</a><a class="secondary-btn" href="#/dashboard" style="text-decoration:none">Dashboard</a></div></section></main>`);
  };
  draw();
}
