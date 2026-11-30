/* JEKPE · Database (localStorage), helpers, flash messages and the page shell */
const K = 'jekpe_db', $ = s => document.querySelector(s), app = $('#app');
/* ---- Data layer: local cache synced with the Node backend (REST + live updates over SSE) ---- */
const COLS = ['courses', 'members', 'messages', 'projects', 'tasks', 'notes', 'sessions', 'quizzes', 'attempts', 'boards', 'strokes', 'institutions', 'follows', 'achievements', 'blocks', 'certificates', 'streaks', 'daily', 'qstats'];
const EMPTY = () => Object.fromEntries(['users', ...COLS].map(c => [c, []]));
const keyOf = (c, r) => c === 'members' ? r.user_id + ':' + r.course_id : r.id;
let CACHE = EMPTY(), PUB = { users: 0, courses: 0, projects: 0 }, inflight = 0, dirty = false, es = null, idc = Math.floor(Math.random() * 1000);
const newId = () => Date.now() * 1000 + (idc = (idc + 1) % 1000), CID = Math.random().toString(36).slice(2, 10);
let LOCAL = false;
const remoteApi = async (path, body, method = 'POST') => {
  const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', 'X-Client-Id': CID, Authorization: 'Bearer ' + (sessionStorage.getItem('jekpe_token') || '') }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw Object.assign(Error(j.error || 'Request failed'), { status: r.status }); return j;
};
const api = (p, b, m) => LOCAL ? localApi(p, b) : remoteApi(p, b, m);
const D = () => { const d = structuredClone(CACHE); Object.defineProperty(d, 'seq', { get: newId, set() {}, enumerable: false }); return d; };
const W = f => {
  const d = D(), before = CACHE, r = f(d), ops = [];
  for (const c of COLS) {
    const a = new Map(before[c].map(x => [keyOf(c, x), x])), b = new Set(d[c].map(x => keyOf(c, x)));
    const put = d[c].filter(x => { const o = a.get(keyOf(c, x)); return !o || JSON.stringify(o) !== JSON.stringify(x); }), del = [...a.keys()].filter(k => !b.has(k));
    if (put.length || del.length) ops.push({ c, put, del });
  }
  CACHE = Object.fromEntries(Object.keys(EMPTY()).map(c => [c, d[c]]));
  if (ops.length) { inflight++; api('/api/sync', { ops }).then(j => { if (j.rejected) dirty = true; }).catch(e => { if (e.status === 401) logoutLocal('Your session expired. Please log in again.'); else dirty = true; })
    .finally(() => { inflight--; if (!inflight && dirty) { dirty = false; loadState(); } }); }
  return r;
};
const loadState = async () => {
  if (inflight) { dirty = true; return; }
  try { CACHE = { ...EMPTY(), ...(await api('/api/state', null, 'GET')) }; } catch (e) { if (e.status === 401) logoutLocal('Your session expired. Please log in again.'); return; }
  if (onData) onData(); refreshBadge();
};
let evn = 0, firstOpen = true;
const applyDelta = m => {
  for (const [c, recs] of Object.entries(m.put || {})) { const arr = CACHE[c] || (CACHE[c] = []), at = new Map(arr.map((x, i) => [String(keyOf(c, x)), i])); recs.forEach(r => { const i = at.get(String(keyOf(c, r))); i === undefined ? arr.push(r) : (arr[i] = r); }); }
  for (const [c, keys] of Object.entries(m.del || {})) { const ks = new Set(keys.map(String)); if (CACHE[c]) CACHE[c] = CACHE[c].filter(x => !ks.has(String(keyOf(c, x)))); }
};
/* Live updates: the server pushes small per-user deltas; a full reload only happens after a gap, a reconnect, or when access changes (e.g. joining a course). */
const connect = () => {
  if (LOCAL) return; if (es) es.close(); evn = 0; firstOpen = true;
  /* Authentication uses an HttpOnly cookie set at login; never put the bearer token in a URL. */
  es = new EventSource('/api/events?cid=' + CID);
  es.onopen = () => { evn = 0; if (firstOpen) firstOpen = false; else loadState(); };
  es.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch { return; } if (m.n !== ++evn) { evn = m.n; return loadState(); } if (m.resync) return loadState(); applyDelta(m); if (onData) onData(); refreshBadge(); };
};
const logoutLocal = msg => {
  if (!LOCAL && sessionStorage.getItem('jekpe_token')) {
    fetch('/api/logout', { method: 'POST', headers: { Authorization: 'Bearer ' + sessionStorage.getItem('jekpe_token'), 'X-Client-Id': CID } }).catch(() => {});
  }
  sessionStorage.removeItem('jekpe_uid'); sessionStorage.removeItem('jekpe_token'); if (es) es.close(); CACHE = EMPTY();
  flash(msg ? 'error' : 'success', msg || 'You have been logged out.'); const same = location.hash === '#/login'; go('/login'); if (same) route();
};

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
/* Only allow safe http(s) links or internal hash routes. Escaping alone does not block javascript: URLs. */
const safeUrl = (s, fallback = '#/notifications') => {
  const v = String(s || '').trim();
  if (!v) return fallback;
  if (v.startsWith('#/') && !v.startsWith('#//')) return esc(v);
  try { const u = new URL(v, location.href); return ['http:', 'https:'].includes(u.protocol) ? esc(u.href) : fallback; }
  catch { return fallback; }
};
const now = () => new Date().toLocaleString('sv');
const uid = () => +sessionStorage.getItem('jekpe_uid') || 0;
const go = p => { location.hash = '#' + p; };
const byName = (a, b) => a.course_name.localeCompare(b.course_name);
let flashMsg = null, onData = null;
const flash = (c, m) => { flashMsg = [c, m]; };
const fl = () => { const f = flashMsg; flashMsg = null; return f ? `<div class="alert ${f[0]}" role="alert">${esc(f[1])}</div>` : ''; };
const FOOT = '© 2026 JEKPE. Learn Without Boundaries.';


