#!/usr/bin/env node
/* JEKPE backend — zero-dependency Node server.
   Static files · REST API · per-user live DELTA updates (SSE) · pluggable storage (JSON file or PostgreSQL) ·
   roles (student, teacher, school_admin, admin) · verified institutions · bulk student import. */
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), util = require('util');
const store = require('./store'), mailer = require('./mailer'), scrypt = util.promisify(crypto.scrypt);
const PORT = +process.env.PORT || 3000, ROOT = path.join(__dirname, 'public');
const COLS = ['courses', 'members', 'messages', 'projects', 'tasks', 'notes', 'sessions', 'quizzes', 'attempts', 'boards', 'strokes', 'institutions', 'follows', 'achievements', 'blocks', 'certificates', 'streaks', 'daily', 'qstats'];
const PRIV = ['reports', 'outbox', 'exams'], NOFAN = new Set(['tokens', 'audit', ...PRIV]); // server-only collections: stored, never pushed to clients
let db, st, storageOk = true, requestSeq = 0; const idx = {}, uidx = new Map(), emailIdx = new Map(), clients = new Set(), fails = new Map(), hits = new Map(), pend = new Map();
/* Collision-resistant numeric IDs: timestamp + 20 random bits. Safe to sort and compatible with existing numeric IDs. */
const nid = () => Date.now() * 1048576 + crypto.randomBytes(3).readUIntBE(0, 3) % 1048576;
const now = () => new Date().toLocaleString('sv'), keyOf = (c, r) => c === 'members' ? r.user_id + ':' + r.course_id : c === 'tokens' ? r.token : r.id;
const str = (v, n) => String(v || '').trim().slice(0, n), validEmail = e => e.includes('@') && e.split('@').pop().includes('.');
const hashPw = async (p, salt = crypto.randomBytes(16).toString('hex')) => salt + ':' + (await scrypt(p, salt, 32)).toString('hex');
const checkPw = async (p, h) => { if (typeof h !== 'string' || !/^[0-9a-f]{32}:[0-9a-f]{64}$/.test(h)) return false; const [s, k] = h.split(':'); return crypto.timingSafeEqual(await scrypt(p, s, 32), Buffer.from(k, 'hex')); };
const hashToken = t => crypto.createHash('sha256').update(String(t)).digest('hex');
const tempPw = () => crypto.randomBytes(9).toString('base64url').slice(0, 10), newCode = () => { const h = crypto.randomBytes(4).toString('hex').toUpperCase(); return h.slice(0, 4) + '-' + h.slice(4); };
/* TTL-bounded rate counters (per IP + per account), pruned every minute. */
const WINDOW = 60000;
function bump(map, key, limit, window = WINDOW) {
  const t = Date.now(), e = map.get(key) || { n: 0, t };
  if (t - e.t > window) { e.n = 0; e.t = t; }
  e.n++; map.set(key, e); return e.n > limit;
}
setInterval(() => { const t = Date.now(); for (const [m, w] of [[fails, 900000], [hits, WINDOW], [msgRate, WINDOW]]) for (const [k, v] of m) if (t - v.t > w || (v.at && t - v.at > w)) m.delete(k); }, WINDOW).unref();
const isLoopback = ip => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(ip);

/* ---------- persistence: record changes are collected, then written in one batch ---------- */
const touch = (c, r) => pend.set(c + '\0' + keyOf(c, r), { col: c, key: String(keyOf(c, r)), rec: r });
const drop = (c, key, prev) => pend.set(c + '\0' + key, { col: c, key: String(key), rec: null, prev });
const snapshot = () => ({ users: db.users, audit: db.audit, tokens: Object.entries(db.tokens).map(([token, v]) => ({ token, ...v })), ...Object.fromEntries([...COLS, ...PRIV].map(c => [c, db[c]])) });
let writing = Promise.resolve();
const addUser = u => { db.users.push(u); uidx.set(u.id, u); emailIdx.set(u.email, u); if (idx.users) idx.users.set(String(u.id), u); };
const mkUser = o => ({ id: nid(), role: 'student', suspended: false, created_at: now(), ...o });

/* ---------- school management: V11 data mapped onto JEKPE's existing collections ----------
   students/teachers -> users · classes -> courses · enrolment -> members
   attendance + SBA -> attempts · report cards -> certificates · notices -> notes
   Nothing here creates a second database or a client-writable table. */
const SCHOOL_STUDENT_FIELDS = ['student_no', 'date_of_birth', 'gender', 'guardian_name', 'guardian_sex', 'ghana_card_id', 'community_name', 'digital_address', 'class_name', 'classroom', 'admission_date', 'programme', 'year', 'address'];
const SCHOOL_LEVELS = ['KG', 'Basic', 'JHS', 'SHS', 'Tertiary'];
const publicSchoolUser = u => { const { password, local_token, prefs, ...pub } = u; return pub; };
function schoolTarget(me, b = {}) {
  const asked = +b.institution_id || 0;
  if (me.role === 'school_admin' && me.institution_id) return me.institution_id;
  if (me.role === 'teacher' && me.institution_id) return asked && asked !== me.institution_id ? 0 : me.institution_id;
  if (me.role === 'admin') return asked || (db.institutions[0] || {}).id || 0;
  return 0;
}
const schoolStudent = (iid, id) => { const u = uidx.get(+id); return u && u.institution_id === iid && u.role === 'student' ? u : null; };
const schoolClass = (iid, id) => { const c = idx.courses.get(String(id)); return c && c.institution_id === iid && c.kind === 'class' ? c : null; };
const schoolDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(String(v) + 'T00:00:00Z'));
function schoolUpsert(col, rec) {
  const k = String(keyOf(col, rec)), old = idx[col].get(k);
  if (old) { for (const f in old) delete old[f]; Object.assign(old, rec); touch(col, old); return old; }
  db[col].push(rec); idx[col].set(k, rec); touch(col, rec); return rec;
}
/* V11 grade scale: A 80+, B 70+, C 60+, D 50+, otherwise F. */
const schoolGrade = pct => pct >= 80 ? 'A' : pct >= 70 ? 'B' : pct >= 60 ? 'C' : pct >= 50 ? 'D' : 'F';
async function init() {
  st = await store.open(process.env.DATA_DIR || path.join(__dirname, 'data')); const raw = await st.load(), arr = c => raw[c] || [];
  db = { users: arr('users'), audit: arr('audit'), tokens: {}, ...Object.fromEntries([...COLS, ...PRIV].map(c => [c, arr(c)])) };
  /* Normalise legacy plaintext token keys to SHA-256 keys on first load. */
  (Array.isArray(raw.tokens) ? raw.tokens : Object.entries(raw.tokens || {}).map(([token, v]) => ({ token, ...v }))).forEach(t => {
    const h = /^[0-9a-f]{64}$/.test(String(t.token)) ? t.token : hashToken(t.token);
    db.tokens[h] = { uid: t.uid, exp: t.exp };
    if (h !== t.token) { touch('tokens', { token: h, ...db.tokens[h] }); drop('tokens', t.token); }
  });
  for (const c of [...COLS.filter(c => c !== 'members'), 'users']) db[c].sort((a, b) => a.id - b.id);
  db.audit.forEach(e => { if (!e.id) e.id = nid(); }); db.users.forEach(u => { uidx.set(u.id, u); emailIdx.set(u.email, u); });
  for (const c of [...COLS, ...PRIV]) idx[c] = new Map(db[c].map(r => [String(keyOf(c, r)), r]));
  /* Bootstrap the platform admin out-of-band. Signup can never grant admin. */
  if (!db.users.some(x => x.role === 'admin')) {
    const ae = str(process.env.ADMIN_EMAIL || 'admin@localhost', 254).toLowerCase();
    const existing = emailIdx.get(ae);
    if (existing) console.error(`ADMIN_BOOTSTRAP: ${ae} already exists with role "${existing.role}". Set ADMIN_EMAIL to an unused address and restart.`);
    else {
      const pw = process.env.ADMIN_PASSWORD || tempPw() + tempPw();
      const admin = mkUser({ name: 'Platform Administrator', email: ae, password: await hashPw(pw), school: 'JEKPE', level: 'Tertiary', programme: 'Administration', year: '—', role: 'admin', verified: true, must_reset: true });
      addUser(admin); touch('users', admin); console.log(`ADMIN_BOOTSTRAP account: ${ae}  password: ${pw}  (change it at first login)`);
    }
  }
  if (!db.achievements.length && db.users.length && db.users.length < 2000) { db.users.forEach(x => affected.add(x.id)); runAwards(true); }
  console.log('Storage:', st.name);
}

/* ---------- access rules: who may see which record ---------- */
let structVer = 0; const ctxMemo = new Map();
function ctx(u) {
  const m = ctxMemo.get(u); if (m && m.v === structVer) return m.x;
  const my = new Set(db.members.filter(r => r.user_id === u).map(r => r.course_id)), proj = new Set(db.projects.filter(p => p.members.includes(u)).map(p => p.id));
  const brd = new Set(db.boards.filter(b => b.created_by === u || my.has(b.course_id)).map(b => b.id)), x = { my, proj, brd }; ctxMemo.set(u, { v: structVer, x }); return x;
}
function visible(c, r, u, x) {
  switch (c) {
    case 'users': case 'courses': case 'members': case 'attempts': case 'institutions': case 'follows': return true;
    case 'blocks': return r.blocker_id === u;
    case 'streaks': return true;
    case 'daily': return r.user_id === u;
    case 'qstats': return r.user_id === u;   // per-question practice history: private to its owner
    case 'certificates': return r.user_id === u || r.issuer_id === u || pref(r.user_id, 'show_achievements') !== false;
    case 'achievements': return r.user_id === u || pref(r.user_id, 'show_achievements') !== false;
    case 'messages': return !idx.blocks.has(u + ':' + r.sender_id) && (r.group_id ? x.my.has(r.group_id) : (r.sender_id === u || r.receiver_id === u));
    case 'notes': return r.user_id === u;
    case 'projects': return r.members.includes(u);
    case 'tasks': return x.proj.has(r.project_id);
    case 'sessions': return x.my.has(r.course_id);
    case 'quizzes': return !r.course_id || x.my.has(r.course_id) || r.created_by === u;
    case 'boards': return x.brd.has(r.id);
    case 'strokes': return x.brd.has(r.board_id);
    default: return false;
  }
}
const clean = (c, r, u) => {
  if (c === 'users') { const { password, prefs, must_reset, suspended, phone, ...pub } = r; return u === r.id ? { ...pub, phone, prefs, must_reset, suspended } : pub; }
  if (c === 'institutions') { const { code, ...o } = r; return o; }
  if (c === 'quizzes' && r.certified && r.created_by !== u) return { ...r, questions: r.questions.map(({ q, opts }) => ({ q, opts })) };
  return r;
};
const view = u => { const x = ctx(u); return Object.fromEntries(['users', ...COLS].map(c => [c, db[c].filter(r => visible(c, r, u, x)).map(r => clean(c, r, u))])); };

