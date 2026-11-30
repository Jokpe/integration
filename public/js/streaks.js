/* JEKPE · Daily goal + learning streaks. The server records activity with its own clock (UTC = Ghana time),
   so a streak is the number of consecutive days on which the learner reached their daily goal. */
const dayStr = o => new Date(Date.now() + o * 864e5).toISOString().slice(0, 10);
function streakOf(d, id) {
  const s = d.streaks.find(x => x.user_id === id); if (!s) return { n: 0, best: 0, days: [], total: 0, doneToday: false };
  return { n: s.last_day === dayStr(0) || s.last_day === dayStr(-1) ? s.streak : 0, best: s.best, days: s.days || [], total: s.total_days, doneToday: s.last_day === dayStr(0) };
}
function goalCard(d) {
  const me = d.users.find(x => x.id === uid()) || {}, g = (me.prefs || {}).daily_goal, goal = [1, 3, 5, 10].includes(g) ? g : 3;
  const dl = d.daily.find(x => x.user_id === uid() && x.day === dayStr(0)), st = streakOf(d, uid()), count = Math.min(dl ? dl.count : 0, goal), done = count >= goal || st.doneToday;
  const dots = [...Array(14)].map((_, i) => `<i class="dot${st.days.includes(dayStr(i - 13)) ? ' on' : ''}${i === 13 ? ' today' : ''}" title="${dayStr(i - 13)}"></i>`).join('');
  return `<section class="goal-card${done ? ' done' : ''}"><div class="goal-ring" style="--p:${done ? 100 : Math.round(count / goal * 100)}"><b>${done ? goal : count}/${goal}</b><small>today</small></div>
  <div class="goal-body"><p class="eyebrow">DAILY GOAL</p><h2>${done ? 'Goal complete! 🎉' : `${goal - count} more to reach today’s goal`}</h2>
  <p class="xp-hint">${st.n ? `🔥 <b>${st.n}-day streak</b>${done ? '' : ' — reach today’s goal to keep it alive'}` : 'Start a streak: reach your goal today and again tomorrow.'} · Best ${st.best} · ${st.total} goal day${st.total === 1 ? '' : 's'}</p>
  <div class="dots" aria-label="Last 14 days">${dots}</div>${typeof dueCount === 'function' && dueCount(d) ? `<p class="goal-review">🎯 <b>${dueCount(d)} question${dueCount(d) > 1 ? 's' : ''} due for review</b> <a class="primary-btn" href="#/weak/review" style="text-decoration:none;padding:6px 12px;margin-left:6px">Start review</a></p>` : ''}<p class="goal-ideas">Counts toward your goal: <a href="#/practice">answering a quiz</a> · <a href="#/weak">reviewing weak spots</a> · <a href="#/courses">chatting in a course</a> · <a href="#/projects">finishing a task</a> · <a href="#/sessions">hosting a session</a> · joining a course</p></div></section>`;
}
function streakBoard(d) {
  const L = d.streaks.map(s => ({ u: d.users.find(x => x.id === s.user_id), n: streakOf(d, s.user_id).n, best: s.best })).filter(x => x.u && x.best > 0).sort((a, b) => b.n - a.n || b.best - a.best).slice(0, 5);
  return L.length ? `<div class="leader-list">${L.map((x, i) => `<a class="leader${x.u.id === uid() ? ' me' : ''}" href="#/profile/${x.u.id}" style="text-decoration:none;color:inherit"><span>${['🥇', '🥈', '🥉'][i] || i + 1}</span><strong>${esc(x.u.name)}</strong><small>Best ${x.best} days</small><b>🔥 ${x.n}</b></a>`).join('')}</div>` : '<p class="xp-hint">No streaks yet — be the first!</p>';
}
