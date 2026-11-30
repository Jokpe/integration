/* JEKPE · Hash router and global listeners (loads last) */
function route() {
  clearInterval(window.__examTimer); onData = null;
  const [path, qs] = (location.hash.slice(1) || '/').split('?'), q = new URLSearchParams(qs || '').get('q') || '';
  const d = D(), u = d.users.find(x => x.id === uid());
  const vm = path.match(/^\/verify\/(.+)$/); if (vm) return verifyPage(decodeURIComponent(vm[1]));
  if (!u) { sessionStorage.removeItem('jekpe_uid'); return path === '/login' ? login() : path === '/signup' ? signup() : path === '/' ? landing() : (flash('error', 'Please log in to continue.'), go('/login')); }
  let m;
  if (u.must_reset && path !== '/password') return go('/password');
  if (path === '/login' || path === '/signup' || path === '/') return go('/dashboard');
  if (path === '/dashboard') dashboard(d, u);
  else if (path === '/courses') courses(d, u, q);
  else if ((m = path.match(/^\/courses\/(\d+)\/members$/))) members(d, u, +m[1]);
  else if ((m = path.match(/^\/courses\/(\d+)\/chat$/))) courseChat(d, u, +m[1]);
  else if (path === '/messages') inbox(d);
  else if ((m = path.match(/^\/messages\/(\d+)$/))) privateChat(d, u, +m[1]);
  else if (path === '/profile') go('/profile/' + uid());
  else if ((m = path.match(/^\/profile\/(\d+)$/))) profile(d, +m[1]);
  else if (path === '/people') people(d, q);
  else if (path === '/network') network(d);
  else if (path === '/achievements') achievements(d);
  else if (path === '/settings') settings(d);
  else if (path === '/certificates') certificates(d);
  else if (path === '/certificates/issue') issueCert(d);
  else if ((m = path.match(/^\/certificate\/([\w:.-]+)$/))) certificateView(d, m[1]);
  else if (path === '/moderation') moderation(d);
  else if (path === '/admin') admin(d);
  else if (path === '/school') school(d);
  else if (path === '/school/manage') schoolManage(d);
  else if (path === '/password') passwordPage(d);
  else if (path === '/whiteboard') whiteboards(d);
  else if ((m = path.match(/^\/whiteboard\/(\d+)$/))) whiteboard(d, +m[1]);
  else if (path === '/weak') weakPage(d);
  else if (path === '/weak/review') startReview(d, null);
  else if (path === '/weak/topic') startReview(d, new URLSearchParams(location.hash.split('?')[1] || '').get('t'));
  else if (path === '/practice') practice(d);
  else if (path === '/practice/new') quizForm(d);
  else if ((m = path.match(/^\/practice\/(\w+)\/exam$/))) exam(d, m[1]);
  else if ((m = path.match(/^\/practice\/(\w+)\/play$/))) play(d, m[1]);
  else if ((m = path.match(/^\/practice\/(\w+)$/))) quizDetail(d, m[1]);
  else if (path === '/sessions') sessions(d);
  else if (path === '/projects') projects(d);
  else if ((m = path.match(/^\/projects\/(\d+)$/))) project(d, +m[1]);
  else if (path === '/notifications') notifications(d);
  else go('/dashboard');
  scrollTo(0, 0);
}
window.addEventListener('hashchange', route);
(async () => {
  /* Opening index.html directly (file://) or with no server always falls back to the browser-only UI. No blocking prompt. */
  const fileMode = location.protocol === 'file:';
  if (!fileMode) { try { PUB = await remoteApi('/api/public', null, 'GET'); } catch { LOCAL = true; } }
  else LOCAL = true;
  if (LOCAL) {
    await startLocal();
    PUB = await localApi('/api/public');
    flash('success', 'Offline mode: data is saved only in this browser. Run start-windows.bat (or node server.js) for the shared online version.');
  }
  if (sessionStorage.getItem('jekpe_token')) { try { CACHE = { ...EMPTY(), ...(await api('/api/state', null, 'GET')) }; connect(); } catch { sessionStorage.removeItem('jekpe_token'); sessionStorage.removeItem('jekpe_uid'); } }
  route();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
