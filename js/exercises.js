// Ejercicios interactivos: los que se tocan, arrastran y prueban.
// Cada función recibe (card, ctx) y dibuja en ctx.body. Para calificar llama a
// ctx.finish(correcto, textoOpcional). ctx.action() agrega un botón abajo.
import { h, svg, md, mdi, shuffle, buzz, drag, fmt, fmtVal, clamp, snap } from './util.js';
import { compile } from './expr.js';
import { play } from './sound.js';

const range = (n) => Array.from({ length: n }, (_, i) => i);
const nudge = (el, cls = 'nope', ms = 420) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), ms); };
const key = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(e); } };
const underFinger = (ev, sel) => document.elementFromPoint(ev.clientX, ev.clientY)?.closest(sel);

// ───── Conecta: une cada elemento con su pareja ─────
export function match(card, ctx) {
  const n = card.pairs.length;
  const left = shuffle(range(n));
  let right = shuffle(range(n));
  for (let t = 0; t < 8 && right.some((v, i) => v === left[i]); t++) right = shuffle(range(n));

  const lines = svg('svg', { class: 'match-lines', 'aria-hidden': 'true' });
  const temp = svg('line', { class: 'temp' });
  const wrap = h('div', { class: 'match' }, lines);
  const links = [];
  let sel = null, mistakes = 0;

  const anchor = (el) => {
    const w = wrap.getBoundingClientRect(), r = el.getBoundingClientRect();
    return [(el.dataset.side === 'l' ? r.right : r.left) - w.left, r.top - w.top + r.height / 2];
  };
  const place = (line, a, b) => { line.setAttribute('x1', a[0]); line.setAttribute('y1', a[1]); line.setAttribute('x2', b[0]); line.setAttribute('y2', b[1]); };
  const redraw = () => links.forEach(({ line, a, b }) => place(line, anchor(a), anchor(b)));
  const select = (el) => { sel?.classList.remove('sel'); sel = el; el?.classList.add('sel'); if (el) play('tap'); };

  function attempt(a, b) {
    select(null);
    if (a.dataset.k === b.dataset.k) {
      const line = svg('line', { class: 'link' });
      lines.append(line);
      links.push({ line, a, b });
      redraw();
      [a, b].forEach((x) => { x.classList.add('linked'); x.setAttribute('aria-disabled', 'true'); });
      play('link'); buzz(8);
      if (links.length === n) setTimeout(() => ctx.finish(mistakes <= (n >= 4 ? 1 : 0), mistakes ? (mistakes === 1 ? 'Tuviste 1 intento fallido.' : `Tuviste ${mistakes} intentos fallidos.`) : null), 350);
    } else {
      mistakes++;
      nudge(a); nudge(b); buzz([20, 40, 20]);
    }
  }

  const tile = (k, side) => {
    const el = h('div', { class: 'tile match-tile', role: 'button', tabindex: 0, 'data-k': k, 'data-side': side, html: mdi(card.pairs[k][side === 'l' ? 0 : 1]) });
    const press = () => {
      if (ctx.done() || el.classList.contains('linked')) return false;
      if (sel && sel.dataset.side !== side) { attempt(sel, el); return false; }
      select(sel === el ? null : el);
      return sel === el;
    };
    el.addEventListener('keydown', key(press));
    drag(el, {
      start: press,
      move: (ev) => {
        const w = wrap.getBoundingClientRect();
        if (!temp.isConnected) lines.append(temp);
        place(temp, anchor(el), [ev.clientX - w.left, ev.clientY - w.top]);
      },
      end: (ev, dx, dy, cancelled) => {
        temp.remove();
        const over = !cancelled && underFinger(ev, '.match-tile');
        if (over && over !== el && over.dataset.side !== side && !over.classList.contains('linked') && wrap.contains(over)) attempt(el, over);
      },
    });
    return el;
  };
  wrap.append(h('div', { class: 'match-col' }, ...left.map((k) => tile(k, 'l'))), h('div', { class: 'match-col' }, ...right.map((k) => tile(k, 'r'))));
  new ResizeObserver(redraw).observe(wrap);
  ctx.body.append(wrap);
}