/* ---------- commit: write to storage + push per-user deltas (not "reload everything") ---------- */
function commit(origin) {
  if (affected.size) runAwards();
  const ch = [...pend.values()]; pend.clear(); if (!ch.length) return;
  writing = writing.then(async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try { await st.save(ch, snapshot); storageOk = true; return; }
      catch (e) { console.error(`Storage error (attempt ${attempt}/3):`, e.stack || e.message); if (attempt === 3) storageOk = false; else await new Promise(r => setTimeout(r, 200 * attempt)); }
    }
  });
  if (ch.some(c => ['members', 'projects', 'boards'].includes(c.col))) structVer++;
  const live = [...clients]; if (!live.length) return;
  if (forceAll) { forceAll = false; live.forEach(cl => out(cl, { resync: true })); return; }
  /* Resync both new and removed members so revoked access is applied immediately. */
  const resync = new Set();
  ch.forEach(c => {
    if (c.col === 'members') { resync.add(c.rec ? c.rec.user_id : c.prev && c.prev.user_id); }
    if (c.col === 'projects') { (c.rec || c.prev || {}).members && (c.rec || c.prev).members.forEach(m => resync.add(m)); }
    if (c.col === 'boards' || c.col === 'strokes') { const b = c.rec || c.prev; if (b && b.created_by) resync.add(b.created_by); }
    if (c.col === 'blocks') { const b = c.rec || c.prev; if (b) resync.add(b.blocker_id); }
  });
  resync.delete(undefined);
  const pub = ch.filter(c => !NOFAN.has(c.col));
  for (const cl of live) {
    if (resync.has(cl.u)) { out(cl, { resync: true }); continue; }
    if (cl.cid && cl.cid === origin) continue;
    const x = ctx(cl.u), put = {}, del = {};
    for (const c of pub) {
      if (c.rec) { if (visible(c.col, c.rec, cl.u, x)) (put[c.col] || (put[c.col] = [])).push(clean(c.col, c.rec, cl.u)); }
      else if (['strokes', 'boards', 'institutions'].includes(c.col) || !c.prev || visible(c.col, c.prev, cl.u, x)) (del[c.col] || (del[c.col] = [])).push(c.key);
    }
    if (Object.keys(put).length || Object.keys(del).length) out(cl, { put, del });
  }
}
const out = (cl, m) => { if (!cl || !cl.res || cl.res.writableEnded) return; try { cl.n++; cl.res.write('data: ' + JSON.stringify({ n: cl.n, ...m }) + '\n\n'); } catch { clients.delete(cl); } };
const revokeUser = uid => {
  for (const k in db.tokens) if (db.tokens[k].uid === uid) { delete db.tokens[k]; drop('tokens', k); }
  for (const cl of [...clients]) if (cl.u === uid) { try { cl.res.end(); } catch {} clients.delete(cl); }
};
const audit = (me, a, d) => { const e = { id: nid(), at: new Date().toISOString(), by: me.name, action: a, detail: d }; db.audit.push(e); touch('audit', e); while (db.audit.length > 500) { const o = db.audit.shift(); drop('audit', o.id); } };

/* ---------- achievements engine (server-side, so badges cannot be faked) ----------
   NOTE: the client mirrors this catalogue in public/js/profile.js (BADGE_CATALOG) for display. */
const BADGES = [['joiner', '🚀', 'Joiner', 'Join your first course', s => s.c >= 1], ['connector', '🌍', 'Connector', 'Join 3 courses', s => s.c >= 3], ['chatterbox', '💬', 'Chatterbox', 'Send 10 messages in chats', s => s.m >= 10],
  ['team', '🤝', 'Team Player', 'Join a project group', s => s.p >= 1], ['finisher', '🏆', 'Finisher', 'Finish a task assigned to you', s => s.t >= 1], ['organizer', '🎓', 'Organizer', 'Host a study session', s => s.s >= 1],
  ['quizwhiz', '🧠', 'Quiz Whiz', 'Score 80% or more on a quiz', s => s.best >= 80], ['perfect', '💯', 'Perfectionist', 'Score 100% on a quiz', s => s.best >= 100], ['author', '✍️', 'Quiz Author', 'Publish a quiz for others', s => s.q >= 1], ['popular', '⭐', 'Popular', 'Gain 5 followers', s => s.f >= 5],
  ['streak3', '🔥', 'On Fire', 'Reach a 3-day streak', s => s.streak >= 3], ['streak7', '⚡', 'Week Warrior', 'Reach a 7-day streak', s => s.streak >= 7], ['streak30', '🏔️', 'Unstoppable', 'Reach a 30-day streak', s => s.streak >= 30]];
const affected = new Set(); let forceAll = false;
const pref = (u, k, d = true) => { const v = (uidx.get(u) || {}).prefs; return v && k in v ? v[k] : d; };
function notify(to, type, message, link) { const n = { id: nid(), user_id: to, type, message, link, read: false, created_at: now() }; db.notes.push(n); idx.notes.set(String(n.id), n); touch('notes', n); }
function userStats(u) {
  const at = db.attempts.filter(a => a.user_id === u), s = { c: db.members.filter(m => m.user_id === u).length, m: db.messages.filter(m => m.sender_id === u).length, p: db.projects.filter(x => x.members.includes(u)).length,
    t: db.tasks.filter(t => t.assigned_to === u && t.status === 'Done').length, s: db.sessions.filter(x => x.created_by === u).length, a: at.length, best: at.reduce((m, a) => Math.max(m, a.score / a.total * 100), 0), q: db.quizzes.filter(x => x.created_by === u).length, f: db.follows.filter(x => x.following_id === u).length, streak: (idx.streaks.get(String(u)) || {}).best || 0 };
  s.pts = s.c * 10 + s.m * 2 + s.p * 20 + s.t * 15 + s.s * 10 + s.a * 5 + s.q * 10; return s;
}
function runAwards(silent) {
  for (const u of affected) {
    const us = uidx.get(u); if (!us) continue; const s = userStats(u);
    const grant = (key, icon, title, desc) => {
      const id = u + ':' + key; if (idx.achievements.has(id)) return; const a = { id, user_id: u, key, icon, title, desc, at: now() };
      db.achievements.push(a); idx.achievements.set(id, a); touch('achievements', a); if (silent) return;
      notify(u, 'achievement', `🏅 You earned "${title}"!`, '/achievements');
      db.follows.filter(f => f.following_id === u).slice(0, 100).forEach(f => { if (pref(f.follower_id, 'notify_follow')) notify(f.follower_id, 'achievement', `${icon} ${us.name} earned "${title}"`, '/profile/' + u); });
    };
    BADGES.forEach(([k, i, t, d, f]) => { if (f(s)) grant(k, i, t, d); });
    const lvl = Math.floor(s.pts / 50) + 1; if (lvl >= 2) grant('level-' + lvl, '⬆️', 'Reached Level ' + lvl, 'Earn points by joining courses, chatting, taking quizzes and finishing tasks');
  }
  affected.clear();
}
const mark = (c, r) => { switch (c) { case 'members': affected.add(r.user_id); break; case 'attempts': if (r.server_graded || r.verified) affected.add(r.user_id); break; case 'messages': affected.add(r.sender_id); break; case 'projects': (r.members || []).forEach(m => affected.add(m)); break;
  case 'tasks': if (r.assigned_to) affected.add(r.assigned_to); break; case 'sessions': case 'quizzes': affected.add(r.created_by); break; case 'follows': affected.add(r.following_id); break; } };

/* ---------- daily goals, streaks and reminders ----------
   Activity is recorded with the SERVER clock (UTC = Ghana time), so streaks cannot be edited from the browser.
   A "streak day" is a day on which the learner reached their daily goal. Each kind of activity counts up to a daily cap. */
