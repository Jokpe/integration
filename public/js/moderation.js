/* JEKPE · Safety tools: report dialog, blocking, and the moderation queue (platform admins + school admins) */
const REASON_LABEL = { harassment: 'Harassment or bullying', inappropriate: 'Inappropriate content', spam: 'Spam', cheating: 'Cheating', other: 'Something else' };
const toast = msg => { const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 4000); };
const isBlocked = (d, id) => d.blocks.some(b => b.blocker_id === uid() && b.blocked_id === id);
const toggleBlock = id => W(d => {
  const key = uid() + ':' + id, i = d.blocks.findIndex(b => b.id === key);
  if (i >= 0) d.blocks.splice(i, 1);
  else { d.blocks.push({ id: key, blocker_id: uid(), blocked_id: id, created_at: now() }); d.follows = d.follows.filter(f => f.id !== uid() + ':' + id && f.id !== id + ':' + uid()); }
});
function openReport(type, id, label) {
  document.body.insertAdjacentHTML('beforeend', `<div class="modal" id="rm"><div class="modal-box"><h2>🚩 Report ${type === 'message' ? 'this message' : 'this person'}</h2><p class="xp-hint">Reports go to moderators, not to the person you report. Misuse of reports may lead to action on your account.</p>
  <label>Reason<select id="rr">${Object.entries(REASON_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
  <label>Details <span>(optional)</span><textarea id="rd" rows="3" maxlength="300" placeholder="What happened?"></textarea></label><p id="re" class="form-error"></p>
  <div class="modal-actions"><button class="secondary-btn" id="rc2">Cancel</button><button class="primary-btn" id="rs2">Send report</button></div></div></div>`);
  $('#rc2').onclick = () => $('#rm').remove();
  $('#rs2').onclick = async () => {
    try { await api('/api/report', { type, id, reason: $('#rr').value, details: $('#rd').value }); $('#rm').remove(); toast('Thank you — a moderator will review your report.'); }
    catch (e) { $('#re').textContent = e.message; }
  };
}
async function moderation(d) {
  const me = d.users.find(x => x.id === uid());
  if (!me || !['admin', 'school_admin'].includes(me.role)) { flash('error', 'Moderators only.'); return go('/dashboard'); }
  if (LOCAL) { shell('<main class="page-container"><section class="page-intro"><p class="eyebrow">SAFETY</p><h1>Moderation</h1><p>The moderation queue needs the JEKPE server.</p></section></main>'); return; }
  const all = new URLSearchParams(location.hash.split('?')[1] || '').get('status') === 'all'; let L;
  try { L = await api('/api/mod/reports?status=' + (all ? 'all' : 'open'), null, 'GET'); } catch (e) { flash('error', e.message); return go('/dashboard'); }
  if (!location.hash.startsWith('#/moderation')) return;
  shell(`<main class="page-container"><section class="page-intro"><p class="eyebrow">SAFETY</p><h1>🚩 Moderation</h1><p>${me.role === 'admin' ? 'Reports from across the platform.' : 'Reports about members of your institution.'} Handle each one fairly and keep a note of your decision.</p></section>${fl()}
  <div class="tabs"><a class="${all ? '' : 'on'}" href="#/moderation">Open</a><a class="${all ? 'on' : ''}" href="#/moderation?status=all">All reports</a></div>
  ${L.length ? `<div class="mod-list">${L.map(r => `<article class="mod-card ${esc(r.status)}"><div class="mod-top"><span class="pill ${r.reason}">${esc(REASON_LABEL[r.reason] || r.reason)}</span><span class="pill st">${esc(r.status)}</span><small>${esc(r.created_at)}</small></div>
  <p><b>${esc(r.reporter || 'Someone')}</b> reported <a href="#/profile/${r.target_user_id}"><b>${esc(r.target || 'a user')}</b></a> (${r.type === 'message' ? 'a message' : 'their profile / behaviour'})</p>
  ${r.snapshot ? `<blockquote>${esc(r.snapshot.text)}</blockquote>` : ''}${r.details ? `<p class="xp-hint">Reporter says: ${esc(r.details)}</p>` : ''}
  ${r.status === 'open' ? `<div class="mod-actions"><input id="n${r.id}" placeholder="Note / message to the member (optional)" maxlength="300"><button class="tool" data-a="dismiss" data-id="${r.id}">Dismiss</button><button class="tool" data-a="warn" data-id="${r.id}">⚠️ Warn</button>${r.type === 'message' ? `<button class="tool" data-a="delete_message" data-id="${r.id}">🗑 Delete message</button>` : ''}<button class="tool danger" data-a="suspend" data-id="${r.id}">⛔ Suspend user</button><button class="tool" data-a="resolve" data-id="${r.id}">✔ Resolve</button></div>` : `<p class="xp-hint">${esc(r.action || '')} by ${esc(r.handled_by || '')} ${esc(r.handled_at || '')}${r.note ? ' — “' + esc(r.note) + '”' : ''}</p>`}</article>`).join('')}</div>`
  : '<div class="empty-state"><span>✅</span><h3>Nothing to review</h3><p>New reports will appear here and in your notifications.</p></div>'}</main>`);
  document.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
    if (b.dataset.a === 'suspend' && !confirm('Suspend this user? They will be signed out immediately.')) return;
    try { await api('/api/mod/act', { id: b.dataset.id, action: b.dataset.a, note: ($('#n' + b.dataset.id) || {}).value || '' }); flash('success', 'Report updated.'); } catch (e) { flash('error', e.message); }
    moderation(D());
  });
}