// ───── Desliza: manda cada ficha a la izquierda o a la derecha ─────
export function swipe(card, ctx) {
  const items = shuffle(card.items);
  const n = items.length;
  let i = 0, wrong = 0, flying = false;
  const dots = h('div', { class: 'dots', 'aria-hidden': 'true' }, ...items.map(() => h('i')));
  const deck = h('div', { class: 'deck' });
  const btn = (side) => h('button', { class: `tile side side-${side}`, onclick: () => commit(side) },
    h('span', { class: 'arrow', 'aria-hidden': 'true' }, side === 'left' ? '←' : '→'), card[side]);
  const sides = h('div', { class: 'sides' }, btn('left'), btn('right'));

  function commit(side) {
    if (flying || ctx.done() || i >= n) return;
    flying = true;
    const top = deck.lastElementChild;
    const good = items[i].side === side;
    if (!good) wrong++;
    items[i].good = good;
    dots.children[i].className = good ? 'ok' : 'bad';
    top.classList.add('fly', good ? 'ok' : 'bad');
    top.style.transform = `translate(${side === 'left' ? -130 : 130}%, 10px) rotate(${side === 'left' ? -18 : 18}deg)`;
    play(good ? 'link' : 'wrong'); buzz(good ? 8 : [20, 40, 20]);
    setTimeout(() => { flying = false; i++; if (i < n) draw(); else end(); }, 300);
  }

  function end() {
    deck.replaceWith(h('ul', { class: 'review-list' }, ...items.map((it) => h('li', { class: it.good ? 'ok' : 'bad' },
      h('span', { class: 'mark', 'aria-label': it.good ? 'Bien' : 'Mal' }, it.good ? '✓' : '✕'),
      h('span', {}, h('span', { html: mdi(it.text) }), h('b', {}, card[it.side]), it.why && h('small', {}, it.why))))));
    sides.remove();
    ctx.finish(wrong <= (n >= 5 ? 1 : 0), wrong ? `Acertaste ${n - wrong} de ${n}.` : null);
  }

  function draw() {
    deck.replaceChildren(...items.slice(i, i + 3).map((it, d) => h('div', { class: 'deck-card', style: `--d:${d}` }, h('span', { html: mdi(it.text) }))).reverse());
    const top = deck.lastElementChild;
    drag(top, {
      start: () => !flying,
      move: (ev, dx) => {
        top.classList.add('held');
        top.style.transform = `translateX(${dx}px) rotate(${dx / 20}deg)`;
        sides.children[0].classList.toggle('lean', dx < -40);
        sides.children[1].classList.toggle('lean', dx > 40);
      },
      end: (ev, dx, dy, cancelled) => {
        top.classList.remove('held');
        [...sides.children].forEach((s) => s.classList.remove('lean'));
        if (!cancelled && Math.abs(dx) > 70) commit(dx < 0 ? 'left' : 'right');
        else top.style.transform = '';
      },
    });
  }
  draw();
  ctx.body.append(dots, deck, sides);
}

