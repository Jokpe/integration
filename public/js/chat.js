/* JEKPE · Course group chat, private chat and inbox */
function chat(o) {
  shell(`<main class="chat-page"><section class="chat-shell"><header class="chat-heading"><a href="${safeUrl(o.back[0], '#/dashboard')}" class="back-link">${esc(o.back[1])}</a><div><p class="eyebrow">${esc(o.eyebrow)}</p><h1>${esc(o.title)}</h1><p>${esc(o.sub)}</p></div>${o.badge}</header>
  <div class="chat-notice connected" role="status">${esc(o.status)}</div><div class="messages-panel" id="mp"></div>
  <div class="emoji-bar">${["😀","👍","🎉","📚","💡","🙏"].map(e => `<button type="button" data-e="${e}" aria-label="Insert ${e}">${e}</button>`).join("")}</div><form class="message-form" id="mf"><label class="sr-only" for="mi">Write a message</label><textarea id="mi" maxlength="2000" rows="1" placeholder="${esc(o.ph)}" required></textarea><button type="submit">Send</button></form>
  <p class="chat-footnote">${o.foot}</p></section></main>`);
  const mp = $('#mp'), mi = $('#mi');
  document.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { mi.value += b.dataset.e; mi.focus(); });
  const draw = () => {
    const d = D(), L = d.messages.filter(o.match).slice(-300), nearBottom = mp.scrollHeight - mp.scrollTop - mp.clientHeight < 80;
    mp.innerHTML = L.length ? L.map(m => { const s = d.users.find(x => x.id === m.sender_id) || {};
      return `<article class="message-row${m.sender_id === uid() ? ' own-message' : ''}"><div class="message-bubble"><div class="message-meta"><strong>${esc(s.name || 'Student')}</strong><span>${esc(s.school || '')}</span></div><p>${esc(m.message)}</p><time>${esc(m.created_at)}${m.sender_id === uid() ? ` · <button type="button" class="msg-del" data-del="${esc(m.id)}">Delete</button>` : ` · <button type="button" class="msg-del" data-rep="${esc(m.id)}">Report</button>`}</time></div></article>`; }).join('')
      : `<div class="chat-empty"><span>${o.emoji}</span><h2>${esc(o.et)}</h2><p>${esc(o.ep)}</p></div>`;
    if (nearBottom) mp.scrollTop = mp.scrollHeight;
    mp.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { W(d => { d.messages = d.messages.filter(x => x.id !== +b.dataset.del); }); draw(); });
    mp.querySelectorAll('[data-rep]').forEach(b => b.onclick = () => openReport('message', +b.dataset.rep));
  };
  draw(); onData = draw;
  $('#mf').onsubmit = e => { e.preventDefault(); const t = mi.value.trim(); if (!t) return;
    W(d => { d.messages.push({ id: d.seq++, sender_id: uid(), message: t.slice(0, 2000), created_at: now(), group_id: null, receiver_id: null, ...o.target });
      const me = d.users.find(x => x.id === uid()), pv = o.target.receiver_id !== undefined;
      (pv ? [o.target.receiver_id] : d.members.filter(m => m.course_id === o.target.group_id && m.user_id !== uid()).map(m => m.user_id))
        .forEach(r => note(d, r, pv ? 'private_message' : 'course_message', `${me.name}: ${t.slice(0, 60)}`, pv ? '/messages/' + uid() : `/courses/${o.target.group_id}/chat`)); });
    mi.value = ''; mi.focus(); draw(); };
  mi.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#mf').requestSubmit(); } };
}
function courseChat(d, u, cid) {
  const c = d.courses.find(x => x.id === cid);
  if (!c || !d.members.some(m => m.user_id === uid() && m.course_id === cid)) { flash('error', 'You are not a member of that course.'); return go('/courses'); }
  chat({ back: ['#/courses', '← My Courses'], eyebrow: 'COURSE COMMUNITY', title: c.course_name, sub: 'Connect with students studying this course across different schools.',
    badge: '<span class="live-indicator"><i></i> Live chat</span>', status: 'Connected to this course community.', ph: 'Write a message…',
    foot: 'Be respectful. Messages are visible to members of this course community.', emoji: '💬', et: 'Start the conversation', ep: `Say hello to students taking ${c.course_name}.`,
    match: m => m.group_id === cid, target: { group_id: cid } });
}
function privateChat(d, u, oid) {
  const o = d.users.find(x => x.id === oid);
  if (!o || oid === uid()) { flash('error', 'Student not found.'); return go('/messages'); }
  chat({ back: ['#/messages', '← Messages'], eyebrow: 'PRIVATE CONVERSATION', title: o.name, sub: `${o.school} · ${o.programme}`,
    badge: '<span class="private-label"><span>🔒</span> One-to-one</span>', status: 'Connected. This conversation is private.', ph: 'Write a private message…',
    foot: 'Keep personal information safe and communicate respectfully.', emoji: '👋', et: 'Start a private conversation', ep: `Only you and ${o.name} can see this conversation.`,
    match: m => m.receiver_id !== null && ((m.sender_id === uid() && m.receiver_id === oid) || (m.sender_id === oid && m.receiver_id === uid())), target: { receiver_id: oid } });
}
function inbox(d) {
  const last = {};
  d.messages.filter(m => m.receiver_id && (m.sender_id === uid() || m.receiver_id === uid())).forEach(m => { last[m.sender_id === uid() ? m.receiver_id : m.sender_id] = m; });
  const L = Object.entries(last).map(([id, m]) => ({ p: d.users.find(x => x.id === +id), m })).filter(x => x.p).sort((a, b) => b.m.id - a.m.id);
  shell(`<main class="page-container private-inbox"><section class="page-intro"><p class="eyebrow">YOUR CONNECTIONS</p><h1>Private Messages</h1><p>Continue one-on-one conversations with other students.</p></section>${fl()}
  <section class="course-section">${L.length ? `<div class="conversation-list">${L.map(({ p, m }) => `<a class="conversation-item" href="#/messages/${p.id}"><span class="conversation-avatar">${esc(p.name[0].toUpperCase())}</span><span class="conversation-details"><strong>${esc(p.name)}</strong><small>${esc(p.school)} · ${esc(p.programme)}</small><span>${esc(m.message)}</span></span><span class="conversation-date">${m.created_at}</span></a>`).join('')}</div>`
    : `<div class="empty-state"><h2>No private conversations yet</h2><p>Open My Courses, choose a course, and select “Message student” beside a classmate.</p><a class="chat-link" href="#/courses">Explore My Courses →</a></div>`}</section></main>`);
}

