/* JEKPE · Courses: search, join, member discovery */
function joinCourse(name) {
  W(d => {
    let c = d.courses.find(x => x.course_name.toLowerCase() === name.toLowerCase());
    if (!c) d.courses.push(c = { id: d.seq++, course_name: name });
    if (!d.members.some(m => m.user_id === uid() && m.course_id === c.id)) d.members.push({ user_id: uid(), course_id: c.id });
    name = c.course_name;
  });
  flash('success', `You joined ${name}.`); if (location.hash.startsWith('#/courses')) courses(D(), null, ''); else go('/courses');
}
function courses(d, u, q) {
  q = (q || '').trim().slice(0, 80);
  const my = d.members.filter(m => m.user_id === uid()).map(m => m.course_id), cnt = c => d.members.filter(m => m.course_id === c.id).length;
  const mine = d.courses.filter(c => my.includes(c.id)).sort(byName);
  let av = d.courses.filter(c => !my.includes(c.id) && (!q || c.course_name.toLowerCase().includes(q.toLowerCase())));
  av = (q ? av.sort(byName) : av.sort((a, b) => cnt(b) - cnt(a) || byName(a, b))).slice(0, q ? 50 : 12);
  const s = n => `${n} student${n !== 1 ? 's' : ''}`;
  const lvl = (d.users.find(x => x.id === uid()) || {}).level, have = new Set(mine.map(c => c.course_name.toLowerCase()));
  const chips = (lvl === 'Tertiary' ? TERTIARY_COURSES : SHS_SUBJECTS).filter(n => !have.has(n.toLowerCase())).slice(0, 12).map(n => `<button type="button" class="chip" data-join="${esc(n)}">＋ ${esc(n)}</button>`).join('');
  shell(`<main class="page-container"><section class="page-intro"><p class="eyebrow">LEARN BEYOND YOUR SCHOOL</p><h1>My Courses</h1><p>Add courses you study and find students taking the same courses at other institutions.</p></section>${fl()}
  <section class="course-add-card"><div><h2>Find or add a course</h2><p>Search for an existing course, or add its name to create a shared community.</p></div>
  <form class="course-search-form" id="sf"><label class="sr-only" for="cs">Search courses</label><input id="cs" type="search" value="${esc(q)}" placeholder="e.g. Data Structures"><button type="submit" class="secondary-btn">Search</button></form>
  <form class="add-course-form" id="af"><label class="sr-only" for="cn">Course name</label><input id="cn" maxlength="80" placeholder="Type a course name to join or create it" required><button type="submit" class="primary-btn">＋ Add Course</button></form>
  <div class="chip-row"><span>Suggested for ${lvl === 'Tertiary' ? 'university' : 'SHS'}:</span>${chips}</div><p class="helper-text">Course names are shared across JEKPE. If the course already exists, you join its existing community.</p></section>
  <section class="course-section"><div class="section-title-row"><div><h2>My Courses</h2><p>Communities you have joined</p></div><span class="count-pill">${mine.length} joined</span></div>
  ${mine.length ? `<div class="course-grid">${mine.map(c => `<article class="course-card"><div class="course-icon">📘</div><h3>${esc(c.course_name)}</h3><p>${s(cnt(c))} across JEKPE</p><div class="course-actions"><a class="text-link" href="#/courses/${c.id}/members">Discover students →</a><a class="chat-link" href="#/courses/${c.id}/chat">Open Chat →</a></div></article>`).join('')}</div>`
    : `<div class="empty-state"><span>📚</span><h3>You haven't joined any courses yet</h3><p>Search for a course or type its name above to get started.</p></div>`}</section>
  <section class="course-section"><div class="section-title-row"><div><h2>${q ? 'Search results' : 'Popular course communities'}</h2><p>Join a community to meet students studying the same subject.</p></div></div>
  ${av.length ? `<div class="available-list">${av.map(c => `<article class="available-course"><div class="course-icon small">📖</div><div class="available-info"><h3>${esc(c.course_name)}</h3><p>${s(cnt(c))} already joined</p></div><button class="join-btn" data-join="${esc(c.course_name)}">Join</button></article>`).join('')}</div>`
    : `<div class="empty-state compact"><p>${q ? 'No matching courses found. You can add this course using the form above.' : 'No other courses are listed yet. Be the first to add one!'}</p></div>`}</section></main>`);
  $('#sf').onsubmit = e => { e.preventDefault(); go('/courses' + ($('#cs').value.trim() ? '?q=' + encodeURIComponent($('#cs').value.trim()) : '')); };
  $('#af').onsubmit = e => { e.preventDefault(); const n = $('#cn').value.trim(); if (n) joinCourse(n); };
  document.querySelectorAll('[data-join]').forEach(b => b.onclick = () => joinCourse(b.dataset.join));
}
function members(d, u, cid) {
  const c = d.courses.find(x => x.id === cid);
  if (!c || !d.members.some(m => m.user_id === uid() && m.course_id === cid)) { flash('error', 'You are not a member of that course.'); return go('/courses'); }
  const ms = d.members.filter(m => m.course_id === cid).map(m => d.users.find(x => x.id === m.user_id)).filter(Boolean).sort((a, b) => a.name.localeCompare(b.name));
  const staff = ['teacher', 'admin'].includes((d.users.find(x => x.id === uid()) || {}).role);
  shell(`<main class="page-container"><a class="back-link" href="#/courses">← Back to My Courses</a><section class="page-intro"><p class="eyebrow">COURSE COMMUNITY</p><h1>${esc(c.course_name)}</h1><p>Students from different schools who are learning this subject.</p></section>
  ${staff ? fl() + `<form class="compact-form" id="an" style="margin-bottom:16px"><label for="at">📢 Announce to this course</label><div class="inline-fields"><input id="at" maxlength="240" placeholder="e.g. Quiz on Friday — revise Chapter 3" required><button>Send</button></div></form>` : ''}<section class="course-section"><div class="section-title-row"><div><h2>Fellow students</h2><p>${ms.length} member${ms.length !== 1 ? 's' : ''} in this course community</p></div></div>
  <div class="student-grid">${ms.map(m => `<article class="student-card"><div class="student-avatar">${esc(m.name[0].toUpperCase())}</div><div class="student-info"><h3><a href="#/profile/${m.id}">${esc(m.name)}</a></h3><p class="student-school">${esc(m.school)}${m.verified ? ' <span class="vbadge">✔ Verified</span>' : ''}</p><p>${esc(m.programme)} · ${esc(m.level)}</p><small>${esc(m.year)}</small>${m.id !== uid() ? `<a class="text-link" href="#/messages/${m.id}">Message student →</a>` : ''}</div></article>`).join('')}</div></section></main>`);
  if ($('#an')) $('#an').onsubmit = async e => { e.preventDefault(); try { const j = await api('/api/announce', { scope: 'course', target: cid, title: c.course_name, message: $('#at').value }); flash('success', `Announcement sent to ${j.sent} students.`); } catch (err) { flash('error', err.message); } members(D(), null, cid); };
}
