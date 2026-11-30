/* JEKPE · Study sessions: schedule, RSVP, notify course members */
function sessions(d) {
  const my = d.members.filter(m => m.user_id === uid()).map(m => m.course_id), mine = d.courses.filter(c => my.includes(c.id));
  const today = new Date().toLocaleDateString('sv');
  const L = d.sessions.filter(s => my.includes(s.course_id)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const card = s => {
    const c = d.courses.find(x => x.id === s.course_id), h = d.users.find(x => x.id === s.created_by), going = s.rsvps.includes(uid());
    return `<article class="session-card"><div class="session-date"><b>${esc(s.date.slice(8))}</b><span>${new Date(s.date + 'T00:00').toLocaleString('en', { month: 'short' })}</span></div>
    <div class="session-info"><h3>${esc(s.title)}</h3><p>${esc(c ? c.course_name : '')} · ${esc(s.time)} · Hosted by ${esc(h ? h.name : 'a student')}</p>
    <small>${s.rsvps.length} going${s.link && s.date >= today ? ` · <a href="${safeUrl(s.link, '#/sessions')}" target="_blank" rel="noopener noreferrer">Join link</a>` : ''}</small></div>
    <button class="${going ? 'secondary-btn' : 'primary-btn'}" data-rsvp="${s.id}">${going ? '✓ Going' : "I'll join"}</button></article>`;
  };
  const up = L.filter(s => s.date >= today), past = L.filter(s => s.date < today);
  shell(`<main class="page-container"><section class="page-intro"><p class="eyebrow">STUDY TOGETHER</p><h1>Study Sessions</h1><p>Schedule group study times for your courses and see what other students are planning.</p></section>${fl()}
  <section class="project-create-card"><div><h2>Host a session</h2><p>Members of the course are notified. Hosting earns +10 points.</p></div>
  ${mine.length ? `<form class="project-form" id="sf2"><label>Course<select name="course">${mine.map(c => `<option value="${c.id}">${esc(c.course_name)}</option>`).join('')}</select></label>
  <label>Topic<input name="title" maxlength="100" placeholder="e.g. Exam revision: Chapters 1–4" required></label>
  <div class="inline-fields"><label>Date<input type="date" name="date" min="${today}" value="${today}" required></label><label>Time<input type="time" name="time" value="16:00" required></label></div>
  <label>Meeting link <span>(optional)</span><input type="url" name="link" placeholder="https://meet.google.com/…"></label><button class="primary-action">Schedule session</button></form>`
    : `<div class="empty-state"><p>Join a course first, then you can host sessions for it.</p><a class="chat-link" href="#/courses">Explore My Courses →</a></div>`}</section>
  <section class="course-section"><div class="section-title-row"><div><h2>Upcoming sessions</h2><p>Sessions for the courses you joined</p></div><span class="count-pill">${up.length} upcoming</span></div>
  ${up.length ? `<div class="session-list">${up.map(card).join('')}</div>` : '<div class="empty-state compact"><p>No upcoming sessions. Host the first one!</p></div>'}</section>
  ${past.length ? `<section class="course-section"><div class="section-title-row"><div><h2>Past sessions</h2></div></div><div class="session-list past">${past.slice(-5).reverse().map(card).join('')}</div></section>` : ''}</main>`);
  const f = $('#sf2');
  if (f) f.onsubmit = e => {
    e.preventDefault(); const v = vals(f), cid = +v.course, link = /^https?:\/\//i.test(v.link.trim()) ? v.link.trim() : '';
    W(d => {
      const c = d.courses.find(x => x.id === cid), me = d.users.find(x => x.id === uid());
      d.sessions.push({ id: d.seq++, course_id: cid, title: v.title.trim(), date: v.date, time: v.time, link, created_by: uid(), rsvps: [uid()] });
      d.members.filter(m => m.course_id === cid && m.user_id !== uid()).forEach(m => note(d, m.user_id, 'session', `📅 ${me.name} is hosting "${v.title.trim()}" for ${c.course_name} on ${v.date} at ${v.time}.`, '/sessions'));
    });
    flash('success', 'Study session scheduled. Members have been notified.'); sessions(D());
  };
  document.querySelectorAll('[data-rsvp]').forEach(b => b.onclick = () => {
    W(d => { const s = d.sessions.find(x => x.id === +b.dataset.rsvp), i = s.rsvps.indexOf(uid()); i < 0 ? s.rsvps.push(uid()) : s.rsvps.splice(i, 1); }); sessions(D());
  });
}
