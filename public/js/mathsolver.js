/* JEKPE · Math engine: safe expression parser, equation solver (linear & quadratic), formatter */
const fmt = n => Number.isFinite(n) ? String(+n.toPrecision(10) + 0) : 'undefined';
function mathEval(src, x = 0, deg = false) {
  const n = src.toLowerCase().replace(/\s+/g, '').replace(/π/g, 'pi').replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/√/g, 'sqrt');
  const T = n.match(/\d*\.?\d+(?:e[+-]?\d+)?|[a-z]+|[-+*/^()!]/g) || [];
  if (!n || T.join('') !== n) throw Error('Unsupported characters in expression.');
  const r = v => deg ? v * Math.PI / 180 : v, F = { sqrt: Math.sqrt, abs: Math.abs, ln: Math.log, log: Math.log10, exp: Math.exp, sin: v => Math.sin(r(v)), cos: v => Math.cos(r(v)), tan: v => Math.tan(r(v)) };
  let i = 0; const peek = () => T[i], next = () => T[i++];
  const close = () => { if (next() !== ')') throw Error('Missing closing bracket.'); };
  const expr = () => { let v = term(); while (peek() === '+' || peek() === '-') v = next() === '+' ? v + term() : v - term(); return v; };
  const term = () => { let v = unary(); for (;;) { const p = peek();
    if (p === '*') { next(); v *= unary(); } else if (p === '/') { next(); v /= unary(); }
    else if (p !== undefined && (p === '(' || /^[a-z\d.]/.test(p))) v *= unary(); else return v; } };
  const unary = () => peek() === '-' ? (next(), -unary()) : peek() === '+' ? (next(), unary()) : power();
  const power = () => { const b = post(); if (peek() === '^') { next(); return Math.pow(b, unary()); } return b; };
  const post = () => { let v = prim(); while (peek() === '!') { next(); if (v < 0 || v > 170 || v % 1) throw Error('Factorial needs a whole number 0–170.'); let f = 1; for (let k = 2; k <= v; k++) f *= k; v = f; } return v; };
  const prim = () => { const t = next();
    if (t === undefined) throw Error('Incomplete expression.');
    if (t === '(') { const v = expr(); close(); return v; }
    if (/^[\d.]/.test(t)) return parseFloat(t);
    if (Object.prototype.hasOwnProperty.call(F, t)) { let a; if (peek() === '(') { next(); a = expr(); close(); } else a = unary(); return F[t](a); }
    if (t === 'pi') return Math.PI; if (t === 'e') return Math.E; if (t === 'x') return x;
    throw Error(`Unknown symbol "${t}".`); };
  const v = expr(); if (i < T.length) throw Error(`Unexpected "${T[i]}".`); return v;
}
function solveMath(src, deg) {
  if (src.includes('=')) {
    const P = src.split('='); if (P.length !== 2 || !P[1].trim()) throw Error('Use exactly one "=" sign.');
    const f = x => mathEval(P[0], x, deg) - mathEval(P[1], x, deg), c = f(0), f1 = f(1), fm1 = f(-1), f2 = f(2), a = (f1 + fm1) / 2 - c, b = (f1 - fm1) / 2;
    if (![c, f1, fm1, f2, a, b].every(Number.isFinite)) throw Error('Only real-valued linear and quadratic equations in x are supported.');
    const scale = Math.max(1, Math.abs(a), Math.abs(b), Math.abs(c), Math.abs(f2)), z = v => Math.abs(v) < 1e-9 * scale;
    if (Math.abs(f2 - (4 * a + 2 * b + c)) > 1e-6 * scale) throw Error('Only linear and quadratic equations in x are supported.');
    const steps = [`Rearrange to one side: ${fmt(a)}x² + ${fmt(b)}x + ${fmt(c)} = 0`]; let ans;
    if (z(a)) {
      if (z(b)) ans = z(c) ? 'Every x works (infinitely many solutions)' : 'No solution';
      else { steps.push(`Linear equation: ${fmt(b)}x = ${fmt(-c)}`, `Divide both sides by ${fmt(b)}`); ans = `x = ${fmt(-c / b)}`; }
    } else {
      const D = b * b - 4 * a * c; steps.push(`Quadratic: a = ${fmt(a)}, b = ${fmt(b)}, c = ${fmt(c)}`, `Discriminant D = b² − 4ac = ${fmt(D)}`, 'Use x = (−b ± √D) ÷ 2a');
      if (z(D)) ans = `x = ${fmt(-b / (2 * a))} (repeated root)`;
      else if (D > 0) ans = `x = ${fmt((-b + Math.sqrt(D)) / (2 * a))}  or  x = ${fmt((-b - Math.sqrt(D)) / (2 * a))}`;
      else ans = `x = ${fmt(-b / (2 * a))} ± ${fmt(Math.sqrt(-D) / (2 * Math.abs(a)))}i (no real roots)`;
    }
    return { steps, answer: ans, lines: [src, ans] };
  }
  const v = mathEval(src, NaN, deg);
  if (Number.isNaN(v)) throw Error('Could not evaluate. If it contains x, write an equation (2x+3=11) or press Graph.');
  return { steps: [`${src} = ${fmt(v)}`], answer: fmt(v), lines: [`${src} = ${fmt(v)}`] };
}