const AVC = ['#0878e8', '#6d5dfc', '#16a34a', '#e11d48', '#f59e0b', '#0891b2', '#7c3aed', '#334155'];
const av = (u, cls = '') => { const a = (u && u.avatar) || {}; return `<span class="av ${cls}" style="background:${a.color || AVC[(u && u.id || 0) % AVC.length]}">${a.emoji ? esc(a.emoji) : esc(((u && u.name) || '?')[0].toUpperCase())}</span>`; };
const roleLabel = r => ({ student: 'Student', teacher: 'Teacher / Lecturer', school_admin: 'School administrator', admin: 'Platform admin' })[r] || 'Student';
/* Collapsible sidebar groups: [key, icon, label, links]. All pages remain reachable; only the current section opens by default. */
const SB_GROUPS_KEY = 'jekpe_sb_groups';
const NAV = rl => [
  ['learn', '📖', 'Learn', [['/dashboard', '🏠', 'Dashboard'], ['/courses', '📚', 'My Courses'], ['/practice', '📝', 'Practice'], ['/weak', '🎯', 'Weak Spots'], ['/whiteboard', '🖊', 'Whiteboard'], ['/sessions', '📅', 'Study Sessions'], ['/projects', '🤝', 'Projects']]],
  ['connect', '💬', 'Connect', [['/messages', '💬', 'Messages'], ['/people', '👥', 'People'], ['/network', '⭐', 'My Network'], ['/notifications', '🔔', 'Notifications', 1]]],
  ['me', '👤', 'Me', [['/profile', '👤', 'My Profile'], ['/achievements', '🏅', 'Achievements'], ['/certificates', '🎓', 'Certificates'], ['/settings', '⚙️', 'Settings']]],
  ...(rl === 'admin' ? [['admin', '🛡', 'Administration', [['/admin', '🛡', 'Admin console'], ['/school/manage', '📋', 'School records'], ['/moderation', '🚩', 'Moderation']]]] : []),
  ...(rl === 'school_admin' ? [['school', '🏫', 'Administration', [['/school', '🏫', 'My School'], ['/school/manage', '📋', 'School records'], ['/moderation', '🚩', 'Moderation']]]] : []),
  ...(rl === 'teacher' ? [['school', '🏫', 'School', [['/school/manage', '📋', 'School records']]]] : [])];