let testDay = null; const today = () => testDay || new Date().toISOString().slice(0, 10), addDays = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
const CAPS = { attempts: 5, messages: 5, members: 3, tasks: 3, sessions: 3 }, goalOf = u => { const g = +pref(u, 'daily_goal', 3); return [1, 3, 5, 10].includes(g) ? g : 3; };
function getDaily(u) {
  const day = today(); let d = idx.daily.get(String(u));
  if (!d) { d = { id: String(u), user_id: u, day, count: 0, by: {}, done: false, reminded: '' }; db.daily.push(d); idx.daily.set(d.id, d); }
  if (d.day !== day) { d.day = day; d.count = 0; d.by = {}; d.done = false; }
  d.goal = goalOf(u); return d;
}
function activity(u, kind) {
  if (!uidx.has(u)) return; const d = getDaily(u), day = d.day;
  if ((d.by[kind] || 0) >= (CAPS[kind] || 3)) return;
  d.by[kind] = (d.by[kind] || 0) + 1; d.count++;
  if (!d.done && d.count >= d.goal) {
    d.done = true; let st = idx.streaks.get(String(u));
    if (!st) { st = { id: String(u), user_id: u, streak: 0, best: 0, last_day: '', total_days: 0, days: [] }; db.streaks.push(st); idx.streaks.set(st.id, st); }
    st.streak = st.last_day === addDays(day, -1) ? st.streak + 1 : 1; st.last_day = day; st.best = Math.max(st.best, st.streak); st.total_days++; st.days = [...st.days.filter(x => x >= addDays(day, -13)), day];
    touch('streaks', st); affected.add(u); notify(u, 'streak', `🔥 Daily goal complete! ${st.streak}-day streak`, '/dashboard');
  }
  touch('daily', d);
}
function trackActivity(c, r, prev) {
  if (c === 'attempts' && !prev) activity(r.user_id, 'attempts'); else if (c === 'messages' && !prev) activity(r.sender_id, 'messages');
  else if (c === 'members' && !prev) activity(r.user_id, 'members'); else if (c === 'sessions' && !prev) activity(r.created_by, 'sessions');
  else if (c === 'tasks' && r.status === 'Done' && (!prev || prev.status !== 'Done') && r.assigned_to) activity(r.assigned_to, 'tasks');
}
function runReminders(force) {
  const day = today(), now_ = new Date(), hr = now_.getUTCHours(), res = { streaks: 0, sessions: 0 };
  if (force || (hr >= 17 && hr < 21)) for (const st of db.streaks) {   // 5pm–9pm Ghana time: streak about to break
    const u = uidx.get(st.user_id); if (!u || u.suspended || st.streak < 2 || st.last_day !== addDays(day, -1) || pref(u.id, 'remind', true) === false) continue;
    const d = getDaily(u.id); if (d.done || d.reminded === day) continue; d.reminded = day; touch('daily', d);
    const need = Math.max(1, d.goal - d.count);
    notify(u.id, 'streak', `🔥 Your ${st.streak}-day streak ends tonight! ${need} more learning ${need > 1 ? 'activities' : 'activity'} keeps it alive.`, '/dashboard'); res.streaks++;
    if (pref(u.id, 'remind_email', false) && u.email) runJobs([[outboxRec('email', u.email, 'Streak reminder', u, null), 'email', { to: u.email, ...mailer.T.streakEmail(u, st.streak, need) }]]);
    if (pref(u.id, 'remind_sms', false) && u.phone) runJobs([[outboxRec('sms', u.phone, 'Streak reminder', u, null), 'sms', { to: u.phone, ...mailer.T.streakSms(u, st.streak, need) }]]);
  }
  const nowMin = hr * 60 + now_.getUTCMinutes();
  for (const se of db.sessions) {   // study sessions starting within the hour
    if (se.reminded || se.date !== day) continue; const [h, m] = String(se.time).split(':').map(Number), mins = h * 60 + m - nowMin;
    if (!force && !(mins <= 60 && mins > -15)) continue; se.reminded = true; touch('sessions', se);
    for (const id of (se.rsvps || [])) if (id !== se.created_by && pref(id, 'remind', true) !== false) { notify(id, 'streak', `📅 "${se.title}" starts at ${se.time} today.`, '/sessions'); res.sessions++;
      const u = uidx.get(id); if (u && pref(id, 'remind_email', false) && u.email) runJobs([[outboxRec('email', u.email, 'Session reminder', u, null), 'email', { to: u.email, subject: `Reminder: ${se.title} at ${se.time}`, text: `Hi ${u.name}, your study session "${se.title}" starts today at ${se.time}. Open ${mailer.url()} to join.` }]]); }
  }
  return res;
}

/* ---------- applying client changes with authorization ---------- */
function applyOps(u, ops) {
  let rejected = 0; const X = () => ctx(u), my = { has: id => X().my.has(id) };
  const proj = id => X().proj.has(id), brd = id => X().brd.has(id);
  const canPut = (c, r, e) => { switch (c) {
    case 'messages': return r.sender_id === u && (!e || e.sender_id === u) && (!!e || spamOk(u)) && (r.group_id ? my.has(r.group_id) : typeof r.receiver_id === 'number' && r.receiver_id !== u && uidx.has(r.receiver_id) && !idx.blocks.has(r.receiver_id + ':' + u) && !idx.blocks.has(u + ':' + r.receiver_id) && (!!e || pref(r.receiver_id, 'dm', 'everyone') === 'everyone' || idx.follows.has(r.receiver_id + ':' + u) || uidx.get(u).role === 'admin'));
    case 'attempts': return r.user_id === u && !e && !r.verified && !r.late && (r.server_graded === true || r.practice === true);
    case 'members': return r.user_id === u && idx.courses.has(String(r.course_id));
    case 'notes': return r.user_id === u && (!e || e.user_id === u);
    case 'boards': return r.created_by === u && (!e || e.created_by === u);
    case 'quizzes': return r.created_by === u && (!e || e.created_by === u) && (!r.certified || (['teacher', 'school_admin', 'admin'].includes(uidx.get(u).role) && r.minutes > 0 && r.pass >= 1 && r.pass <= 100));
    case 'projects': return e ? e.members.includes(u) : r.created_by === u && Array.isArray(r.members);
    case 'tasks': return proj(r.project_id);
    case 'sessions': return my.has(r.course_id) && (!!e || r.created_by === u);
    case 'strokes': return brd(r.board_id);
    case 'follows': return !e && r.follower_id === u && r.following_id !== u && uidx.has(r.following_id) && r.id === u + ':' + r.following_id && !idx.blocks.has(r.following_id + ':' + u) && !idx.blocks.has(u + ':' + r.following_id);
    case 'blocks': return !e && r.blocker_id === u && r.blocked_id !== u && uidx.has(r.blocked_id) && r.id === u + ':' + r.blocked_id;
    case 'qstats': return r.user_id === u && typeof r.quiz_id === 'string' && r.quiz_id.length <= 40 && Number.isInteger(r.qi) && r.qi >= 0 && r.qi < 500 && r.id === u + ':' + r.quiz_id + ':' + r.qi && Number.isInteger(r.box) && r.box >= 1 && r.box <= 5 && r.right >= 0 && r.wrong >= 0 && r.right < 1e6 && r.wrong < 1e6 && String(r.topic || '').length <= 60 && String(r.qt || '').length <= 80;
    case 'courses': return !e && typeof r.course_name === 'string' && r.course_name.length > 0 && r.course_name.length <= 80;
    default: return false; } };
  const canDel = (c, e) => c === 'follows' ? e.follower_id === u : c === 'qstats' ? e.user_id === u : c === 'blocks' ? e.blocker_id === u : c === 'messages' ? e.sender_id === u : (c === 'boards' || c === 'quizzes') ? e.created_by === u : c === 'strokes' ? brd(e.board_id) : false;
  for (const op of ops) {
    if (!COLS.includes(op.c)) { rejected++; continue; }
    const c = op.c, ix = idx[c];
    for (const r of op.put || []) {
      if (!r || typeof r !== 'object' || JSON.stringify(r).length > 2e5) { rejected++; continue; }
      const k = keyOf(c, r), e = ix.get(String(k));
      if (k === undefined || !canPut(c, r, e)) { rejected++; continue; }
      if (c === 'messages') r.message = String(r.message || '').slice(0, 2000);
      if (c === 'notes') { r.type = ['achievement', 'streak', 'follow', 'certificate', 'warning', 'report', 'announcement'].includes(r.type) ? r.type : 'announcement'; r.link = /^\/(?!\/)/.test(String(r.link || '')) ? str(r.link, 160) : '/notifications'; r.message = str(r.message, 400); }
      if (c === 'attempts' && !e && Array.isArray(r.answers)) { // recompute the score from the server's answer key
        const z = idx.quizzes.get(String(r.quiz_id)); if (z && !z.certified) { let s = 0; z.questions.forEach((q, i) => { if (+r.answers[i] === q.a) s++; }); r.score = s; r.total = z.questions.length; r.server_graded = true; } delete r.answers;
      }
      const prev = e ? { ...e } : null;
      if (e) { for (const f in e) delete e[f]; Object.assign(e, r); touch(c, e); mark(c, e); } else { db[c].push(r); ix.set(String(k), r); touch(c, r); mark(c, r); if (c === 'follows' && pref(r.following_id, 'notify_follow')) notify(r.following_id, 'follow', `👋 ${uidx.get(u).name} started following you`, '/profile/' + u);
      if (c === 'blocks') [r.blocker_id + ':' + r.blocked_id, r.blocked_id + ':' + r.blocker_id].forEach(k => { const f = idx.follows.get(k); if (f) { idx.follows.delete(k); db.follows = db.follows.filter(x => x !== f); drop('follows', k, f); } }); }
      if (['members', 'projects', 'boards'].includes(c)) structVer++;
      trackActivity(c, r, prev);
    }
    const gone = new Set();
    for (const k of op.del || []) {
      const e = ix.get(String(k)); if (!e) continue;
      if (!canDel(c, e)) { rejected++; continue; }
      gone.add(String(k)); ix.delete(String(k)); drop(c, k, e); mark(c, e);
      if (c === 'boards') { db.strokes.filter(s => s.board_id === e.id).forEach(s => { drop('strokes', s.id, s); idx.strokes.delete(String(s.id)); }); db.strokes = db.strokes.filter(s => s.board_id !== e.id); structVer++; }
    }
    if (gone.size) db[c] = db[c].filter(x => !gone.has(String(keyOf(c, x))));
  }
  return rejected;
}