// ───── Pinta: colorea la cantidad correcta de partes ─────
export function shade(card, ctx) {
  const { parts, answer } = card;
  const on = new Set();
  const cells = [];
  const out = h('p', { class: 'readout', 'aria-live': 'polite' });
  const update = () => {
    cells.forEach((c, i) => c.classList.toggle('on', on.has(i)));
    out.textContent = `${on.size} de ${parts} ${parts === 1 ? 'parte' : 'partes'}`;
    if (check) check.disabled = !on.size;
  };
  let holder;
  if (card.shape === 'pie') {
    holder = svg('svg', { class: 'pie', viewBox: '-104 -104 208 208' });
    const pt = (i) => { const a = (i / parts) * 2 * Math.PI - Math.PI / 2; return `${(100 * Math.cos(a)).toFixed(2)} ${(100 * Math.sin(a)).toFixed(2)}`; };
    for (const i of range(parts)) {
      cells.push(svg('path', { class: 'cell', 'data-i': i, d: parts === 1 ? 'M-100 0a100 100 0 1 0 200 0a100 100 0 1 0-200 0' : `M0 0L${pt(i)}A100 100 0 0 1 ${pt(i + 1)}Z` }));
    }
    holder.append(...cells);
  } else {
    const cols = card.shape === 'bar' ? parts : card.cols || Math.ceil(Math.sqrt(parts));
    holder = h('div', { class: `cells cells-${card.shape}`, style: `--cols:${cols}` });
    for (const i of range(parts)) cells.push(h('div', { class: 'cell', 'data-i': i }));
    holder.append(...cells);
  }
  let mode = true;
  const touch = (at) => {
    const c = underFinger(at, '.cell');
    if (!c || !holder.contains(c)) return;
    const i = Number(c.dataset.i);
    if (on.has(i) === mode) return;
    if (mode) on.add(i); else on.delete(i);
    play('tap');
    update();
  };
  // Un dedo rápido manda pocos puntos: se recorre la línea entre uno y otro para no saltarse casillas.
  let last;
  const paint = (ev) => {
    const to = { clientX: ev.clientX, clientY: ev.clientY };
    const n = last ? Math.ceil(Math.hypot(to.clientX - last.clientX, to.clientY - last.clientY) / 12) : 1;
    for (let k = 1; k <= n; k++) {
      const f = k / n;
      touch(last ? { clientX: last.clientX + (to.clientX - last.clientX) * f, clientY: last.clientY + (to.clientY - last.clientY) * f } : to);
    }
    last = to;
  };
  drag(holder, {
    start: (ev) => {
      const c = !ctx.done() && ev.target.closest?.('.cell');
      if (!c) return false;
      mode = !on.has(Number(c.dataset.i));
      last = null;
      paint(ev);
    },
    move: paint,
  });
  // Con teclado: flechas para sumar o quitar partes.
  holder.setAttribute('tabindex', 0);
  holder.setAttribute('role', 'group');
  holder.setAttribute('aria-label', `Figura de ${parts} partes. Flecha arriba pinta, flecha abajo borra.`);
  holder.addEventListener('keydown', (e) => {
    if (ctx.done()) return;
    if (e.key === 'ArrowUp') { const i = range(parts).find((x) => !on.has(x)); if (i != null) on.add(i); } else if (e.key === 'ArrowDown') on.delete([...on].pop()); else return;
    e.preventDefault(); update();
  });
  ctx.body.append(h('div', { class: 'shade' }, holder), out);
  const check = ctx.action('Comprobar', () => {
    const good = on.size === answer;
    if (!good) cells.forEach((c, i) => c.classList.toggle('should', i < answer));
    ctx.finish(good, good ? null : `Eran ${answer} de ${parts}; pintaste ${on.size}.`);
  });
  update();
}

// ───── Detecta: toca el fragmento que cumple lo que se pide ─────
export function spot(card, ctx) {
  const target = new Set(card.answer);
  const many = target.size > 1;
  const on = new Set();
  const code = card.mode === 'code';
  const parts = card.parts.map((p, i) => h('span', {
    class: 'frag', role: 'button', tabindex: 0,
    onclick: () => toggle(i), onkeydown: key(() => toggle(i)),
  }, code && h('span', { class: 'ln', 'aria-hidden': 'true' }, i + 1), code ? h('code', {}, p) : p));
  function toggle(i) {
    if (ctx.done()) return;
    if (on.has(i)) on.delete(i); else { if (!many) on.clear(); on.add(i); }
    parts.forEach((p, k) => { p.classList.toggle('on', on.has(k)); p.setAttribute('aria-pressed', on.has(k)); });
    check.disabled = !on.size;
    play('tap');
  }
  ctx.body.append(h('div', { class: `spot spot-${code ? 'code' : 'text'}` }, ...parts.flatMap((p, i) => (i && !code ? [' ', p] : [p]))));
  if (many) ctx.body.append(h('p', { class: 'readout' }, `Son ${target.size}.`));
  const check = ctx.action('Comprobar', () => {
    const good = on.size === target.size && [...on].every((i) => target.has(i));
    parts.forEach((p, i) => { if (target.has(i)) p.classList.add('good'); else if (on.has(i)) p.classList.add('bad'); });
    ctx.finish(good);
  }, { disabled: true });
}