const sbState = () => { try { return JSON.parse(localStorage.getItem(SB_GROUPS_KEY)) || {}; } catch { return {}; } };
function shell(h) {
  const d = D(), me = d.users.find(x => x.id === uid()) || {}, nu = d.notes.filter(n => n.user_id === uid() && !n.read).length, cur = location.hash.slice(1).split('?')[0];
  document.body.className = 'dashboard-body' + (localStorage.getItem('jekpe_sb') === '1' ? ' sb-collapsed' : ''); document.body.style.zoom = localStorage.getItem('jekpe_zoom') || '';
  const on = p => { const t = p === '/profile' ? '/profile/' + uid() : p; return cur === t || cur.startsWith(t + '/'); }, badge = nu ? `<span class="nav-notification-count">${nu}</span>` : '';
  const nav = NAV(me.role), groups = sbState();
  const activeKey = (nav.find(g => g[3].some(it => on(it[0]))) || nav[0])[0];
  if (groups.__active !== activeKey) { groups[activeKey] = true; groups.__active = activeKey; localStorage.setItem(SB_GROUPS_KEY, JSON.stringify(groups)); }
  app.innerHTML = `<div class="app-layout"><aside class="sidebar" id="sb"><a class="sb-brand" href="#/dashboard"><span class="mini-logo">J</span><b>JEKPE</b></a>
  ${nav.map(([key, gi, t, items]) => {
    const open = groups[key] === true;
    return `<button type="button" class="sb-group" data-group="${esc(key)}" aria-expanded="${open}" aria-controls="sb-g-${esc(key)}"><i>${gi}</i><span class="sb-group-label">${esc(t)}</span>${items.some(it => it[3]) ? '<span class="sb-group-badge" aria-hidden="true"></span>' : ''}<span class="sb-chev" aria-hidden="true">⌄</span></button>
    <div class="sb-group-items" id="sb-g-${esc(key)}"${open ? '' : ' hidden'}>${items.map(([p, i, l, n]) => `<a class="sb-link${on(p) ? ' on' : ''}${n ? ' nav-notifications' : ''}" href="#${p === '/profile' ? '/profile/' + uid() : p}" title="${esc(l)}"><i>${i}</i><span>${esc(l)}</span>${n ? badge : ''}</a>`).join('')}</div>`;
  }).join('')}
  <div class="sb-foot"><a class="sb-user" href="#/profile/${uid()}">${av(me)}<span><b>${esc(me.name || '')}</b><small>${esc(roleLabel(me.role))}${typeof streakOf === 'function' && streakOf(d, me.id).n ? ' · 🔥 ' + streakOf(d, me.id).n : ''}</small></span></a><button class="sb-logout" id="logout"><i>⏻</i><span>Log out</span></button></div></aside><div class="sb-scrim" id="scrim"></div>
  <div class="app-main"><header class="topbar"><button class="icon-btn" id="sbt" aria-label="Toggle menu">☰</button><a class="topbar-brand" href="#/dashboard"><span class="mini-logo">J</span> JEKPE</a>
  <form class="top-search" id="ts"><input id="tq" type="search" placeholder="🔍 Search people…" autocomplete="off"></form><a class="nav-notifications bell" href="#/notifications" title="Notifications">🔔${badge}</a><a class="top-avatar" href="#/profile/${uid()}" title="My profile">${av(me)}</a></header>
  ${LOCAL ? '<div class="local-banner">Offline mode: your data is saved only in this browser. Run <b>node server.js</b> for the shared online version.</div>' : ''}${h}<footer class="site-footer">${FOOT}</footer></div></div>`;
  $('#logout').onclick = () => logoutLocal();
  $('#sbt').onclick = () => { if (innerWidth <= 900) document.body.classList.toggle('sb-open'); else { document.body.classList.toggle('sb-collapsed'); localStorage.setItem('jekpe_sb', document.body.classList.contains('sb-collapsed') ? '1' : '0'); } };
  $('#scrim').onclick = () => document.body.classList.remove('sb-open'); document.querySelectorAll('.sb-link').forEach(a => a.addEventListener('click', () => document.body.classList.remove('sb-open')));
  /* Clicking a group expands/collapses it; in the icon-only rail it first widens the sidebar. */
  document.querySelectorAll('.sb-group').forEach(b => b.onclick = () => {
    const key = b.dataset.group;
    if (document.body.classList.contains('sb-collapsed') && innerWidth > 900) { document.body.classList.remove('sb-collapsed'); localStorage.setItem('jekpe_sb', '0'); groups[key] = true; }
    else groups[key] = groups[key] !== true;
    localStorage.setItem(SB_GROUPS_KEY, JSON.stringify(groups));
    const box = document.getElementById('sb-g-' + key); if (box) box.hidden = !groups[key];
    b.setAttribute('aria-expanded', String(!!groups[key]));
  });
  $('#ts').onsubmit = e => { e.preventDefault(); const q = $('#tq').value.trim(); go('/people' + (q ? '?q=' + encodeURIComponent(q) : '')); };
}
const vals = f => Object.fromEntries(new FormData(f));

const note = (d, to, type, msg, link) => d.notes.push({ id: d.seq++, user_id: to, type, message: msg, link, read: false, created_at: now() });
const refreshBadge = () => {
  const nu = D().notes.filter(n => n.user_id === uid() && !n.read).length;
  document.querySelectorAll('.nav-notifications').forEach(a => { const o = a.querySelector('.nav-notification-count'); if (o) o.remove(); if (nu) a.insertAdjacentHTML('beforeend', `<span class="nav-notification-count">${nu}</span>`); });
  document.querySelectorAll('.sb-group-badge').forEach(b => b.textContent = nu ? String(nu) : '');
};

/* Theme: "system" follows the device, or force light / dark (Settings → Appearance). */
const applyTheme = () => { const t = localStorage.getItem('jekpe_theme') || 'system', de = document.documentElement; if (!de) return;
  de.dataset.theme = t === 'dark' || (t === 'system' && window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; };
applyTheme();
