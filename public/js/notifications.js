/* JEKPE · Notifications page */
function notifications(d) {
  const all = d.notes.filter(n => n.user_id === uid()).sort((a, b) => b.id - a.id), L = all.slice(0, 100), un = all.filter(n => !n.read).length, ic = { private_message: '✉', project_invite: '👥', task_assigned: '✓', task_update: '↻', session: '📅', quiz: '📝', whiteboard: '🖊', announcement: '📢', achievement: '🏅', follow: '👋', certificate: '🎓', report: '🚩', warning: '⚠️', streak: '🔥' };
  shell(`<main class="notifications-page"><section class="notifications-heading"><div><p class="eyebrow">STAY CONNECTED</p><h1>Notifications</h1><p>Updates about your messages, courses and project work.</p></div>${un ? '<button class="notification-read-all" id="ra">Mark all as read</button>' : ''}</section>
  <section class="notification-list">${L.length ? L.map(n => `<article class="notification-item${n.read ? '' : ' unread'}"><span class="notification-symbol">${ic[n.type] || '💬'}</span><div class="notification-copy"><p>${esc(n.message)}</p><time>${n.created_at}</time></div><button class="notification-open" data-n="${n.id}">${n.read ? 'Open' : 'View'}</button>${n.read ? '' : '<span class="unread-dot"></span>'}</article>`).join('')
    : `<div class="notifications-empty"><div class="empty-bell">🔔</div><h2>You're all caught up</h2><p>New messages, project invitations and task updates will appear here.</p></div>`}</section></main>`);
  if (un) $('#ra').onclick = () => { W(d => d.notes.forEach(n => { if (n.user_id === uid()) n.read = true; })); notifications(D()); };
  document.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { let l = '/notifications'; W(d => { const n = d.notes.find(x => x.id === +b.dataset.n); n.read = true; l = safeUrl(n.link, l); }); location.hash === '#' + l ? notifications(D()) : (l.startsWith('#/') ? (location.hash = l, notifications(D())) : (location.href = l)); });
}

