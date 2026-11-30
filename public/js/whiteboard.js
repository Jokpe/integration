/* JEKPE · Whiteboard: boards list, drawing canvas (pen, shapes, text), shared live boards, math solver panel, graph plotter */
function whiteboards(d) {
  const my = d.members.filter(m => m.user_id === uid()).map(m => m.course_id), mine = d.courses.filter(c => my.includes(c.id));
  const L = d.boards.filter(b => b.created_by === uid() || (b.course_id && my.includes(b.course_id))).sort((a, b) => b.id - a.id);
  shell(`<main class="page-container"><section class="page-intro"><p class="eyebrow">DRAW · WRITE · SOLVE</p><h1>Whiteboards</h1><p>Sketch ideas, handwrite working, solve maths and plot graphs — alone or live with your course mates.</p></section>${fl()}
  <section class="project-create-card"><div><h2>New whiteboard</h2><p>Share it with a course community so classmates can draw on it too.</p></div>
  <form class="project-form" id="bf"><label>Title<input name="title" maxlength="80" placeholder="e.g. Quadratic equations practice" required></label><label>Share with<select name="course"><option value="">Only me</option>${mine.map(c => `<option value="${c.id}">${esc(c.course_name)} community</option>`).join('')}</select></label><button class="primary-action">Create whiteboard</button></form></section>
  <section class="course-section"><div class="section-title-row"><div><h2>Your whiteboards</h2><p>Created by you or shared in your courses</p></div></div>
  ${L.length ? `<div class="course-grid">${L.map(b => { const c = d.courses.find(x => x.id === b.course_id), o = d.users.find(x => x.id === b.created_by);
    return `<article class="course-card"><div class="course-icon">🖊</div><h3>${esc(b.title)}</h3><p>${d.strokes.filter(s => s.board_id === b.id).length} strokes · ${esc(c ? c.course_name : 'Private')} · by ${esc(o ? o.name : 'a student')}</p><div class="course-actions"><a class="chat-link" href="#/whiteboard/${b.id}">Open →</a>${b.created_by === uid() ? `<a class="text-link" href="#" data-del="${b.id}">Delete</a>` : ''}</div></article>`; }).join('')}</div>`
    : '<div class="empty-state"><span>🖊</span><h3>No whiteboards yet</h3><p>Create your first one above.</p></div>'}</section></main>`);
  $('#bf').onsubmit = e => { e.preventDefault(); const v = vals(e.target), cid = v.course ? +v.course : null; let id;
    W(d => { id = d.seq++; d.boards.push({ id, title: v.title.trim(), course_id: cid, created_by: uid(), created_at: now(), updated_at: now() });
      const me = d.users.find(x => x.id === uid()); if (cid) d.members.filter(m => m.course_id === cid && m.user_id !== uid()).forEach(m => note(d, m.user_id, 'whiteboard', `🖊 ${me.name} shared a whiteboard: "${v.title.trim()}".`, '/whiteboard/' + id)); });
    go('/whiteboard/' + id); };
  document.querySelectorAll('[data-del]').forEach(a => a.onclick = e => { e.preventDefault(); if (confirm('Delete this whiteboard for everyone?')) { W(d => { d.boards = d.boards.filter(b => b.id !== +a.dataset.del); d.strokes = d.strokes.filter(s => s.board_id !== +a.dataset.del); }); whiteboards(D()); } });
}
function paint(ctx, s) {
  ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = s.c; ctx.lineWidth = s.t === 'eraser' ? s.w * 5 : s.w;
  if (s.t === 'eraser') ctx.globalCompositeOperation = 'destination-out';
  if (s.t === 'text') { const fs = s.w * 4 + 14; ctx.font = `${fs}px "Segoe UI", Arial, sans-serif`; String(s.x).split('\n').forEach((ln, i) => ctx.fillText(ln, s.a[0], s.a[1] + i * fs * 1.25)); }
  else if (s.t === 'line' || s.t === 'rect' || s.t === 'circle') {
    const [x1, y1] = s.a, [x2, y2] = s.b; ctx.beginPath();
    if (s.t === 'line') { ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); } else if (s.t === 'rect') ctx.rect(x1, y1, x2 - x1, y2 - y1);
    else ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, 7); ctx.stroke();
  } else (s.paths || [s.pts]).forEach(p => { if (!p || !p.length) return; ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); if (p.length === 1) ctx.lineTo(p[0][0] + .1, p[0][1]); p.slice(1).forEach(q => ctx.lineTo(q[0], q[1])); ctx.stroke(); });
  ctx.restore();
}
function whiteboard(d, id) {
  const bd = d.boards.find(b => b.id === id);
  if (!bd || (bd.created_by !== uid() && !(bd.course_id && d.members.some(m => m.user_id === uid() && m.course_id === bd.course_id)))) { flash('error', 'Whiteboard not found.'); return go('/whiteboard'); }
  const c = d.courses.find(x => x.id === bd.course_id), COL = ['#172b4d', '#e11d48', '#0878e8', '#16a34a', '#f59e0b', '#7c3aed'];
  const TOOLS = [['pen', '✏️ Pen'], ['eraser', '🧽 Eraser'], ['line', '╱ Line'], ['rect', '▭ Box'], ['circle', '◯ Oval'], ['text', 'T Text']], KEYS = ['x', '^', 'sqrt(', 'pi', '(', ')', 'sin(', 'cos(', 'tan(', 'log(', 'ln(', '+', '-', '*', '/', '='];
  shell(`<main class="page-container wb-page"><a class="back-link" href="#/whiteboard">← Whiteboards</a><div class="wb-head"><div><p class="eyebrow">${c ? esc(c.course_name.toUpperCase()) + ' · SHARED' : 'PRIVATE BOARD'}</p><h1>${esc(bd.title)}</h1></div>${c ? '<span class="live-indicator"><i></i> Live with classmates</span>' : ''}</div>
  <div class="wb-layout"><section><div class="wb-tools">${TOOLS.map(t => `<button class="tool${t[0] === 'pen' ? ' on' : ''}" data-tool="${t[0]}">${t[1]}</button>`).join('')}
  <span class="sep"></span>${COL.map(k => `<button class="sw" data-c="${k}" style="background:${k}" aria-label="Colour ${k}"></button>`).join('')}<input type="color" id="pick" value="#172b4d" title="Custom colour">
  <label class="sz">Size <input type="range" id="size" min="1" max="12" value="3"></label><span class="sep"></span>
  <button class="tool" id="undo">↶ Undo</button><button class="tool" id="redo">↷ Redo</button><button class="tool" id="grid">▦ Grid</button><button class="tool" id="clear">🗑 Clear</button><button class="tool" id="png">⬇ PNG</button></div>
  <div class="wb-wrap grid" id="wrap"><canvas id="cv" width="1000" height="600"></canvas></div></section>
  <aside class="project-panel wb-math"><h2>🧮 Math solver</h2><p class="xp-hint">Try <code>2(3+4)^2/7</code>, <code>2x+3=11</code>, <code>x^2-5x+6=0</code>, or press Graph with <code>x^2-4</code>.</p>
  <input id="mi2" placeholder="Type a problem…" autocomplete="off"><label class="deg"><input type="checkbox" id="deg"> Use degrees for sin / cos / tan</label>
  <div class="math-keys">${KEYS.map(k => `<button type="button" data-k="${k}">${k}</button>`).join('')}</div>
  <div class="inline-fields"><button class="primary-btn" id="solve">Solve</button><button class="secondary-btn" id="graph">📈 Graph</button></div><div id="mh"></div></aside></div></main>`);
  const cv = $('#cv'), ctx = cv.getContext('2d'), hist = []; let tool = 'pen', color = COL[0], size = 3, redo = [], cur = null, ty = 40;
  const strokes = () => D().strokes.filter(s => s.board_id === id).sort((a, b) => a.id - b.id);
  const render = extra => { ctx.clearRect(0, 0, 1000, 600); strokes().forEach(s => paint(ctx, s)); if (extra) paint(ctx, extra); };
  const save = s => W(d => { d.strokes.push({ id: d.seq++, board_id: id, ...s, u: uid() }); });
  const textBox = (e, p) => {
    const r = cv.getBoundingClientRect(), fs = size * 4 + 14, t = document.createElement('textarea'); let fin = false;
    t.className = 'wb-type'; t.placeholder = 'Type here…  Ctrl+Enter to place · Esc to cancel';
    Object.assign(t.style, { left: e.clientX - r.left + 'px', top: e.clientY - r.top + 'px', fontSize: fs * r.width / 1000 + 'px', color });
    $('#wrap').appendChild(t); t.focus();
    const done = ok => { if (fin) return; fin = true; const v = t.value.replace(/\s+$/, ''); t.remove(); if (ok && v) { save({ t: 'text', c: color, w: size, a: [p[0], p[1] + fs], x: v }); redo = []; render(); } };
    t.onkeydown = ev => { ev.stopPropagation(); if (ev.key === 'Escape') done(false); else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) done(true); };
    t.onblur = () => done(true);
  };
  const pos = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * 1000 / r.width, (e.clientY - r.top) * 600 / r.height]; };
  cv.onpointerdown = e => { e.preventDefault(); const open = document.querySelector('.wb-type'); if (open) open.blur(); const p = pos(e);
    if (tool === 'text') { setTimeout(() => textBox(e, p), 0); return; }
    cv.setPointerCapture(e.pointerId); cur = tool === 'pen' || tool === 'eraser' ? { t: tool, c: color, w: size, pts: [p] } : { t: tool, c: color, w: size, a: p, b: p }; if (cur.pts) paint(ctx, cur); };
  cv.onpointermove = e => { if (!cur) return; const p = pos(e); if (cur.pts) { cur.pts.push(p); paint(ctx, { ...cur, pts: cur.pts.slice(-2) }); } else { cur.b = p; render(cur); } };
  cv.onpointerup = cv.onpointercancel = () => { if (!cur) return; save(cur); cur = null; redo = []; render(); };
  document.querySelectorAll('[data-tool]').forEach(b => b.onclick = () => { tool = b.dataset.tool; document.querySelectorAll('[data-tool]').forEach(x => x.classList.toggle('on', x === b)); cv.style.cursor = tool === 'text' ? 'text' : 'crosshair'; });
  document.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { color = b.dataset.c; $('#pick').value = color; if (tool === 'eraser') $('[data-tool=pen]').click(); });
  $('#pick').oninput = e => { color = e.target.value; }; $('#size').oninput = e => { size = +e.target.value; };
  $('#grid').onclick = () => $('#wrap').classList.toggle('grid');
  $('#undo').onclick = () => { let gone = []; W(d => { const mine = d.strokes.filter(s => s.board_id === id && s.u === uid()).sort((a, b) => a.id - b.id), last = mine[mine.length - 1];
    if (!last) return; gone = last.g ? mine.filter(s => s.g === last.g) : [last]; d.strokes = d.strokes.filter(s => !gone.includes(s)); }); if (gone.length) redo.push(gone); render(); };
  $('#redo').onclick = () => { const g = redo.pop(); if (g) W(d => { d.strokes.push(...g); }); render(); };
  $('#clear').onclick = () => { if (confirm(bd.created_by === uid() ? 'Clear the whole board for everyone?' : 'Clear all of your own strokes?')) { W(d => { d.strokes = d.strokes.filter(s => s.board_id !== id || (bd.created_by !== uid() && s.u !== uid())); }); redo = []; render(); } };
  $('#png').onclick = () => { const t = document.createElement('canvas'); t.width = 1000; t.height = 600; const x = t.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 600); x.drawImage(cv, 0, 0);
    const a = document.createElement('a'); a.download = bd.title.replace(/\W+/g, '_') + '.png'; a.href = t.toDataURL('image/png'); a.click(); };
  const mi = $('#mi2'), deg = () => $('#deg').checked;
  const writeLines = L => { const g = 'm' + Date.now(); ty = 40; L.forEach(t => { save({ t: 'text', c: color, w: 2, a: [30, ty], x: t, g }); ty = ty > 540 ? 40 : ty + 40; }); render(); };
  document.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { mi.value += b.dataset.k; mi.focus(); });
  const show = html => { $('#mh').insertAdjacentHTML('afterbegin', html); };
  const solve = () => { const src = mi.value.trim(); if (!src) return;
    try { const r = solveMath(src, deg()); hist.push(r);
      show(`<div class="math-res"><code>${esc(src)}</code><ol>${r.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol><strong>${esc(r.answer)}</strong><button class="secondary-btn" data-w="${hist.length - 1}">✍ Write on board</button></div>`);
    } catch (err) { show(`<div class="math-res err"><code>${esc(src)}</code><p>${esc(err.message)}</p></div>`); } };
  $('#solve').onclick = solve; mi.onkeydown = e => { if (e.key === 'Enter') solve(); };
  $('#mh').onclick = e => { const b = e.target.closest('[data-w]'); if (b) writeLines(hist[+b.dataset.w].lines); };
  $('#graph').onclick = () => {
    const src = mi.value.trim().replace(/^(y|f\(x\))\s*=/i, ''); if (!src) return;
    try { const S = 30, ox = 500, oy = 300, paths = []; let p = [];
      for (let px = 0; px <= 1000; px += 2) { const x = (px - ox) / S, y = mathEval(src, x, deg());
        if (Number.isFinite(y) && Math.abs(y) < 11) p.push([px, oy - y * S]); else { if (p.length) paths.push(p); p = []; } }
      if (p.length) paths.push(p); if (!paths.length) throw Error('Nothing to plot in the visible range (−16 to 16).');
      const ax = [[[0, oy], [1000, oy]], [[ox, 0], [ox, 600]]]; for (let k = -16; k <= 16; k++) { ax.push([[ox + k * S, oy - 4], [ox + k * S, oy + 4]]); } for (let k = -10; k <= 10; k++) ax.push([[ox - 4, oy - k * S], [ox + 4, oy - k * S]]);
      const g = 'g' + Date.now(); save({ t: 'pen', c: '#94a3b8', w: 1.5, paths: ax, g }); save({ t: 'pen', c: color, w: 3, paths, g });
      save({ t: 'text', c: '#64748b', w: 1, a: [ox + 8, 18], x: 'y', g }); save({ t: 'text', c: '#64748b', w: 1, a: [978, oy - 10], x: 'x', g }); save({ t: 'text', c: color, w: 2, a: [20, 30], x: 'y = ' + src, g }); render();
    } catch (err) { show(`<div class="math-res err"><code>${esc(src)}</code><p>${esc(err.message)}</p></div>`); } };
  onData = () => render(); render();
}
