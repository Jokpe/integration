/* JEKPE · Landing page, sign up and log in */
function auth(h2, p, form, link) {
  document.body.className = '';
  app.innerHTML = `<main class="signup-container"><header class="brand"><div class="logo">J</div><h1>JEKPE</h1><p>Learn Together, Beyond Your School</p></header>
  <section class="signup-card"><div class="heading"><h2>${h2}</h2><p>${p}</p></div>${LOCAL ? '<div class="alert success">Offline mode — saved in this browser only. Demo logins: <b>demo@jekpe.local</b> / <b>Demo1234!</b> · <b>teacher@jekpe.local</b> / <b>Teacher123!</b> · <b>school@jekpe.local</b> / <b>School123!</b> · <b>admin@jekpe.local</b> / <b>Admin1234!</b></div>' : ''}${fl()}<form id="f">${form}</form><p class="login-link">${link}</p></section><footer>${FOOT}</footer></main>`;
}
const field = (id, label, type, ph, x = '') => `<div class="form-group"><label for="${id}">${label}</label><input id="${id}" type="${type}" name="${id}" placeholder="${ph}" ${x} required></div>`;
function signup() {
  auth('Create Account', 'Join students across Ghana and start learning together.',
    field('name', 'Full Name', 'text', 'Enter your full name', 'maxlength="100"') + field('email', 'Email Address', 'email', 'example@email.com', 'maxlength="254"') +
    field('password', 'Password', 'password', 'Create a password', 'minlength="8"') + field('school', 'Your School / Institution', 'text', 'Start typing, e.g. Achimota School', 'list="schools" autocomplete="off"') + `<datalist id="schools">${GH_SCHOOLS.map(s => '<option value="' + esc(s) + '">').join('')}</datalist>` +
    `<p class="hint">All new accounts are student accounts. Teachers and school administrators are appointed by an administrator.</p><div class="form-group"><label for="level">Education Level</label><select id="level" name="level" required><option value="">Select your level</option><option>SHS</option><option>Tertiary</option></select></div>` +
    field('programme', 'Programme of Study', 'text', 'e.g. Computer Science') + field('year', 'Academic Year / Year of Study', 'text', 'e.g. 2026 or Year 1') +
    `<div class="form-group"><label for="join_code">Institution code <span class="opt">(optional — ask your school)</span></label><input id="join_code" name="join_code" placeholder="e.g. A1B2-C3D4" maxlength="12" autocomplete="off"><small class="hint">With a valid code your account is marked ✔ Verified and linked to your school.</small></div><button type="submit" class="signup-btn">Create My JEKPE Account</button>`,
    'Already have an account? <a href="#/login">Log in</a>');
  $('#f').onsubmit = async e => {
    e.preventDefault(); const v = vals(e.target); Object.keys(v).forEach(k => v[k] = v[k].trim());
    try { const r = await api('/api/signup', v); flash('success', 'Your JEKPE account has been created' + (r.verified ? ' and verified with your institution' : '') + '. Please log in.'); go('/login'); }
    catch (err) { flash('error', err.message); signup(); }
  };
}
function login() {
  auth('Welcome Back', 'Log in to continue learning and connecting with students.',
    field('email', 'Email Address', 'email', 'example@email.com') + field('password', 'Password', 'password', 'Enter your password') +
    `<button type="submit" class="signup-btn">Log In to JEKPE</button>`, 'New to JEKPE? <a href="#/signup">Create an account</a>');
  $('#f').onsubmit = async e => {
    e.preventDefault(); const v = vals(e.target);
    try { const j = await api('/api/login', { email: v.email, password: v.password }); sessionStorage.setItem('jekpe_token', j.token); sessionStorage.setItem('jekpe_uid', j.uid); await loadState(); connect();
      if (j.must_reset) { flash('error', 'Your account uses a temporary password. Please choose a new password in Settings before continuing.'); go('/settings'); }
      else go('/dashboard'); }
    catch (err) { flash('error', err.message); login(); }
  };
}
function landing() {
  document.body.className = 'landing'; const d = { users: { length: PUB.users }, courses: { length: PUB.courses }, projects: { length: PUB.projects } };
  const F = [['📚', 'Find your courses', 'Join communities for the subjects you study, at any school.'], ['💬', 'Chat live', 'Course group chats and private messages with students across Ghana.'], ['🤝', 'Build projects', 'Create teams, assign tasks and track progress together.'], ['🔔', 'Never miss out', 'Notifications keep you updated on messages and tasks.'], ['🏆', 'Earn badges', 'Collect points and level up as you learn and collaborate.'], ['🌍', 'Beyond your school', 'Meet learners from SHS, universities and technical institutions across Ghana.']];
  app.innerHTML = `<header class="lp-nav"><a class="topbar-brand" href="#/"><span class="mini-logo">J</span> JEKPE</a><span><a class="lp-link" href="#/login">Log in</a><a class="lp-btn" href="#/signup">Join free</a></span></header>
  ${LOCAL ? '<div class="local-banner" style="text-align:center">Offline mode — data is saved only in this browser. Try <b>demo@jekpe.local</b> / <b>Demo1234!</b> or <b>school@jekpe.local</b> / <b>School123!</b> for School Records.</div>' : ''}
  <section class="hero"><p class="eyebrow">FOR SHS &amp; TERTIARY LEARNERS ACROSS GHANA</p><h1>Learn Together,<br>Beyond Your School</h1><p>Find classmates from other schools, chat about your courses and build projects as a team.</p>
  <div class="hero-cta"><a class="lp-btn big" href="#/signup">Create free account →</a><a class="lp-btn ghost" href="#/login">I have an account</a></div>
  <div class="hero-stats"><div><b>${d.users.length}</b><span>Students</span></div><div><b>${d.courses.length}</b><span>Courses</span></div><div><b>${d.projects.length}</b><span>Projects</span></div></div></section>
  <section class="lp-section"><h2>Everything you need to study together</h2><div class="feature-grid">${F.map(f => `<article class="feature"><span>${f[0]}</span><h3>${f[1]}</h3><p>${f[2]}</p></article>`).join('')}</div></section>
  <section class="lp-section"><h2>Get started in 3 steps</h2><div class="steps"><div><b>1</b><p>Create your account</p></div><div><b>2</b><p>Join your courses</p></div><div><b>3</b><p>Chat and collaborate</p></div></div></section>
  <section class="cta-band"><h2>Ready to learn with others?</h2><a class="lp-btn big light" href="#/signup">Join JEKPE today</a></section><footer>${FOOT}</footer>`;
}