// ───── Completa: coloca las fichas en los huecos ─────
export function gaps(card, ctx) {
  const bank = shuffle([...card.answers, ...(card.extra || [])]).map((text, id) => ({ id, text }));
  const box = h('div', { class: 'gaps', html: md(card.text).replace(/_{3,}/g, '<button class="gap" type="button"></button>') });
  const holes = [...box.querySelectorAll('.gap')];
  const filled = holes.map(() => null);
  const pool = h('div', { class: 'pool' }, ...bank.map((b) => h('button', { class: 'tile token', onclick: () => put(b) }, b.text)));
  const draw = () => {
    holes.forEach((g, i) => { g.textContent = filled[i]?.text ?? ''; g.classList.toggle('full', Boolean(filled[i])); g.setAttribute('aria-label', filled[i] ? `Hueco ${i + 1}: ${filled[i].text}` : `Hueco ${i + 1}, vacío`); });
    holes.forEach((g, i) => g.classList.toggle('next', i === filled.indexOf(null)));
    bank.forEach((b, k) => { const used = filled.includes(b); pool.children[k].classList.toggle('used', used); pool.children[k].disabled = used; });
    check.disabled = filled.includes(null);
  };
  function put(b) {
    const i = filled.indexOf(null);
    if (i < 0 || ctx.done()) return;
    filled[i] = b; play('tap'); draw();
  }
  holes.forEach((g, i) => g.addEventListener('click', () => { if (!ctx.done() && filled[i]) { filled[i] = null; play('tap'); draw(); } }));
  ctx.body.append(box, pool);
  const check = ctx.action('Comprobar', () => {
    const ok = holes.map((g, i) => filled[i].text === card.answers[i]);
    holes.forEach((g, i) => g.classList.add(ok[i] ? 'good' : 'bad'));
    pool.remove();
    ctx.finish(ok.every(Boolean), ok.every(Boolean) ? null : `Era: ${card.answers.join(' · ')}`);
  });
  draw();
}

// ───── Ubica: arrastra cada evento a su lugar en la línea ─────
export function timeline(card, ctx) {
  const { min, max, unit, tolerance } = card;
  const n = card.events.length;
  const span = max - min;
  const step = card.step || Math.max(span <= 20 ? 0.5 : 1, Math.round(span / 200));
  const slots = shuffle(range(n));
  const start = card.events.map((_, i) => snap(min + span * ((slots[i] + 1) / (n + 1)), step, min));
  const board = h('div', { class: 'tl', style: `--rows:${n}` });
  const pct = (v) => ((v - min) / span) * 100;
  const pins = card.events.map((ev, i) => {
    const val = h('b');
    const flag = h('div', { class: 'tl-flag', tabindex: 0, role: 'slider', 'aria-label': ev.label, 'aria-valuemin': min, 'aria-valuemax': max }, h('span', {}, ev.label), val);
    const stem = h('i', { class: 'tl-stem' });
    const row = h('div', { class: 'tl-pin', style: `--row:${i}` }, stem, flag);
    const pin = { v: start[i], row, flag, val, at: ev.at };
    pin.set = (v) => {
      pin.v = clamp(v, min, max);
      row.style.setProperty('--x', `${pct(pin.v)}%`);
      row.style.setProperty('--shift', `${-pct(pin.v)}%`);
      val.textContent = fmtVal(pin.v, unit);
      flag.setAttribute('aria-valuenow', pin.v);
      flag.setAttribute('aria-valuetext', fmtVal(pin.v, unit));
    };
    pin.set(pin.v);
    let from = 0;
    drag(flag, {
      start: () => { if (ctx.done()) return false; from = pin.v; row.classList.add('held'); play('tap'); },
      move: (e, dx) => pin.set(snap(from + (dx / board.clientWidth) * span, step, min)),
      end: () => row.classList.remove('held'),
    });
    flag.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -10, ArrowUp: 10 }[e.key];
      if (!d || ctx.done()) return;
      e.preventDefault(); pin.set(snap(pin.v + d * step, step, min));
    });
    return pin;
  });
  board.append(...pins.map((p) => p.row), h('div', { class: 'tl-axis' }));
  const marks = [min, min + span / 2, max].map((v) => h('span', {}, fmtVal(snap(v, step, min), unit)));
  ctx.body.append(board, h('div', { class: 'scale' }, ...marks));
  ctx.action('Comprobar', () => {
    let ok = 0;
    for (const p of pins) {
      const mine = p.v, good = Math.abs(mine - p.at) <= tolerance;
      if (good) ok++;
      p.row.classList.add('settle', good ? 'good' : 'bad');
      p.set(p.at);
      if (!good) p.val.append(h('small', {}, ` tú: ${fmtVal(mine, unit)}`));
    }
    ctx.finish(ok === n, ok === n ? null : `${ok} de ${n} en su lugar. Ya las moví a donde van.`);
  });
}

