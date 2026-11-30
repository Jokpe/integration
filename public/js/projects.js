/* JEKPE · Project groups and task board */
function invite(d, p, email) {
  const t = d.users.find(x => x.email === email.trim().toLowerCase());
  if (!t) return 'No JEKPE student found with that email.';
  if (p.members.includes(t.id)) return 'That student is already in the project.';
  p.members.push(t.id); note(d, t.id, 'project_invite', `You were added to the project "${p.name}".`, '/projects/' + p.id); return '';
}
function projects(d) {
  const mine = d.projects.filter(p => p.members.includes(uid()));
  shell(`<main class="page-container"><section class="page-intro"><p class="eyebrow">COLLABORATE AND BUILD</p><h1>Project Groups</h1><p>Create academic teams, invite students, assign tasks and track progress together.</p></section>${fl()}
  <section class="project-create-card"><div><h2>Create a project group</h2><p>Start a team for an assignment, research work or software project.</p></div>
  <form class="project-form" id="pf"><label>Project name<input name="name" maxlength="100" placeholder="e.g. Student Management System" required></label><label>Project brief <span>(optional)</span><textarea name="desc" maxlength="1000" rows="3" placeholder="What is your team building or researching?"></textarea></label><label>Invite a JEKPE student by email <span>(optional)</span><input type="email" name="email" placeholder="student@example.com"></label><button class="primary-action">Create project group</button></form></section>
  <section class="course-section"><div class="section-title-row"><div><h2>Your project groups</h2><p>Projects you have joined or created.</p></div></div>
  ${mine.length ? `<div class="project-grid">${mine.map(p => { const t = d.tasks.filter(x => x.project_id === p.id), n = t.filter(x => x.status === 'Done').length, cr = d.users.find(x => x.id === p.created_by);
    return `<article class="project-card"><div class="project-icon">🤝</div><h3>${esc(p.name)}</h3><p>Created by ${esc(cr ? cr.name : 'a student')}</p><div class="progress"><i style="width:${t.length ? Math.round(n / t.length * 100) : 0}%"></i></div><div class="project-stats"><span>${p.members.length} members</span><span>${n}/${t.length} tasks done</span></div><a class="project-open-link" href="#/projects/${p.id}">Open project →</a></article>`; }).join('')}</div>`
    : `<div class="empty-state"><h2>No project groups yet</h2><p>Create your first group above and invite classmates to work together.</p></div>`}</section></main>`);
  $('#pf').onsubmit = e => { e.preventDefault(); const v = vals(e.target); let err = '';
    W(d => { const p = { id: d.seq++, name: v.name.trim(), desc: v.desc.trim(), created_by: uid(), members: [uid()], created_at: now() }; d.projects.push(p); if (v.email.trim()) err = invite(d, p, v.email); });
    flash(err ? 'error' : 'success', err ? 'Project created, but: ' + err : 'Project group created.'); projects(D()); };
}
function project(d, pid) {
  const p = d.projects.find(x => x.id === pid);
  if (!p || !p.members.includes(uid())) { flash('error', 'Project not found.'); return go('/projects'); }
  const mem = p.members.map(i => d.users.find(x => x.id === i)).filter(Boolean), tasks = d.tasks.filter(x => x.project_id === pid), done = tasks.filter(x => x.status === 'Done').length, pct = tasks.length ? Math.round(done / tasks.length * 100) : 0, cr = d.users.find(x => x.id === p.created_by);
  shell(`<main class="page-container project-detail-page"><a class="back-link" href="#/projects">← Project Groups</a><section class="page-intro"><p class="eyebrow">PROJECT WORKSPACE</p><h1>${esc(p.name)}</h1><p>${esc(p.desc)} Created by ${esc(cr ? cr.name : 'a student')} · ${mem.length} team members</p></section>${fl()}
  <div class="progress big"><i style="width:${pct}%"></i></div><p class="xp-hint">${done}/${tasks.length} tasks done (${pct}%)</p>
  <div class="project-workspace-grid"><section class="project-panel"><h2>Team members</h2><div class="member-list">${mem.map(m => `<div class="project-member"><span class="member-avatar">${esc(m.name[0].toUpperCase())}</span><span><strong>${esc(m.name)}</strong><small>${esc(m.school)} · ${esc(m.programme)}</small></span></div>`).join('')}</div>
  <form class="compact-form" id="inv"><label for="ie">Add a JEKPE student by email</label><div class="inline-fields"><input id="ie" type="email" placeholder="student@example.com" required><button>Add member</button></div></form></section>
  <section class="project-panel"><h2>Task board</h2><form class="project-form task-create-form" id="tf"><label>Task title<input name="title" maxlength="120" placeholder="e.g. Design the database" required></label>
  <div class="inline-fields"><label>Assign to<select name="to"><option value="">Unassigned</option>${mem.map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></label><label>Due date<input type="date" name="due"></label></div><button class="primary-action">Add task</button></form>
  <div class="task-list">${tasks.length ? tasks.map(t => { const a = d.users.find(x => x.id === t.assigned_to);
    return `<article class="task-card"><div class="task-card-top"><strong>${esc(t.title)}</strong><span class="task-status ${t.status.toLowerCase().replace(' ', '-')}">${t.status}</span></div><small>Assigned to: ${esc(a ? a.name : 'No one yet')}${t.due ? ' · Due ' + t.due : ''}</small><div class="task-status-form"><select data-st="${t.id}">${['To do', 'In progress', 'Done'].map(s => `<option${s === t.status ? ' selected' : ''}>${s}</option>`).join('')}</select></div></article>`; }).join('') : '<div class="empty-state"><p>No tasks yet. Add the first task above.</p></div>'}</div></section></div></main>`);
  $('#inv').onsubmit = e => { e.preventDefault(); let err = ''; W(d => { err = invite(d, d.projects.find(x => x.id === pid), $('#ie').value); }); flash(err ? 'error' : 'success', err || 'Member added.'); project(D(), pid); };
  $('#tf').onsubmit = e => { e.preventDefault(); const v = vals(e.target), to = v.to ? +v.to : null;
    W(d => { d.tasks.push({ id: d.seq++, project_id: pid, title: v.title.trim(), assigned_to: to, due: v.due, status: 'To do' }); if (to && to !== uid()) note(d, to, 'task_assigned', `New task in "${p.name}": ${v.title.trim()}`, '/projects/' + pid); }); project(D(), pid); };
  document.querySelectorAll('[data-st]').forEach(s => s.onchange = () => {
    W(d => { const t = d.tasks.find(x => x.id === +s.dataset.st); t.status = s.value; if (p.created_by !== uid()) note(d, p.created_by, 'task_update', `"${t.title}" is now ${t.status}.`, '/projects/' + pid); }); project(D(), pid); });
}
