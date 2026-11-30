/* JEKPE · Dashboard: stats, XP, badges, suggestions */
function dashboard(d, u) {
  const n = d.members.filter(m => m.user_id === u.id).length, groups = d.projects.filter(p => p.members.includes(u.id)).length;
  const row = (a, b) => `<div><span>${a}</span><strong>${esc(b)}</strong></div>`;
  shell(`<main class="dashboard-container">${fl()}
  <section class="welcome-panel"><p class="eyebrow">STUDENT DASHBOARD</p><h1>Hello, ${esc(u.name.split(' ')[0])} 👋</h1><p>Welcome to JEKPE. Your learning community starts here.</p></section>
  <section class="stats-grid"><article class="stat-card"><span class="stat-number">${n}</span><span class="stat-label">My Courses</span></article>
  <article class="stat-card"><span class="stat-number">${groups}</span><span class="stat-label">My Groups</span></article></section>
  <section class="profile-card"><div class="section-heading"><div><h2>Your student profile</h2><p>This is how other students will know your academic background.</p></div>${av(u)}</div>
  <div class="profile-details">${row('Full name', u.name)}${row('Email', u.email)}${row('School', u.school)}${row('Education level', u.level)}${row('Programme', u.programme)}${row('Year', u.year)}${row('Role', roleLabel(u.role))}${row('Verification', u.verified ? '✔ Verified · ' + u.school : 'Not verified (use an institution code from your school)')}</div></section>
  <section class="next-panel"><h2>Start learning together</h2><p>Add the courses you study and discover students taking the same courses at other schools.</p><p style="margin-top:16px;"><a class="dashboard-course-link" href="#/courses">Explore My Courses →</a></p></section>
  ${extras(d)}</main>`);
  bindDash();
}
const stats = (d, me = uid()) => { return { c: d.members.filter(m => m.user_id === me).length, m: d.messages.filter(x => x.sender_id === me).length, p: d.projects.filter(p => p.members.includes(me)).length, t: d.tasks.filter(x => x.assigned_to === me && x.status === 'Done').length, s: d.sessions.filter(x => x.created_by === me).length, q: d.attempts.filter(x => x.user_id === me).length, w: d.quizzes.filter(x => x.created_by === me).length, z: d.attempts.some(x => x.user_id === me && x.score / x.total >= .8) ? 1 : 0 }; };
function extras(d) {
  const s = stats(d), pts = points(d, uid()), lv = Math.floor(pts / 50) + 1;
  const B = [['🚀', 'Joiner', 'Join a course', s.c >= 1], ['🌍', 'Connector', 'Join 3 courses', s.c >= 3], ['💬', 'Chatterbox', 'Send 10 messages', s.m >= 10], ['🤝', 'Team Player', 'Join a project', s.p >= 1], ['🏆', 'Finisher', 'Finish a task', s.t >= 1], ['🎓', 'Organizer', 'Host a study session', s.s >= 1], ['🧠', 'Quiz Whiz', 'Score 80%+ on a quiz', s.z >= 1]];
  const my = d.members.filter(m => m.user_id === uid()).map(m => m.course_id), sug = d.courses.filter(c => !my.includes(c.id)).slice(0, 3);
  return `${goalCard(d)}<section class="xp-card"><div class="xp-top"><div><p class="eyebrow">YOUR PROGRESS</p><h2>Level ${lv} · ${pts} points</h2></div><button class="primary-btn" id="invite">🔗 Invite classmates</button></div>
  <div class="progress"><i style="width:${pts % 50 * 2}%"></i></div><p class="xp-hint">${50 - pts % 50} points to level ${lv + 1} · Join a course +10 · Message +2 · Join a project +20 · Finish a task +15 · Host a session +10 · Quiz attempt +5</p>
  <div class="badge-row">${B.map(b => `<div class="badge${b[3] ? ' earned' : ''}"><span>${b[0]}</span><strong>${b[1]}</strong><small>${b[2]}</small></div>`).join('')}</div></section>
  ${leaderboard(d)}<section class="next-panel"><h2>Quick actions</h2><div class="quick-grid"><a href="#/courses">📚<b>Find courses</b></a><a href="#/messages">💬<b>Messages</b></a><a href="#/projects">🤝<b>Projects</b></a><a href="#/whiteboard">🖊<b>Whiteboard</b></a><a href="#/practice">📝<b>Practice quizzes</b></a><a href="#/sessions">📅<b>Study sessions</b></a><a href="#/notifications">🔔<b>Notifications</b></a></div></section>
  ${sug.length ? `<section class="next-panel"><h2>Suggested for you</h2><div class="available-list" style="margin-top:14px">${sug.map(c => `<article class="available-course"><div class="course-icon small">📖</div><div class="available-info"><h3>${esc(c.course_name)}</h3><p>${d.members.filter(m => m.course_id === c.id).length} students already joined</p></div><button class="join-btn" data-join="${esc(c.course_name)}">Join</button></article>`).join('')}</div></section>` : ''}`;
}
function bindDash() {
  document.querySelectorAll('[data-join]').forEach(b => b.onclick = () => joinCourse(b.dataset.join));
  $('#invite').onclick = () => { const l = location.href.split('#')[0] + '#/signup?invite=' + uid(); (navigator.clipboard ? navigator.clipboard.writeText(l).then(() => alert('Invite link copied:\n' + l), () => prompt('Copy this link:', l)) : prompt('Copy this link:', l)); };
}
const points = (d, id) => { const s = stats(d, id); return s.c * 10 + s.m * 2 + s.p * 20 + s.t * 15 + s.s * 10 + s.q * 5 + s.w * 10; };
function leaderboard(d) {
  const L = d.users.map(u => ({ u, p: points(d, u.id) })).sort((a, b) => b.p - a.p).slice(0, 5), medal = ['🥇', '🥈', '🥉'];
  return `<section class="next-panel"><h2>🏅 Top learners</h2><p>Earn points by joining courses, chatting, hosting sessions and finishing tasks.</p><div class="leader-list">${L.map((x, i) => `<div class="leader${x.u.id === uid() ? ' me' : ''}"><span>${medal[i] || i + 1}</span><strong><a href="#/profile/${x.u.id}">${esc(x.u.name)}</a></strong><small>${esc(x.u.school)}</small><b>${x.p} pts</b></div>`).join('')}</div></section>`;
}