// ───── Experimenta: mueve controles y mira cómo cambia la curva ─────
export function simPlot(card, onChange) {
  const { params, x, unit, goal } = card;
  const f = compile(card.formula, ['x', ...params.map((p) => p.id)]);
  const scope = Object.fromEntries(params.map((p) => [p.id, p.start]));
  const W = 320, H = 190, N = 64;
  const xs = range(N + 1).map((i) => x.min + ((x.max - x.min) * i) / N);
  // Escala fija, para que se note cuando la curva crece.
  let lo = 0, hi = goal ? goal.y * 1.7 : 0;
  for (const corner of range(2 ** params.length)) {
    const sc = Object.fromEntries(params.map((p, i) => [p.id, corner & (1 << i) ? p.max : p.min]));
    for (const v of xs) { const y = f({ ...sc, x: v }); if (Number.isFinite(y)) { lo = Math.min(lo, y); if (!goal) hi = Math.max(hi, y); } }
  }
  if (goal) lo = Math.max(lo, -Math.abs(goal.y) * 1.7);
  if (hi <= lo) hi = lo + 1;
  const px = (v) => ((v - x.min) / (x.max - x.min)) * W;
  const py = (v) => H - ((v - lo) / (hi - lo)) * H;
  const line = svg('path', { class: 'curve' });
  const area = svg('path', { class: 'area' });
  const plot = svg('svg', { class: 'plot', viewBox: `0 0 ${W} ${H}`, 'aria-hidden': 'true' },
    ...range(5).map((i) => svg('path', { class: 'grid', d: `M0 ${(H * i) / 4}H${W}M${(W * i) / 4} 0V${H}` })),
    lo < 0 && svg('path', { class: 'zero', d: `M0 ${py(0)}H${W}` }), area, line);
  const dot = svg('circle', { class: 'dot', r: 6 });
  if (goal) plot.append(svg('circle', { class: 'goal-halo', cx: px(goal.x), cy: py(goal.y), r: 15 }), svg('circle', { class: 'goal', cx: px(goal.x), cy: py(goal.y), r: 9 }));
  plot.append(dot);
  const out = h('p', { class: 'readout', 'aria-live': 'polite' });
  const atX = goal ? goal.x : x.max;
  const draw = () => {
    const pts = xs.map((v) => [px(v), clamp(py(f({ ...scope, x: v })), -400, 600)]).filter((p) => p.every(Number.isFinite));
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('');
    line.setAttribute('d', d);
    area.setAttribute('d', `${d}L${W} ${py(Math.max(lo, 0))}L0 ${py(Math.max(lo, 0))}Z`);
    const y = f({ ...scope, x: atX });
    dot.setAttribute('cx', px(atX)); dot.setAttribute('cy', clamp(py(y), -20, H + 20));
    out.replaceChildren(`${x.label || 'x'}: ${fmtVal(atX, x.unit)} → `, h('b', {}, fmtVal(Number(y.toPrecision(5)), unit)));
    onChange?.(y);
  };
  const knobs = params.map((p) => {
    const val = h('b', {}, fmtVal(p.start, p.unit));
    const input = h('input', { type: 'range', class: 'slider', min: p.min, max: p.max, step: p.step, value: p.start, 'aria-label': p.label });
    input.addEventListener('input', () => { scope[p.id] = Number(input.value); val.textContent = fmtVal(scope[p.id], p.unit); draw(); });
    return h('label', { class: 'knob' }, h('span', {}, p.label, val), input);
  });
  draw();
  const el = h('div', { class: 'sim' }, h('div', { class: 'plot-box' }, plot),
    h('div', { class: 'scale' }, h('span', {}, fmtVal(x.min, x.unit)), h('span', {}, x.label || ''), h('span', {}, fmtVal(x.max, x.unit))), out, ...knobs);
  return { el, value: () => f({ ...scope, x: atX }), lock: () => el.querySelectorAll('input').forEach((i) => { i.disabled = true; }) };
}

export function sim(card, ctx) {
  const { goal, unit } = card;
  const p = simPlot(card);
  ctx.body.append(p.el);
  ctx.action('Comprobar', () => {
    p.lock();
    const y = p.value(), good = Math.abs(y - goal.y) <= goal.tolerance;
    p.el.classList.add(good ? 'good' : 'bad');
    ctx.finish(good, good ? null : `Buscabas ${fmtVal(goal.y, unit)} y llegaste a ${fmtVal(Number(y.toPrecision(4)), unit)}. ${solve(card) || ''}`);
  });
}