/* ---------- HTTP helpers ---------- */
const baseHeaders = () => {
  const h = { 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'", 'Cache-Control': 'no-store' };
  if (String(reqProto || '') === 'https' && !h['Strict-Transport-Security']) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
  return h;
};
let reqProto = '';
const send = (res, code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json', ...baseHeaders() }); res.end(JSON.stringify(obj)); };
const err = (res, code, msg) => send(res, code, { error: msg });
const readBody = req => new Promise((ok, no) => {
  const chunks = []; let bytes = 0;
  req.on('data', c => { bytes += c.length; if (bytes > 2e6) { no(Error('Too large')); req.destroy(); } else chunks.push(c); });
  req.on('end', () => { try { const s = Buffer.concat(chunks).toString('utf8'); ok(s ? JSON.parse(s) : {}); } catch { no(Error('Bad JSON')); } });
});
const cookieVal = (req, name) => { const c = String(req.headers.cookie || '').split(';'); for (const x of c) { const [k, ...v] = x.trim().split('='); if (k === name) return decodeURIComponent(v.join('=')); } return ''; };
const authUser = (req, url) => {
  const header = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  const t = header || (url.pathname === '/api/events' ? cookieVal(req, 'jekpe_sse') : '');
  if (!t) return 0; const s = db.tokens[hashToken(t)];
  if (!(s && s.exp > Date.now())) return 0; const us = uidx.get(s.uid); return us && !us.suspended ? s.uid : 0;
};
/* Drop streams whose token was revoked, expired, or whose account was suspended. */
setInterval(() => {
  for (const cl of [...clients]) {
    const s = db.tokens[cl.tokenHash]; const u = uidx.get(cl.u);
    if (!s || s.exp <= Date.now() || !u || u.suspended) { try { cl.res.end(); } catch {} clients.delete(cl); }
    else { try { cl.res.write(': ping\n\n'); } catch { clients.delete(cl); } }
  }
}, 25000).unref();

/* ---------- messaging outbox, spam guard, certificates, certified exams ---------- */
const msgRate = new Map(), MSG_RATE = +process.env.MSG_RATE || 60;
const spamOk = u => { const t = Date.now(), a = (msgRate.get(u) || []).filter(x => t - x < 60000); if (a.length >= MSG_RATE) return false; a.push(t); msgRate.set(u, a); return true; };
function outboxRec(ch, to, subject, user, inst, status = 'queued', error = '') { const o = { id: nid(), channel: ch, to, subject, user_id: user.id, institution_id: inst ? inst.id : null, status, error, created_at: now() }; db.outbox.push(o); idx.outbox.set(String(o.id), o); touch('outbox', o); return o; }
async function runJobs(jobs) {
  let i = 0; const pool = Array.from({ length: Math.min(8, jobs.length || 1) }, async () => {
    while (i < jobs.length) {
      const [rec, ch, msg] = jobs[i++];
      try { rec.status = (await mailer.send(ch, msg)) === 'console' ? 'recorded' : 'sent'; }
      catch (e) { rec.status = 'failed'; rec.error = String(e.message).slice(0, 160); }
      touch('outbox', rec);
    }
  });
  await Promise.all(pool); if (jobs.length) commit('');
}
function queueCredentials(list, want, inst) {   // list = [[user, plainTempPassword]]; the password is never stored in the outbox
  const jobs = [];
  for (const [u, pw] of list) {
    if (want.email && u.email) jobs.push([outboxRec('email', u.email, 'Account credentials', u, inst), 'email', { to: u.email, ...mailer.T.credEmail(u, pw) }]);
    if (want.sms) { if (u.phone) jobs.push([outboxRec('sms', u.phone, 'Account credentials', u, inst), 'sms', { to: u.phone, ...mailer.T.credSms(u, pw) }]); else outboxRec('sms', '', 'Account credentials', u, inst, 'skipped', 'no phone number'); }
  }
  runJobs(jobs);
}
const mkCode = () => { const h = crypto.randomBytes(5).toString('hex').toUpperCase(); return 'JEK-' + h.slice(0, 5) + '-' + h.slice(5); };
function mkCert(user, o) {
  const c = { id: o.id || nid(), user_id: user.id, title: o.title, course: o.course || '', type: o.type, remarks: o.remarks || '', score: o.score == null ? null : o.score, quiz_id: o.quiz_id == null ? null : o.quiz_id, issuer_id: o.issuer.id, issuer_name: o.issuer.name, issuer_role: o.issuer.role, institution: user.school, code: mkCode(), issued_at: now(), revoked: false };
  db.certificates.push(c); idx.certificates.set(String(c.id), c); touch('certificates', c); notify(user.id, 'certificate', `🎓 You received a certificate: ${c.title}`, '/certificate/' + c.id);
  if (pref(user.id, 'email_certs') && user.email) runJobs([[outboxRec('email', user.email, 'Certificate', user, null), 'email', { to: user.email, ...mailer.T.certEmail(user, c) }]]);
  return c;
}
const SCALE = process.env.NODE_ENV === 'production' ? 1 : (+process.env.EXAM_SCALE || 1), REASONS = ['harassment', 'inappropriate', 'spam', 'cheating', 'other'], CTYPES = ['completion', 'excellence', 'participation', 'custom'];
/* Exam sessions are persisted server-side so restarts and extra app instances cannot lose or forge them. */
setInterval(() => { const t = Date.now(); for (const e of [...db.exams]) if (e.expires < t) { drop('exams', e.id, e); idx.exams.delete(String(e.id)); db.exams = db.exams.filter(x => x !== e); commit(''); } }, 60000).unref();

async function api(req, res, url) {
  const p = url.pathname, POST = req.method === 'POST', u = authUser(req, url), origin = p === '/api/sync' ? String(req.headers['x-client-id'] || '') : ''; // only /api/sync callers already hold their own change; server-side actions are echoed to everyone
  if (p === '/api/public') return send(res, 200, { users: db.users.length, courses: db.courses.length, projects: db.projects.length });
  if (process.env.JEKPE_TEST && process.env.NODE_ENV !== 'production' && isLoopback(req.socket.remoteAddress) && p === '/api/_test/day' && POST) { testDay = (await readBody(req)).day || null; return send(res, 200, { day: today() }); }   // tests only
  if (p === '/api/institutions') return send(res, 200, db.institutions.map(i => clean('institutions', i)));
  if (p === '/api/signup' && POST) {
    const b = await readBody(req), pw = String(b.password || ''), email = str(b.email, 254).toLowerCase(), name = str(b.name, 100), programme = str(b.programme, 100), year = str(b.year, 40), code = str(b.join_code, 20).toUpperCase();
    const inst = code ? db.institutions.find(i => i.code === code) : null; if (code && !inst) return err(res, 400, 'That institution code is not valid. Please check it with your school.');
    const school = inst ? inst.name : str(b.school, 120), level = inst ? inst.type : str(b.level, 20);
    if (![name, email, pw, school, level, programme, year].every(Boolean)) return err(res, 400, 'Please complete all fields.');
    if (!validEmail(email)) return err(res, 400, 'Please enter a valid email address.');
    if (pw.length < 8) return err(res, 400, 'Password must contain at least 8 characters.');
    if (!['SHS', 'Tertiary'].includes(level)) return err(res, 400, 'Please select a valid education level.');
    if (emailIdx.has(email)) return err(res, 409, 'This email is already registered. Please log in instead.');
    /* Roles are never taken from the signup form. Teachers/admins are appointed by an existing admin or school admin. */
    const user = mkUser({ name, email, password: await hashPw(pw), school, level, programme, year, role: 'student', institution_id: inst ? inst.id : null, verified: !!inst });
    addUser(user); touch('users', user); commit(origin); return send(res, 201, { ok: true, verified: !!inst });
  }
  if (p === '/api/login' && POST) {
    const ip = String(req.socket.remoteAddress || ''), b = await readBody(req), email = str(b.email, 254).toLowerCase();
    if (bump(hits, 'login-ip:' + ip, 30, 600000)) return err(res, 429, 'Too many login attempts from this network. Try again later.');
    if (bump(fails, 'login-account:' + email, 10, 600000)) return err(res, 429, 'Too many attempts for this account. Try again in ten minutes.');
    const user = emailIdx.get(email);
    if (!user || !(await checkPw(String(b.password || ''), user.password))) return err(res, 401, 'Incorrect email or password.');
    if (user.suspended) return err(res, 403, 'This account has been suspended. Please contact your school administrator.');
    fails.delete('login-account:' + email);
    for (const t in db.tokens) if (db.tokens[t].exp < Date.now()) { delete db.tokens[t]; drop('tokens', t); }
    const token = crypto.randomBytes(32).toString('hex'), h = hashToken(token);
    db.tokens[h] = { uid: user.id, exp: Date.now() + 864e5 }; touch('tokens', { token: h, ...db.tokens[h] }); commit(origin);
    const secure = reqProto === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `jekpe_sse=${token}; Path=/api/events; HttpOnly; SameSite=Strict${secure}; Max-Age=86400`);
    return send(res, 200, { token, uid: user.id, must_reset: !!user.must_reset });
  }
  if (p === '/api/verify') {
    const code = str(url.searchParams.get('code'), 30).toUpperCase(), c = db.certificates.find(x => x.code === code);
    return send(res, 200, c ? { valid: !c.revoked, revoked: c.revoked, name: (uidx.get(c.user_id) || {}).name, title: c.title, course: c.course, type: c.type, issuer_name: c.issuer_name, issuer_role: c.issuer_role, institution: c.institution, issued_at: c.issued_at, score: c.score, code: c.code } : { valid: false });
  }
  if (!u) return err(res, 401, 'Please log in to continue.');
  const me = uidx.get(u), sa = me.role === 'school_admin' && me.institution_id ? idx.institutions.get(String(me.institution_id)) : null;
  const readOnlyWhileReset = ['/api/password', '/api/logout', '/api/state', '/api/events', '/api/profile', '/api/public'];
  if (me.must_reset && !readOnlyWhileReset.includes(p)) return err(res, 403, 'You must choose a new password before using JEKPE.');
  if (p === '/api/logout' && POST) {
    const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
    if (t && db.tokens[hashToken(t)]) { delete db.tokens[hashToken(t)]; drop('tokens', hashToken(t)); }
    for (const cl of [...clients]) if (cl.u === u) { try { cl.res.end(); } catch {} clients.delete(cl); }
    res.setHeader('Set-Cookie', 'jekpe_sse=; Path=/api/events; HttpOnly; SameSite=Strict; Max-Age=0');
    commit(origin); return send(res, 200, { ok: true });
  }
  if (p === '/api/password' && POST) {
    const b = await readBody(req), next = String(b.next || '');
    if (!(await checkPw(String(b.current || ''), me.password))) return err(res, 400, 'Current password is incorrect.');
    if (next.length < 8) return err(res, 400, 'New password must contain at least 8 characters.');
    me.password = await hashPw(next); me.must_reset = false; touch('users', me); revokeUser(u);
    res.setHeader('Set-Cookie', 'jekpe_sse=; Path=/api/events; HttpOnly; SameSite=Strict; Max-Age=0');
    commit(origin); return send(res, 200, { ok: true });
  }
  if (p === '/api/profile' && POST) {
    const b = await readBody(req), upd = {};
    if (b.name !== undefined) { const n = str(b.name, 100); if (!n) return err(res, 400, 'Name cannot be empty.'); upd.name = n; }
    if (b.bio !== undefined) upd.bio = str(b.bio, 280);
    if (b.phone !== undefined) { const ph = b.phone === '' ? '' : mailer.phone(b.phone); if (b.phone !== '' && !ph) return err(res, 400, 'Enter a valid phone number, for example 0244123456.'); upd.phone = ph; }
    if (b.interests !== undefined) upd.interests = (Array.isArray(b.interests) ? b.interests : String(b.interests).split(',')).map(x => str(x, 24)).filter(Boolean).slice(0, 8);
    if (b.avatar) { const col = String(b.avatar.color || ''); if (col && !/^#[0-9a-fA-F]{6}$/.test(col)) return err(res, 400, 'Invalid avatar colour.'); upd.avatar = { emoji: str(b.avatar.emoji, 8), color: col }; }
    const before = pref(u, 'show_achievements');
    if (b.prefs) { const pr = { ...(me.prefs || {}) }, q = b.prefs; if (typeof q.show_achievements === 'boolean') pr.show_achievements = q.show_achievements; if (typeof q.notify_follow === 'boolean') pr.notify_follow = q.notify_follow; if (['everyone', 'following'].includes(q.dm)) pr.dm = q.dm; if (typeof q.email_certs === 'boolean') pr.email_certs = q.email_certs;
      for (const k of ['remind', 'remind_email', 'remind_sms']) if (typeof q[k] === 'boolean') pr[k] = q[k]; if ([1, 3, 5, 10].includes(+q.daily_goal)) pr.daily_goal = +q.daily_goal; upd.prefs = pr; }
    Object.assign(me, upd); touch('users', me); if (pref(u, 'show_achievements') !== before) forceAll = true; commit(origin); return send(res, 200, { ok: true });
  }
  if (p === '/api/logout-all' && POST) { for (const k in db.tokens) if (db.tokens[k].uid === u) { delete db.tokens[k]; drop('tokens', k); } commit(origin); return send(res, 200, { ok: true }); }
  if (p === '/api/report' && POST) {
    const b = await readBody(req), reason = REASONS.includes(b.reason) ? b.reason : 'other'; let target, snap = null;
    if (b.type === 'message') { const m = idx.messages.get(String(b.id)); if (!m || !visible('messages', m, u, ctx(u))) return err(res, 404, 'Message not found.'); if (m.sender_id === u) return err(res, 400, 'You cannot report your own message.'); target = m.sender_id; snap = { text: str(m.message, 500), group_id: m.group_id, receiver_id: m.receiver_id }; }
    else if (b.type === 'user') { target = +b.id; if (!uidx.has(target) || target === u) return err(res, 400, 'Invalid user.'); } else return err(res, 400, 'Unknown report type.');
    if (db.reports.filter(r => r.reporter_id === u && r.at_ms > Date.now() - 36e5).length >= 10) return err(res, 429, 'You have sent many reports recently. Please try again later.');
    if (db.reports.some(r => r.reporter_id === u && r.type === b.type && String(r.target_id) === String(b.type === 'message' ? b.id : target) && r.status === 'open')) return err(res, 409, 'You have already reported this. A moderator will review it.');
    const rep = { id: nid(), reporter_id: u, type: b.type, target_id: b.type === 'message' ? +b.id : target, target_user_id: target, reason, details: str(b.details, 300), snapshot: snap, status: 'open', institution_id: uidx.get(target).institution_id || null, created_at: now(), at_ms: Date.now() };
    db.reports.push(rep); idx.reports.set(String(rep.id), rep); touch('reports', rep);
    db.users.filter(x => x.role === 'admin' || (x.role === 'school_admin' && x.institution_id && x.institution_id === rep.institution_id)).slice(0, 50).forEach(x => notify(x.id, 'report', `🚩 New ${reason} report to review`, '/moderation'));
    commit(origin); return send(res, 200, { ok: true });
  }
  if (p.startsWith('/api/mod/')) {
    if (me.role !== 'admin' && !sa) return err(res, 403, 'Moderators only.'); const scope = r => me.role === 'admin' || r.institution_id === sa.id;
    if (p === '/api/mod/reports') { const all = url.searchParams.get('status') === 'all'; return send(res, 200, db.reports.filter(r => scope(r) && (all || r.status === 'open')).slice(-100).reverse().map(r => ({ ...r, reporter: (uidx.get(r.reporter_id) || {}).name, target: (uidx.get(r.target_user_id) || {}).name }))); }
    if (p === '/api/mod/act' && POST) {
      const b = await readBody(req), r = idx.reports.get(String(b.id)); if (!r || !scope(r)) return err(res, 404, 'Report not found.'); if (r.status !== 'open') return err(res, 409, 'This report was already handled.');
      const note = str(b.note, 300), t = uidx.get(r.target_user_id);
      switch (b.action) {
        case 'dismiss': r.status = 'dismissed'; break;
        case 'resolve': r.status = 'resolved'; break;
        case 'warn': if (t) notify(t.id, 'warning', `⚠️ Moderator notice: ${note || 'Please follow the community rules.'}`, '/settings'); r.status = 'resolved'; break;
        case 'delete_message': { const m = r.type === 'message' && idx.messages.get(String(r.target_id)); if (m) { idx.messages.delete(String(m.id)); db.messages = db.messages.filter(x => x !== m); drop('messages', m.id, m); } r.status = 'resolved'; break; }
        case 'suspend': if (!t || t.role === 'admin' || (me.role !== 'admin' && !(t.institution_id === sa.id && ['student', 'teacher'].includes(t.role)))) return err(res, 403, 'You cannot suspend this account.');
          t.suspended = true; revokeUser(t.id); touch('users', t); r.status = 'resolved'; break;
        default: return err(res, 400, 'Unknown action.');
      }
      Object.assign(r, { action: b.action, note, handled_by: me.name, handled_at: now() }); touch('reports', r);
      notify(r.reporter_id, 'report', `✅ Your report was reviewed (${r.status}). Thank you for keeping JEKPE safe.`, '/notifications');
      audit(me, 'moderation', `${b.action} report ${r.id} → ${t ? t.email : '?'}`); commit(origin); return send(res, 200, { ok: true });
    }
    return err(res, 404, 'Not found');
  }
  if (p === '/api/certificates/issue' && POST) {
    if (!['admin', 'school_admin', 'teacher'].includes(me.role)) return err(res, 403, 'Only teachers, lecturers and administrators can issue certificates.');
    const b = await readBody(req), ids = [...new Set((Array.isArray(b.user_ids) ? b.user_ids : []).map(Number))].slice(0, 200), title = str(b.title, 120), type = CTYPES.includes(b.type) ? b.type : 'custom';
    if (!title || !ids.length) return err(res, 400, 'Enter a title and choose at least one student.');
    const mine = new Set(db.members.filter(m => m.user_id === u).map(m => m.course_id));
    const allowed = t => me.role === 'admin' || (sa && t.institution_id === sa.id) || (me.role === 'teacher' && db.members.some(m => m.user_id === t.id && mine.has(m.course_id)));
    let n = 0, skipped = 0; for (const id of ids) { const t = uidx.get(id); if (!t || t.id === u || !allowed(t)) { skipped++; continue; } mkCert(t, { title, type, course: str(b.course, 120), remarks: str(b.remarks, 240), issuer: me }); n++; }
    audit(me, 'certificates', `"${title}" → ${n} issued, ${skipped} skipped`); commit(origin); return send(res, 200, { issued: n, skipped });
  }
  if (p === '/api/certificates/revoke' && POST) {
    const b = await readBody(req), c = idx.certificates.get(String(b.id)); if (!c || !(c.issuer_id === u || me.role === 'admin')) return err(res, 404, 'Certificate not found.');
    c.revoked = true; touch('certificates', c); audit(me, 'certificate-revoked', c.code); commit(origin); return send(res, 200, { ok: true });
  }
  /* Server-graded timed practice exams. Answers never leave the server; no certificate is issued. */
  if (p === '/api/quiz/start' && POST) {
    const b = await readBody(req), z = idx.quizzes.get(String(b.quiz_id));
    if (!z || !z.minutes || z.certified || !visible('quizzes', z, u, ctx(u))) return err(res, 404, 'Timed quiz not found.');
    const order = z.questions.map((_, i) => i).sort(() => Math.random() - .5), token = crypto.randomBytes(18).toString('hex'), start = Date.now(), limit = z.minutes * 60000 * SCALE;
    const ses = { id: token, token, kind: 'quiz', u, qid: z.id, start, deadline: start + limit + 8000 * SCALE, expires: start + limit + 600000, order };
    db.exams.push(ses); idx.exams.set(token, ses); touch('exams', ses); commit(origin);
    return send(res, 200, { token, minutes: z.minutes, title: z.title, questions: order.map(i => ({ i, q: z.questions[i].q, opts: z.questions[i].opts })) });
  }
  if (p === '/api/quiz/submit' && POST) {
    const b = await readBody(req), ses = idx.exams.get(String(b.token));
    if (!ses || ses.kind !== 'quiz' || ses.u !== u) return err(res, 404, 'Quiz session not found or expired.');
    idx.exams.delete(String(b.token)); drop('exams', ses.id, ses); db.exams = db.exams.filter(x => x !== ses);
    const z = idx.quizzes.get(String(ses.qid)); if (!z) return err(res, 404, 'This quiz no longer exists.');
    const late = Date.now() > ses.deadline, ans = b.answers || {}; let score = 0;
    z.questions.forEach((q, i) => { if (!late && +ans[i] === q.a) score++; });
    const total = z.questions.length, pct = Math.round(score / total * 100), secs = Math.min(Math.round((Date.now() - ses.start) / 1000 / SCALE), z.minutes * 60);
    const at = { id: nid(), user_id: u, quiz_id: String(z.id), score, total, secs, exam: true, server_graded: true, verified: false, late, created_at: now(), ms: Date.now() };
    db.attempts.push(at); idx.attempts.set(String(at.id), at); touch('attempts', at); mark('attempts', at); activity(u, 'attempts');
    commit(origin); return send(res, 200, { score, total, pct, late, secs, review: z.questions.map((q, i) => ({ q: q.q, opts: q.opts, correct: q.a, yours: ans[i] == null ? null : +ans[i], why: q.why || '' })) });
  }
  if (p === '/api/exam/start' && POST) {
    const b = await readBody(req), z = idx.quizzes.get(String(b.quiz_id)); if (!z || !z.certified || !visible('quizzes', z, u, ctx(u))) return err(res, 404, 'Certified exam not found.');
    if (db.attempts.filter(a => a.user_id === u && a.quiz_id === String(z.id) && a.verified && a.ms > Date.now() - 864e5).length >= 3) return err(res, 429, 'You have used all 3 attempts for today. Try again tomorrow.');
    const order = z.questions.map((_, i) => i).sort(() => Math.random() - .5), token = crypto.randomBytes(18).toString('hex'), start = Date.now(), limit = z.minutes * 60000 * SCALE;
    const ses = { id: token, token, u, qid: z.id, start, deadline: start + limit + 8000 * SCALE, expires: start + limit + 600000 };
    db.exams.push(ses); idx.exams.set(token, ses); touch('exams', ses); commit(origin);
    return send(res, 200, { token, minutes: z.minutes, pass: z.pass, title: z.title, questions: order.map(i => ({ i, q: z.questions[i].q, opts: z.questions[i].opts })) });
  }
  if (p === '/api/exam/submit' && POST) {
    const b = await readBody(req), ses = idx.exams.get(String(b.token)); if (!ses || ses.u !== u) return err(res, 404, 'Exam session not found or expired.');
    idx.exams.delete(String(b.token)); drop('exams', ses.id, ses); db.exams = db.exams.filter(x => x !== ses);
    const z = idx.quizzes.get(String(ses.qid)); if (!z) return err(res, 404, 'This exam no longer exists.');
    const late = Date.now() > ses.deadline, ans = b.answers || {}; let score = 0;
    const review = z.questions.map((q, i) => { const mine = ans[i] === undefined || ans[i] === null ? null : +ans[i]; if (!late && mine === q.a) score++; return { q: q.q, opts: q.opts, correct: q.a, yours: mine, why: q.why || '' }; });
    const total = z.questions.length, pct = Math.round(score / total * 100), secs = Math.min(Math.round((Date.now() - ses.start) / 1000 / SCALE), z.minutes * 60), passed = !late && pct >= z.pass;
    const at = { id: nid(), user_id: u, quiz_id: String(z.id), score, total, secs, exam: true, verified: true, late, created_at: now(), ms: Date.now() }; db.attempts.push(at); idx.attempts.set(String(at.id), at); touch('attempts', at); mark('attempts', at); activity(u, 'attempts');
    const cid = u + ':exam:' + z.id; let cert = idx.certificates.get(cid) || null;
    if (passed && !cert) cert = mkCert(me, { id: cid, title: z.title, course: (db.courses.find(c => c.id === z.course_id) || {}).course_name || '', type: 'exam', score: pct, quiz_id: z.id, issuer: uidx.get(z.created_by) || me });
    commit(origin); return send(res, 200, { score, total, pct, passed, late, secs, pass: z.pass, review, certificate: passed && cert ? cert.id : null });
  }
  if (p === '/api/announce' && POST) {
    const b = await readBody(req), title = str(b.title, 80), msg = str(b.message, 240); let to;
    if (!msg) return err(res, 400, 'Write a message first.');
    if (b.scope === 'course') {
      const cid = +b.target, isMem = db.members.some(m => m.user_id === u && m.course_id === cid);
      if (me.role !== 'admin' && !(me.role === 'teacher' && isMem)) return err(res, 403, 'Only teachers who belong to this course can announce to it.');
      to = db.members.filter(m => m.course_id === cid).map(m => m.user_id);
    } else if (b.scope === 'institution' && (me.role === 'admin' || sa)) {
      const iid = me.role === 'admin' ? +b.target : sa.id; to = db.users.filter(x => x.institution_id === iid).map(x => x.id);
    } else {
      if (me.role !== 'admin') return err(res, 403, 'Only administrators can announce platform-wide.');
      to = db.users.filter(x => b.scope === 'all' || (b.scope === 'school' && x.school === b.target) || (b.scope === 'level' && x.level === b.target)).map(x => x.id);
    }
    to = [...new Set(to)].filter(id => id !== u);
    to.forEach(id => { const n = { id: nid(), user_id: id, type: 'announcement', message: `📢 ${title ? title + ': ' : ''}${msg}`, link: '/notifications', read: false, created_at: now() }; db.notes.push(n); idx.notes.set(String(n.id), n); touch('notes', n); });
    audit(me, 'announce', `${b.scope}${b.target ? ':' + b.target : ''} → ${to.length} users`); commit(origin); return send(res, 200, { sent: to.length });
  }
  /* ---- V11 school-management records, all persisted in JEKPE's existing collections ---- */
  if (p === '/api/school/data') {
    if (!['admin', 'school_admin', 'teacher'].includes(me.role)) return err(res, 403, 'School staff only.');
    const iid = schoolTarget(me, { institution_id: url.searchParams.get('institution_id') });
    const inst = idx.institutions.get(String(iid)); if (!inst || !iid) return err(res, 404, 'Institution not found.');
    const scoped = a => a.filter(x => x.institution_id === iid);
    const students = scoped(db.users).filter(u => u.role === 'student').sort((a, b) => a.name.localeCompare(b.name)).map(publicSchoolUser);
    const teachers = scoped(db.users).filter(u => u.role === 'teacher').sort((a, b) => a.name.localeCompare(b.name)).map(publicSchoolUser);
    const classes = scoped(db.courses).filter(c => c.kind === 'class').sort((a, b) => String(a.course_name).localeCompare(String(b.course_name)));
    const enrollments = scoped(db.members).slice(-1000);
    const attendance = scoped(db.attempts).filter(a => a.kind === 'attendance').slice(-800).reverse();
    const assessments = scoped(db.attempts).filter(a => a.kind === 'assessment').slice(-800).reverse();
    const reports = scoped(db.certificates).filter(c => c.kind === 'report_card' || c.type === 'report_card').slice(-200).reverse();
    const announcements = scoped(db.notes).filter(n => n.school_record && n.type === 'announcement').slice(-50).reverse();
    return send(res, 200, { institution: me.role === 'teacher' ? clean('institutions', inst) : { ...inst }, students, teachers, classes, enrollments, attendance, assessments, reports, announcements,
      stats: { students: students.length, teachers: teachers.length, classes: classes.length, attendance: attendance.length, assessments: assessments.length, reports: reports.length } });
  }
  if (p === '/api/school/profile' && POST) {
    if (!['admin', 'school_admin'].includes(me.role)) return err(res, 403, 'Only school administrators can edit school settings.');
    const b = await readBody(req), iid = schoolTarget(me, b), inst = idx.institutions.get(String(iid));
    if (!inst || !iid) return err(res, 404, 'Institution not found.');
    const name = str(b.name, 120); if (!name) return err(res, 400, 'Enter the school name.');
    Object.assign(inst, { name, region: str(b.region, 60) || inst.region, address: str(b.address, 200), district: str(b.district, 80), circuit: str(b.circuit, 80),
      community: str(b.community, 80), digital_address: str(b.digital_address, 100), phone: str(b.phone, 30), email: str(b.email, 254).toLowerCase(),
      headmaster: str(b.headmaster, 100), pass_mark: Math.max(0, Math.min(100, Number(b.pass_mark) || 0)), updated_at: now() });
    db.users.filter(u => u.institution_id === iid).forEach(u => { if (u.school !== name) { u.school = name; touch('users', u); } });
    touch('institutions', inst); audit(me, 'school-profile', name); commit(origin); return send(res, 200, { institution: { ...inst } });
  }
  if (p === '/api/school/student' && POST) {
    if (!['admin', 'school_admin'].includes(me.role)) return err(res, 403, 'Only school administrators can add students.');
    const b = await readBody(req), iid = schoolTarget(me, b), inst = idx.institutions.get(String(iid)); if (!inst || !iid) return err(res, 404, 'Institution not found.');
    const email = str(b.email, 254).toLowerCase(), name = str(b.name, 100), phone = mailer.phone(b.phone);
    const old = b.id ? uidx.get(+b.id) : null;
    if (b.id && (!old || old.institution_id !== iid || old.role !== 'student')) return err(res, 404, 'Student not found in your institution.');
    if (!old && (!name || !validEmail(email))) return err(res, 400, 'Enter the learner’s full name and a valid email address.');
    if (old && email && !validEmail(email)) return err(res, 400, 'Enter a valid email address.');
    const wantedEmail = email || (old && old.email) || '';
    if (emailIdx.has(wantedEmail) && emailIdx.get(wantedEmail) !== old) return err(res, 409, 'That email already belongs to another account.');
    const sno = str(b.student_no, 40);
    if (sno && db.users.some(x => x.institution_id === iid && x.student_no === sno && x !== old)) return err(res, 409, 'That admission number is already used in this school.');
    let user, pw = null;
    if (old) {
      if (name) old.name = name;
      if (wantedEmail !== old.email) { emailIdx.delete(old.email); old.email = wantedEmail; emailIdx.set(wantedEmail, old); }
      if (b.phone !== undefined) old.phone = phone || '';
      for (const f of SCHOOL_STUDENT_FIELDS) if (b[f] !== undefined) old[f] = str(b[f], f === 'address' || f === 'digital_address' ? 200 : 100);
      if (b.level && SCHOOL_LEVELS.includes(b.level)) old.level = b.level;
      touch('users', old); user = old;
    } else {
      pw = tempPw();
      const extra = {}; for (const f of SCHOOL_STUDENT_FIELDS) if (b[f] !== undefined) extra[f] = str(b[f], f === 'address' || f === 'digital_address' ? 200 : 100);
      user = mkUser({ name, email: wantedEmail, password: await hashPw(pw), phone, school: inst.name, level: SCHOOL_LEVELS.includes(b.level) ? b.level : inst.type,
        programme: str(b.programme, 100) || '—', year: str(b.year, 40) || '—', role: 'student', institution_id: iid, verified: true, must_reset: true,
        created_by: me.id, ...extra });
      addUser(user); touch('users', user); queueCredentials([[user, pw]], b.notify || { email: true, sms: false }, inst);
    }
    audit(me, 'school-student', `${old ? 'updated' : 'admitted'} ${user.name} (${user.student_no || user.email})`); commit(origin);
    return send(res, 200, { student: publicSchoolUser(user), ...(pw ? { password: pw } : {}) });
  }
  if (p === '/api/school/class' && POST) {
    if (!['admin', 'school_admin'].includes(me.role)) return err(res, 403, 'Only school administrators can manage classes.');
    const b = await readBody(req), iid = schoolTarget(me, b), inst = idx.institutions.get(String(iid)); if (!inst || !iid) return err(res, 404, 'Institution not found.');
    const name = str(b.name || b.course_name, 80); if (!name) return err(res, 400, 'Enter a class name.');
    const subjects = (Array.isArray(b.subjects) ? b.subjects : String(b.subjects || '').split(',')).map(x => str(x, 80)).filter(Boolean).slice(0, 20);
    if (!subjects.length) return err(res, 400, 'Choose at least one subject for this class.');
    const teacher = b.teacher_id ? uidx.get(+b.teacher_id) : null;
    if (b.teacher_id && (!teacher || teacher.institution_id !== iid || teacher.role !== 'teacher')) return err(res, 400, 'Choose a teacher from your institution.');
    const id = b.id ? +b.id : nid(), old = b.id ? idx.courses.get(String(id)) : null;
    if (b.id && !schoolClass(iid, id)) return err(res, 404, 'Class not found in your institution.');
    const c = { ...(old || {}), id, course_name: name, code: str(b.code || b.class_code, 30) || name.slice(0, 24), kind: 'class', school_record: true,
      institution_id: iid, school: inst.name, level: SCHOOL_LEVELS.includes(b.level) ? b.level : inst.type, programme: str(b.programme, 100), subjects,
      teacher_id: teacher ? teacher.id : null, teacher_name: teacher ? teacher.name : '', room: str(b.room, 40), term: str(b.term, 20), academic_year: str(b.academic_year, 20),
      updated_by: me.id, updated_at: now() };
    schoolUpsert('courses', c); audit(me, 'school-class', `${name} · ${subjects.length} subjects`); commit(origin); return send(res, 200, { class: c });
  }
  if (p === '/api/school/enroll' && POST) {
    if (!['admin', 'school_admin', 'teacher'].includes(me.role)) return err(res, 403, 'School staff only.');
    const b = await readBody(req), iid = schoolTarget(me, b), c = schoolClass(iid, b.class_id);
    if (!c) return err(res, 404, 'Class not found in your institution.');
    const ids = [...new Set((Array.isArray(b.student_ids) ? b.student_ids : []).map(Number))].slice(0, 200);
    let n = 0;
    for (const sid of ids) { const st = schoolStudent(iid, sid); if (!st) continue;
      const m = { ...(idx.members.get(sid + ':' + c.id) || {}), user_id: st.id, course_id: c.id, role: 'student', institution_id: iid, school_record: true,
        class_name: c.course_name, subjects: c.subjects || [], student_no: st.student_no || '', term: str(b.term || c.term, 20), academic_year: str(b.academic_year || c.academic_year, 20),
        updated_by: me.id, updated_at: now() };
      schoolUpsert('members', m); st.class_name = c.course_name; touch('users', st); n++;
    }
    audit(me, 'school-enrol', `${c.course_name}: ${n} learners`); commit(origin); return send(res, 200, { enrolled: n });
  }
  if (p === '/api/school/attendance' && POST) {
    if (!['admin', 'school_admin', 'teacher'].includes(me.role)) return err(res, 403, 'School staff only.');
    const b = await readBody(req), iid = schoolTarget(me, b), c = schoolClass(iid, b.class_id);
    if (!c) return err(res, 404, 'Class not found in your institution.');
    const date = str(b.date, 10); if (!schoolDate(date)) return err(res, 400, 'Choose a valid attendance date.');
    const subject = str(b.subject, 80) || (c.subjects || [])[0] || ''; if (!subject) return err(res, 400, 'Choose a subject.');
    const week = Math.max(1, Math.min(20, +b.week || 1)), term = str(b.term || c.term, 20) || '1';
    const rows = Array.isArray(b.records) ? b.records.slice(0, 200) : []; let saved = 0;
    for (const row of rows) { const st = schoolStudent(iid, row && row.student_id); if (!st) continue;
      const status = ['Present', 'Absent', 'Late', 'Excused'].includes(row.status) ? row.status : 'Present';
      const id = `att:${iid}:${c.id}:${subject}:${date}:${st.id}`, old = idx.attempts.get(id);
      schoolUpsert('attempts', { ...(old || {}), id, user_id: st.id, student_id: st.id, institution_id: iid, course_id: c.id, class_id: c.id, class_name: c.course_name,
        subject, term, week, date, status, remark: str(row.remark, 200), kind: 'attendance', school_record: true,
        score: status === 'Present' ? 1 : 0, total: 1, verified: true, server_graded: true, recorded_by: me.id,
        created_at: (old && old.created_at) || now(), updated_at: now() }); saved++;
    }
    audit(me, 'school-attendance', `${c.course_name} · ${subject} · ${date} · ${saved} learners`); commit(origin); return send(res, 200, { saved });
  }
  if (p === '/api/school/assessment' && POST) {
    if (!['admin', 'school_admin', 'teacher'].includes(me.role)) return err(res, 403, 'School staff only.');
    const b = await readBody(req), iid = schoolTarget(me, b), st = schoolStudent(iid, b.student_id), c = schoolClass(iid, b.class_id);
    if (!st || !c) return err(res, 404, 'Learner or class not found in your institution.');
    const subject = str(b.subject, 80) || (c.subjects || [])[0] || ''; if (!subject) return err(res, 400, 'Choose a subject.');
    const num = (v, max) => Math.max(0, Math.min(max, Number(v) || 0));
    const tests = [1, 2, 3, 4].map(i => num(b['test' + i], 25)), exam = num(b.exam, 100);
    const parts = tests.some(Boolean) || exam > 0;
    const totalA = tests.reduce((a, x) => a + x, 0), totalB = exam;
    const pct = parts ? Math.round(totalA * .5 + totalB * .5) : Math.round(num(b.score, num(b.total, 100)) / Math.max(1, num(b.total, 100)) * 100);
    const type = str(b.type, 40) || 'SBA', term = str(b.term || c.term, 20) || '1', week = Math.max(1, Math.min(20, +b.week || 1));
    const id = `sba:${iid}:${c.id}:${subject}:${term}:${week}:${type}:${st.id}`, old = idx.attempts.get(id);
    const rec = { ...(old || {}), id, user_id: st.id, student_id: st.id, institution_id: iid, course_id: c.id, class_id: c.id, class_name: c.course_name, subject, term, week, type,
      title: str(b.title, 100) || `${subject} ${type}`, test1: tests[0], test2: tests[1], test3: tests[2], test4: tests[3], exam, total_a: totalA, total_b: totalB,
      score: pct, total: 100, percent: pct, grade: schoolGrade(pct), position: str(b.position, 30), remark: str(b.remark, 240),
      kind: 'assessment', school_record: true, verified: true, server_graded: true, recorded_by: me.id,
      created_at: (old && old.created_at) || now(), updated_at: now() };
    schoolUpsert('attempts', rec); audit(me, 'school-assessment', `${st.name} · ${subject} · ${pct}%`); commit(origin); return send(res, 200, { assessment: rec });
  }
  if (p === '/api/school/report' && POST) {
    if (!['admin', 'school_admin', 'teacher'].includes(me.role)) return err(res, 403, 'School staff only.');
    const b = await readBody(req), iid = schoolTarget(me, b), st = schoolStudent(iid, b.student_id), c = schoolClass(iid, b.class_id);
    if (!st || !c) return err(res, 404, 'Learner or class not found in your institution.');
    const inst = idx.institutions.get(String(iid));
    const term = str(b.term, 20) || '1', year = str(b.academic_year, 20) || String(new Date().getFullYear());
    const subjects = (Array.isArray(b.subjects) ? b.subjects : []).slice(0, 20).map(s => { const total = Math.max(1, Math.min(100, Number(s && s.total) || 100)), score = Math.max(0, Math.min(total, Number(s && s.score) || 0)), pct = Math.round(score / total * 100);
      return { subject: str(s.subject, 80), score, total, percent: pct, grade: schoolGrade(pct), remark: str(s.remark, 160) }; }).filter(s => s.subject);
    const average = subjects.length ? Math.round(subjects.reduce((a, s) => a + s.percent, 0) / subjects.length) : 0;
    const id = `rc:${iid}:${st.id}:${term}:${year}`, old = idx.certificates.get(id);
    const rec = { ...(old || {}), id, user_id: st.id, title: str(b.title, 120) || `${term} Report Card — ${year}`, type: 'report_card', kind: 'report_card', school_record: true,
      course: c.course_name, class_name: c.course_name, institution: inst ? inst.name : st.school, institution_id: iid, term, academic_year: year, subjects,
      score: average, total: 100, grade: schoolGrade(average), position: str(b.position, 30), remarks: str(b.remark, 400),
      issuer_id: me.id, issuer_name: me.name, issuer_role: me.role, code: (old && old.code) || mkCode(), issued_at: (old && old.issued_at) || now(), revoked: false,
      recorded_by: me.id, updated_at: now() };
    schoolUpsert('certificates', rec);
    if (!old) notify(st.id, 'certificate', `📄 Your ${term} report card is ready.`, '/certificate/' + encodeURIComponent(id));
    audit(me, 'school-report', `${st.name} · ${term} ${year} · ${average}%`); commit(origin); return send(res, 200, { report: rec });
  }
  if (p.startsWith('/api/school/')) {
    if (!sa) return err(res, 403, 'School administrators only.');
    if (p === '/api/school/info') return send(res, 200, { institution: sa });
    if (p === '/api/school/messaging') return send(res, 200, mailer.config());
    if (p === '/api/school/outbox') return send(res, 200, db.outbox.filter(o => o.institution_id === sa.id).slice(-50).reverse().map(o => ({ ...o, name: (uidx.get(o.user_id) || {}).name })));
    if (p === '/api/school/resend' && POST) {
      const b = await readBody(req), t = uidx.get(+b.id); if (!t || t.institution_id !== sa.id || !t.must_reset) return err(res, 400, 'Credentials can only be re-sent to members who have not signed in yet.');
      const pw = tempPw(); t.password = await hashPw(pw); touch('users', t); queueCredentials([[t, pw]], b.notify || { email: true, sms: true }, sa); audit(me, 'resend-credentials', t.email); commit(origin); return send(res, 200, { password: pw });
    }
    if (p === '/api/school/code' && POST) { sa.code = newCode(); touch('institutions', sa); audit(me, 'school-code', sa.name); commit(origin); return send(res, 200, { code: sa.code }); }
    if (p === '/api/school/user' && POST) {
      const b = await readBody(req), t = uidx.get(+b.id);
      if (!t || t.institution_id !== sa.id || !['student', 'teacher'].includes(t.role)) return err(res, 403, 'You can only manage students and teachers of your own institution.');
      if (b.role) { if (!['student', 'teacher'].includes(b.role)) return err(res, 400, 'Invalid role.'); t.role = b.role; }
      if (typeof b.suspended === 'boolean') { t.suspended = b.suspended; if (b.suspended) revokeUser(t.id); }
      touch('users', t); audit(me, 'school-user', `${t.email} → ${JSON.stringify({ role: b.role, suspended: b.suspended })}`); commit(origin); return send(res, 200, { ok: true });
    }
    if (p === '/api/school/import' && POST) {
      const b = await readBody(req), rows = Array.isArray(b.rows) ? b.rows : []; if (rows.length > 200) return err(res, 400, 'Import at most 200 rows per request.');
      const results = [], toSend = [];
      for (const r of rows) {
        const name = str(r.name, 100), email = str(r.email, 254).toLowerCase(), role = r.role === 'teacher' ? 'teacher' : 'student';
        if (!name || !validEmail(email)) { results.push({ email, status: 'invalid' }); continue; }
        if (emailIdx.has(email)) { results.push({ email, name, status: 'exists' }); continue; }
        const pw = tempPw(), user = mkUser({ name, email, password: await hashPw(pw), school: sa.name, level: sa.type, programme: str(r.programme, 100) || '—', year: str(r.year, 40) || '—', role, institution_id: sa.id, verified: true, must_reset: true, phone: mailer.phone(r.phone) });
        addUser(user); touch('users', user); toSend.push([user, pw]); results.push({ email, name, role, status: 'created', password: pw, phone: !!user.phone });
      }
      queueCredentials(toSend, b.notify || {}, sa);
      audit(me, 'bulk-import', `${sa.name}: ${results.filter(x => x.status === 'created').length} created of ${rows.length}`); commit(origin); return send(res, 200, { results });
    }
    return err(res, 404, 'Not found');
  }
  if (p.startsWith('/api/admin/')) {
    if (me.role !== 'admin') return err(res, 403, 'Admin access only.');
    const by = (a, f) => a.reduce((o, x) => (o[f(x)] = (o[f(x)] || 0) + 1, o), {});
    if (p === '/api/admin/stats') {
      const days = [...Array(14)].map((_, i) => new Date(Date.now() - (13 - i) * 864e5).toLocaleDateString('sv')), su = by(db.users, x => (x.created_at || '').slice(0, 10));
      const active = new Set([...db.messages.map(m => m.sender_id), ...db.attempts.map(a => a.user_id)]);
      return send(res, 200, { totals: { users: db.users.length, students: db.users.filter(x => x.role === 'student').length, teachers: db.users.filter(x => x.role === 'teacher').length, schools: new Set(db.users.map(x => x.school)).size, institutions: db.institutions.length, verified: db.users.filter(x => x.verified).length, courses: db.courses.length, messages: db.messages.length, attempts: db.attempts.length, projects: db.projects.length, active: active.size, certificates: db.certificates.length, openReports: db.reports.filter(r => r.status === 'open').length },
        levels: by(db.users, x => x.level), schools: Object.entries(by(db.users, x => x.school)).sort((a, b) => b[1] - a[1]).slice(0, 10), signups: days.map(d => [d, su[d] || 0]),
        avgScore: db.attempts.length ? Math.round(db.attempts.reduce((s, a) => s + a.score / a.total, 0) / db.attempts.length * 100) : 0 });
    }
    if (p === '/api/admin/institutions') return send(res, 200, db.institutions.map(i => ({ ...i, members: db.users.filter(x => x.institution_id === i.id).length, admin: (db.users.find(x => x.institution_id === i.id && x.role === 'school_admin') || {}).email || '' })));
    if (p === '/api/admin/institution' && POST) {
      const b = await readBody(req), name = str(b.name, 120), type = ['SHS', 'Tertiary'].includes(b.type) ? b.type : '', region = str(b.region, 60), an = str(b.admin_name, 100), ae = str(b.admin_email, 254).toLowerCase();
      if (!name || !type || !validEmail(ae)) return err(res, 400, 'Enter the institution name, its type and the school administrator’s email.');
      if (db.institutions.some(i => i.name.toLowerCase() === name.toLowerCase())) return err(res, 409, 'That institution already exists.');
      let au = emailIdx.get(ae), pw = null;
      if (au && au.role === 'admin') return err(res, 400, 'That account is a platform admin.');
      if (!au && !an) return err(res, 400, 'Enter the school administrator’s name (a new account will be created).');
      const inst = { id: nid(), name, type, region, code: newCode(), verified: true, created_at: now() }; db.institutions.push(inst); idx.institutions.set(String(inst.id), inst); touch('institutions', inst);
      if (au) { Object.assign(au, { role: 'school_admin', institution_id: inst.id, school: name, level: type, verified: true }); touch('users', au); }
      else { pw = tempPw(); au = mkUser({ name: an, email: ae, password: await hashPw(pw), school: name, level: type, programme: 'School administration', year: '—', role: 'school_admin', institution_id: inst.id, verified: true, must_reset: true }); addUser(au); touch('users', au); }
      if (pw) queueCredentials([[au, pw]], { email: true, sms: true }, inst);
      audit(me, 'institution', `${name} (${type}) → admin ${ae}`); commit(origin); return send(res, 200, { institution: inst, admin: { email: ae, password: pw } });
    }
    if (p === '/api/admin/user' && POST) {
      const b = await readBody(req), t = uidx.get(+b.id); if (!t) return err(res, 404, 'User not found.');
      if (t.id === u && ((b.role && b.role !== 'admin') || b.suspended)) return err(res, 400, 'You cannot demote or suspend yourself.');
      if (b.role) { if (!['student', 'teacher', 'school_admin', 'admin'].includes(b.role)) return err(res, 400, 'Invalid role.'); if (b.role === 'school_admin' && !t.institution_id) return err(res, 400, 'Create school administrators from the Institutions panel.'); t.role = b.role; }
      if (typeof b.suspended === 'boolean') { t.suspended = b.suspended; if (b.suspended) revokeUser(t.id); }
      touch('users', t); audit(me, 'user', `${t.email} → ${JSON.stringify({ role: b.role, suspended: b.suspended })}`); commit(origin); return send(res, 200, { ok: true });
    }
    if (p === '/api/admin/reminders' && POST) { const r = runReminders(true); audit(me, 'reminders', JSON.stringify(r)); commit(origin); return send(res, 200, r); }
    if (p === '/api/admin/messaging') return send(res, 200, { ...mailer.config(), publicUrl: mailer.url() });
    if (p === '/api/admin/outbox') return send(res, 200, db.outbox.slice(-50).reverse().map(o => ({ ...o, name: (uidx.get(o.user_id) || {}).name })));
    if (p === '/api/admin/audit') return send(res, 200, db.audit.slice(-50).reverse());
    if (p === '/api/admin/backup') { const { tokens, ...rest } = snapshot(); rest.users = rest.users.map(({ password, ...x }) => x); audit(me, 'backup', 'exported'); commit(origin); return send(res, 200, rest); }
    return err(res, 404, 'Not found');
  }
  if (p === '/api/state') return send(res, 200, view(u));
  if (p === '/api/sync' && POST) { const b = await readBody(req), rejected = applyOps(u, Array.isArray(b.ops) ? b.ops : []); commit(origin); return send(res, 200, { ok: true, rejected }); }
  if (p === '/api/events') {
    const perUser = [...clients].filter(c => c.u === u).length, perIp = [...clients].filter(c => c.ip === String(req.socket.remoteAddress)).length;
    if (perUser >= 5 || perIp >= 20) return err(res, 429, 'Too many live connections. Close another tab and retry.');
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no', ...baseHeaders() }); res.write('retry: 2000\n\n');
    const t = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim() || cookieVal(req, 'jekpe_sse');
    const c = { res, u, n: 0, cid: url.searchParams.get('cid') || '', tokenHash: hashToken(t), ip: String(req.socket.remoteAddress) };
    clients.add(c); req.on('close', () => clients.delete(c)); return;
  }
  err(res, 404, 'Not found');
}
const MIME = { '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
function serve(req, res, url) {
  let p = path.normalize('/' + decodeURIComponent(url.pathname).replace(/^\/+/, '')); if (p === '/' || p === path.sep) p = '/index.html';
  const f = path.resolve(ROOT, '.' + p), rel = path.relative(ROOT, f);
  if (rel.startsWith('..') || path.isAbsolute(rel)) { res.writeHead(403, baseHeaders()); return res.end('Forbidden'); }
  fs.readFile(f, (e, data) => { if (e) { res.writeHead(404, baseHeaders()); return res.end('Not found'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache', ...baseHeaders() }); res.end(data); });
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  reqProto = String(req.headers['x-forwarded-proto'] || req.socket.encrypted || 'http').split(',')[0].trim();
  if (url.pathname === '/healthz') return send(res, storageOk ? 200 : 503, { ok: storageOk, uptime: Math.round(process.uptime()), storage: st.name, clients: clients.size });
  if (url.pathname.startsWith('/api/')) {
    const ip = String(req.socket.remoteAddress);
    if (bump(hits, 'ip:' + ip, 300)) return err(res, 429, 'Too many requests. Slow down.');
  }
  const rid = ++requestSeq;
  try { url.pathname.startsWith('/api/') ? await api(req, res, url) : serve(req, res, url); }
  catch (e) {
    if (['Bad JSON', 'Too large'].includes(e.message)) err(res, 400, e.message);
    else { console.error(`[req ${rid}] ${e.stack || e.message}`); err(res, 500, 'Internal server error'); }
  }
});
const shutdown = async () => {
  for (const cl of clients) { try { cl.res.end(); } catch {} }
  clients.clear(); server.close();
  try { await writing; await st.close(); } catch (e) { console.error('Shutdown error:', e.stack || e.message); }
  process.exit(0);
};
setInterval(() => { try { runReminders(false); commit(''); } catch (e) { console.error('Reminder error:', e.message); } }, 15 * 60 * 1000).unref();
process.on('SIGTERM', shutdown); process.on('SIGINT', shutdown);
init().then(() => server.listen(PORT, () => console.log(`JEKPE running at http://localhost:${PORT}`))).catch(e => { console.error('Startup failed:', e.message); process.exit(1); });