// Busca una combinación de controles que cumpla la meta (o null si no existe).
export function solutionFor(card) {
  const f = compile(card.formula, ['x', ...card.params.map((p) => p.id)]);
  let best = null;
  const walk = (i, scope) => {
    if (i === card.params.length) {
      const err = Math.abs(f({ ...scope, x: card.goal.x }) - card.goal.y);
      if (Number.isFinite(err) && (!best || err < best.err)) best = { err, scope: { ...scope } };
      return;
    }
    const p = card.params[i], count = Math.min(400, Math.round((p.max - p.min) / p.step));
    for (let k = 0; k <= count; k++) walk(i + 1, { ...scope, [p.id]: snap(p.min + ((p.max - p.min) * k) / count, p.step, p.min) });
  };
  walk(0, {});
  return best && best.err <= card.goal.tolerance ? best.scope : null;
}
const solve = (card) => { const sc = solutionFor(card); return sc && `Una solución: ${card.params.map((p) => `${p.label.toLowerCase()} ${fmtVal(sc[p.id], p.unit)}`).join(', ')}.`; };

// ───── Paso a paso: predice qué pasa en cada línea ─────
export function trace(card, ctx) {
  const rows = card.lines.map((t, i) => h('div', { class: 'tr-line' }, h('span', { class: 'ln', 'aria-hidden': 'true' }, i + 1), h('code', {}, t), h('span', { class: 'tr-val' })));
  const ask = h('div', { class: 'tr-ask' });
  let k = 0, wrong = 0;
  const next = () => {
    rows.forEach((r, i) => { r.classList.toggle('now', i === card.steps[k]?.line - 1); r.classList.toggle('past', !card.steps[k] || i < card.steps[k].line - 1); });
    const st = card.steps[k];
    if (!st) { ask.remove(); return ctx.finish(wrong <= (card.steps.length >= 4 ? 1 : 0), wrong ? `${card.steps.length - wrong} de ${card.steps.length} pasos bien.` : null); }
    ask.replaceChildren(h('p', { html: mdi(st.q) }), h('div', { class: 'pool' }, ...shuffle(st.options).map((o) => h('button', {
      class: 'tile token', onclick: (e) => {
        if (ask.dataset.busy) return;
        const good = o === st.answer;
        if (!good) wrong++;
        ask.dataset.busy = 1;
        e.currentTarget.classList.add(good ? 'good' : 'bad');
        play(good ? 'link' : 'wrong'); buzz(good ? 8 : [20, 40, 20]);
        const cell = rows[st.line - 1].querySelector('.tr-val');
        cell.textContent = st.answer; cell.classList.add(good ? 'ok' : 'bad');
        setTimeout(() => { delete ask.dataset.busy; k++; next(); }, good ? 450 : 1100);
      },
    }, o))));
  };
  ctx.body.append(h('div', { class: 'trace' }, ...rows), ask);
  next();
}

// ───── Conversa: elige qué responder ─────
export function dialogue(card, ctx) {
  const chat = h('div', { class: 'chat' });
  const opts = h('div', { class: 'chat-options' });
  let k = 0, wrong = 0;
  const say = (text, me, cls = '') => {
    const b = h('div', { class: `bubble ${me ? 'me' : 'them'} ${cls}`, html: mdi(text) });
    chat.append(b);
    requestAnimationFrame(() => (opts.isConnected ? opts : b).scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    return b;
  };
  const turn = () => {
    const t = card.turns[k];
    if (!t) {
      opts.remove();
      if (card.end) say(card.end);
      return ctx.finish(wrong <= (card.turns.length >= 3 ? 1 : 0), wrong ? 'No todas a la primera, pero llegaste.' : null);
    }
    say(t.say);
    opts.replaceChildren(...shuffle(t.options.map((_, i) => i)).map((i) => h('button', {
      class: 'tile option', html: mdi(t.options[i]), onclick: (e) => {
        if (opts.dataset.busy) return;
        const good = i === t.answer;
        if (good) {
          opts.dataset.busy = 1;
          say(t.options[i], true); play('link'); buzz(8);
          setTimeout(() => { delete opts.dataset.busy; k++; turn(); }, 650);
        } else {
          wrong++;
          e.currentTarget.disabled = true; e.currentTarget.classList.add('bad');
          play('wrong'); buzz([20, 40, 20]);
          say(t.hint || 'Mmm, piénsalo otra vez.', false, 'hintb');
        }
      },
    })));
  };
  ctx.body.append(h('p', { class: 'chat-who' }, card.who), chat, opts);
  turn();
}

// ───── Equilibra: quita pesos de la balanza hasta despejar la x ─────
export function balance(card, ctx) {
  const x = (card.right.n - card.left.n) / (card.left.x - card.right.x);
  const start = () => ({ left: { ...card.left }, right: { ...card.right } });
  let st = start(), guess = 1;
  const eq = h('p', { class: 'eq', 'aria-live': 'polite' });
  const beam = h('div', { class: 'beam' });
  const pans = { left: h('div', { class: 'pan' }), right: h('div', { class: 'pan' }) };
  const side = ({ x: a, n }) => [a ? `${a === 1 ? '' : a}x` : '', n ? String(n) : ''].filter(Boolean).join(' + ') || '0';
  const weight = (s) => s.x * x + s.n;
  const share = h('button', { class: 'tile token share', onclick: () => {
    const [xs, ns] = st.left.x ? ['left', 'right'] : ['right', 'left'];
    const k = st[xs].x;
    st[ns].n /= k; st[xs].x = 1;
    play('link'); draw();
  } });
  const undo = h('button', { class: 'tile token', onclick: () => { st = start(); draw(); } }, 'Reiniciar');
  const out = h('b', {});
  const stepper = h('div', { class: 'stepper' },
    h('button', { class: 'tile', 'aria-label': 'Menos', onclick: () => { guess = Math.max(0, guess - 1); out.textContent = guess; play('tap'); } }, '−'),
    h('span', { 'aria-live': 'polite' }, 'x = ', out),
    h('button', { class: 'tile', 'aria-label': 'Más', onclick: () => { guess++; out.textContent = guess; play('tap'); } }, '+'));
  out.textContent = guess;
  const block = (s, k) => h('button', {
    class: `block block-${k}`, 'aria-label': k === 'x' ? 'Quitar una x' : 'Quitar un 1',
    onclick: () => { if (ctx.done()) return; st[s][k]--; play('tap'); buzz(6); draw(); },
  }, k === 'x' ? 'x' : '1');
  function draw() {
    const l = weight(st.left), r = weight(st.right), even = l === r;
    eq.replaceChildren(side(st.left), h('i', { class: even ? '' : 'off' }, even ? '=' : l > r ? '>' : '<'), side(st.right));
    for (const s of ['left', 'right']) pans[s].replaceChildren(h('div', { class: 'load' }, ...range(st[s].x).map(() => block(s, 'x')), ...range(st[s].n).map(() => block(s, 'n'))));
    beam.style.setProperty('--tilt', `${clamp((r - l) * 2.2, -11, 11)}deg`);
    beam.classList.toggle('even', even);
    const [xs, ns] = st.left.x ? [st.left, st.right] : [st.right, st.left];
    const can = even && xs.x > 1 && !xs.n && !ns.x && ns.n % xs.x === 0 && ns.n > 0;
    share.hidden = !can;
    share.textContent = `Repartir en ${xs.x} grupos`;
  }
  beam.append(h('div', { class: 'bar' }), pans.left, pans.right);
  ctx.body.append(eq, h('div', { class: 'scales' }, beam, h('div', { class: 'post' })),
    h('p', { class: 'readout' }, 'Toca un peso para quitarlo. Lo que quites de un lado, quítalo del otro.'),
    h('div', { class: 'pool' }, undo, share), stepper);
  draw();
  ctx.action('Comprobar', () => {
    stepper.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const good = guess === x;
    ctx.finish(good, good ? null : `x = ${x}: así cada lado pesa ${weight(card.left)}.`);
  });
}

// ───── Ordena: arrastra las filas ─────
export function order(card, ctx) {
  let seq = shuffle(card.items);
  for (let t = 0; t < 8 && seq.every((v, i) => v === card.items[i]); t++) seq = shuffle(card.items);
  const list = h('ol', { class: 'sortable' });
  const rows = seq.map((item) => h('li', { class: 'tile sort-row', tabindex: 0, 'data-item': item },
    h('span', { html: mdi(item) }), h('span', { class: 'grip', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24"><path d="M5 8.500h14M5 15.500h14"/></svg>' })));
  list.append(...rows);
  const slide = (row, was) => {
    const d = was - row.getBoundingClientRect().top;
    if (!d) return;
    row.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 160, easing: 'ease-out' });
  };
  const swapWith = (row, other, before) => {
    const was = other.getBoundingClientRect().top;
    // Se mueve la otra fila, nunca la que arrastras: moverla en el DOM soltaría el dedo.
    list.insertBefore(other, before ? row.nextSibling : row);
    slide(other, was);
    play('tap');
  };
  rows.forEach((row) => {
    let base = 0; // cuánto se ha movido la fila dentro de la lista desde que la tomaste
    drag(row, {
      start: () => { if (ctx.done()) return false; base = row.offsetTop; row.classList.add('held'); },
      move: (e, dx, dy) => {
        const at = base + dy; // posición que pide el dedo
        const prev = row.previousElementSibling, next = row.nextElementSibling;
        if (next && at + row.offsetHeight > next.offsetTop + next.offsetHeight / 2) swapWith(row, next, false);
        else if (prev && at < prev.offsetTop + prev.offsetHeight / 2) swapWith(row, prev, true);
        row.style.transform = `translateY(${base + dy - row.offsetTop}px)`;
      },
      end: () => { row.classList.remove('held'); row.style.transform = ''; },
    });
    row.addEventListener('keydown', (e) => {
      if (ctx.done()) return;
      const o = e.key === 'ArrowUp' ? row.previousElementSibling : e.key === 'ArrowDown' ? row.nextElementSibling : null;
      if (!o) return;
      e.preventDefault(); swapWith(row, o, e.key === 'ArrowUp'); row.focus();
    });
  });
  ctx.body.append(list);
  ctx.action('Comprobar', () => {
    const now = [...list.children];
    const ok = now.map((r, i) => r.dataset.item === card.items[i]);
    now.forEach((r, i) => r.classList.add(ok[i] ? 'good' : 'bad'));
    const good = ok.every(Boolean);
    ctx.finish(good, good ? null : `Orden correcto: ${card.items.join(' → ')}`);
  });
}

// Demostración para la lección de Eratóstenes: la sombra cambia con la distancia.
export function sunDemo() {
  const R = 168, cx = 160, cy = 232, stick = 42;
  const rad = (d) => (d * Math.PI) / 180;
  const at = (deg, r) => [cx - r * Math.sin(rad(deg)), cy - r * Math.cos(rad(deg))];
  const P = (p) => p.map((v) => v.toFixed(1)).join(' ');
  const el = svg('svg', { class: 'sun', viewBox: '0 0 320 240', 'aria-hidden': 'true' });
  const out = h('p', { class: 'readout', 'aria-live': 'polite' });
  const draw = (deg) => {
    const base = at(deg, R), top = at(deg, R + stick);
    // El rayo baja vertical desde la punta del palo hasta tocar el suelo.
    const y = cy - Math.sqrt(Math.max(0, R * R - (top[0] - cx) ** 2));
    el.replaceChildren(
      ...[40, 80, 120, 160, 200, 240, 280].map((x) => svg('path', { class: 'ray', d: `M${x} 0V${(cy - Math.sqrt(R * R - (x - cx) ** 2)).toFixed(1)}` })),
      svg('circle', { class: 'earth', cx, cy, r: R }),
      svg('path', { class: 'radius', d: `M${cx} ${cy}V${cy - R}M${cx} ${cy}L${P(base)}` }),
      svg('path', { class: 'shadow', d: `M${P(base)}A${R} ${R} 0 0 0 ${top[0].toFixed(1)} ${y.toFixed(1)}` }),
      svg('path', { class: 'last-ray', d: `M${top[0].toFixed(1)} 0V${y.toFixed(1)}` }),
      svg('path', { class: 'stick', d: `M${cx} ${cy - R}V${cy - R - stick}M${P(base)}L${P(top)}` }));
    out.replaceChildren(`${fmtVal(Math.round((deg * 111) / 10) * 10, 'km')} entre ciudades → sombra de `, h('b', {}, `${fmt(deg, 1)}°`));
  };
  const input = h('input', { type: 'range', class: 'slider', min: 0, max: 30, step: 0.2, value: 14, 'aria-label': 'Distancia entre las ciudades' });
  input.addEventListener('input', () => draw(Number(input.value)));
  draw(14);
  return h('div', { class: 'sim' }, h('div', { class: 'plot-box' }, el), out, h('label', { class: 'knob' }, h('span', {}, 'Aleja Alejandría de Siene'), input));
}
