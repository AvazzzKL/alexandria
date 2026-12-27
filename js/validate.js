// Revisa y limpia cada tarjeta que escribe la IA. Si algo no cuadra, se descarta.
import { solutionFor } from './exercises.js';
import { parseNum } from './util.js';

const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : typeof v === 'number' ? String(v) : null);
// Los campos numéricos deben venir como número de JSON; si Gemini los manda como texto, van en formato colombiano.
const num = (v) => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !v.trim()) return NaN;
  const n = parseNum(v);
  return Number.isNaN(n) ? Number(v) : n;
};
const list = (v) => (Array.isArray(v) ? v.map(str).filter(Boolean) : []);
const uniq = (a) => new Set(a).size === a.length;
const between = (n, a, b) => Number.isInteger(n) && n >= a && n <= b;

// Acepta la respuesta como índice o como el texto de la opción.
function indexIn(options, answer) {
  if (typeof answer === 'string' && options.includes(answer.trim())) return options.indexOf(answer.trim());
  const i = num(answer);
  return between(i, 0, options.length - 1) ? i : -1;
}

const RULES = {
  concept(c) {
    const title = str(c.title), body = str(c.body);
    return title && body && { title, body };
  },
  mcq(c) {
    const options = list(c.options), answer = indexIn(options, c.answer);
    return str(c.q) && between(options.length, 2, 5) && uniq(options) && answer >= 0 && { options, answer };
  },
  tf(c) {
    let a = c.answer;
    if (typeof a === 'string') a = ['true', 'verdadero', 'v', 'si', 'sí'].includes(a.toLowerCase().trim());
    return str(c.q) && typeof a === 'boolean' && { answer: a };
  },
  fill(c) {
    const answer = str(c.answer);
    return str(c.q) && answer && { answer, accept: list(c.accept) };
  },
  order(c) {
    const items = list(c.items);
    return str(c.q) && between(items.length, 3, 6) && uniq(items) && { items };
  },
  slider(c) {
    const min = num(c.min), max = num(c.max), answer = num(c.answer);
    if (!str(c.q) || ![min, max, answer].every(Number.isFinite) || min >= max || answer < min || answer > max) return null;
    let step = num(c.step), tolerance = num(c.tolerance);
    if (!(step > 0)) step = (max - min) / 100;
    if (!(tolerance >= 0)) tolerance = step;
    // Descarta las que no se pueden acertar: ninguna posición del control cae en la respuesta.
    const nearest = Math.min(max, min + Math.round((answer - min) / step) * step);
    if (Math.abs(nearest - answer) > tolerance + (max - min) * 1e-9) return null;
    return { min, max, step, answer, tolerance, unit: str(c.unit) || '' };
  },
  match(c) {
    const pairs = (Array.isArray(c.pairs) ? c.pairs : []).map((p) => (Array.isArray(p) ? list(p) : list([p?.a, p?.b]))).filter((p) => p.length === 2);
    return between(pairs.length, 3, 5) && uniq(pairs.map((p) => p[0])) && uniq(pairs.map((p) => p[1])) && { q: str(c.q) || 'Une cada elemento con su pareja.', pairs };
  },
  swipe(c) {
    const left = str(c.left), right = str(c.right);
    const items = (Array.isArray(c.items) ? c.items : []).map((it) => {
      const text = str(it?.text);
      const side = it?.side === 'left' || it?.side === left ? 'left' : it?.side === 'right' || it?.side === right ? 'right' : null;
      return text && side && { text, side, why: str(it.why) || '' };
    }).filter(Boolean);
    const both = items.some((i) => i.side === 'left') && items.some((i) => i.side === 'right');
    return str(c.q) && left && right && left !== right && between(items.length, 4, 7) && both && { left, right, items };
  },
  shade(c) {
    const parts = num(c.parts), answer = num(c.answer);
    const shape = ['pie', 'bar', 'grid'].includes(c.shape) ? c.shape : 'grid';
    const cols = num(c.cols);
    if (!str(c.q) || !between(parts, 2, shape === 'grid' ? 100 : 12) || !between(answer, 1, parts)) return null;
    return { shape, parts, answer, ...(between(cols, 1, 10) && parts % cols === 0 ? { cols } : {}) };
  },
  spot(c) {
    const code = c.mode === 'code';
    const parts = (Array.isArray(c.parts) ? c.parts : []).map((p) => (typeof p === 'string' && p.trim() ? (code ? p.trimEnd() : p.trim()) : null)).filter(Boolean);
    const answer = [...new Set((Array.isArray(c.answer) ? c.answer : [c.answer]).map((a) => indexIn(parts, a)))];
    return str(c.q) && between(parts.length, 3, 10) && answer.length && !answer.includes(-1) && answer.length < parts.length && { mode: code ? 'code' : 'text', parts, answer };
  },
  gaps(c) {
    const text = str(c.text), answers = list(c.answers);
    const holes = (text?.match(/_{3,}/g) || []).length;
    const extra = list(c.extra).filter((e) => !answers.includes(e)).slice(0, 4);
    return text && between(holes, 1, 5) && holes === answers.length && holes + extra.length >= 2 && { q: str(c.q) || 'Completa los huecos.', text, answers, extra };
  },
  timeline(c) {
    const events = (Array.isArray(c.events) ? c.events : []).map((e) => ({ label: str(e?.label), at: num(e?.at) })).filter((e) => e.label && Number.isFinite(e.at));
    if (!str(c.q) || !between(events.length, 2, 4)) return null;
    const ats = events.map((e) => e.at), lo = Math.min(...ats), hi = Math.max(...ats);
    if (lo === hi) return null;
    let min = num(c.min), max = num(c.max), tolerance = num(c.tolerance);
    if (!Number.isFinite(min) || min > lo) min = Math.floor(lo - (hi - lo) * 0.15);
    if (!Number.isFinite(max) || max < hi) max = Math.ceil(hi + (hi - lo) * 0.15);
    const span = max - min;
    if (!(tolerance >= span * 0.03)) tolerance = span * 0.06; // que se pueda atinar con el dedo
    return { min, max, events, tolerance, unit: str(c.unit) || '' };
  },
  sim(c) {
    const params = (Array.isArray(c.params) ? c.params : []).slice(0, 2).map((p) => {
      const min = num(p?.min), max = num(p?.max), id = str(p?.id);
      if (!id || !/^[a-z]\w*$/i.test(id) || id === 'x' || !(min < max)) return null;
      let step = num(p.step), start = num(p.start);
      if (!(step > 0) || step > max - min) step = (max - min) / 50;
      if (!(start >= min && start <= max)) start = min;
      return { id, label: str(p.label) || id, min, max, step, start, unit: str(p.unit) || '' };
    });
    const x = { label: str(c.x?.label) || 'x', min: num(c.x?.min), max: num(c.x?.max), unit: str(c.x?.unit) || '' };
    const goal = { x: num(c.goal?.x), y: num(c.goal?.y), tolerance: num(c.goal?.tolerance) };
    if (!str(c.q) || !str(c.formula) || !params.length || params.includes(null) || !(x.min < x.max)) return null;
    if (!Number.isFinite(goal.x) || !Number.isFinite(goal.y) || goal.x < x.min || goal.x > x.max) return null;
    if (!(goal.tolerance > 0)) goal.tolerance = Math.max(Math.abs(goal.y) * 0.04, 0.01);
    const card = { formula: str(c.formula), params, x, goal, unit: str(c.unit) || '' };
    if (!solutionFor(card)) return null; // fórmula inválida o meta imposible
    // Si ya empieza resuelto, arranca desde el otro extremo.
    const solvedAt = (starts) => solutionFor({ ...card, params: params.map((p, i) => ({ ...p, min: starts[i], max: starts[i] + 1e-9, step: 1 })) });
    if (solvedAt(params.map((p) => p.start))) params.forEach((p) => { p.start = p.start === p.min ? p.max : p.min; });
    if (solvedAt(params.map((p) => p.start))) return null;
    return card;
  },
  trace(c) {
    const lines = (Array.isArray(c.lines) ? c.lines : String(c.lines || '').split('\n')).filter((l) => typeof l === 'string' && l.trim()).map((l) => l.trimEnd());
    const steps = (Array.isArray(c.steps) ? c.steps : []).map((s) => {
      const options = list(s?.options), i = indexIn(options, s?.answer), line = num(s?.line);
      return str(s?.q) && between(options.length, 2, 4) && uniq(options) && i >= 0 && between(line, 1, lines.length) ? { line, q: str(s.q), options, answer: options[i] } : null;
    });
    return str(c.q) && between(lines.length, 2, 10) && between(steps.length, 2, 6) && !steps.includes(null) && { lines, steps };
  },
  dialogue(c) {
    const turns = (Array.isArray(c.turns) ? c.turns : []).map((t) => {
      const options = list(t?.options), answer = indexIn(options, t?.answer);
      return str(t?.say) && between(options.length, 2, 3) && uniq(options) && answer >= 0 ? { say: str(t.say), options, answer, hint: str(t.hint) || '' } : null;
    });
    return str(c.q) && str(c.who) && between(turns.length, 2, 5) && !turns.includes(null) && { who: str(c.who), turns, end: str(c.end) || '' };
  },
  balance(c) {
    const side = (s) => ({ x: num(s?.x ?? 0), n: num(s?.n ?? 0) });
    const left = side(c.left), right = side(c.right);
    if (![left.x, right.x].every((v) => between(v, 0, 5)) || ![left.n, right.n].every((v) => between(v, 0, 20)) || left.x === right.x) return null;
    const x = (right.n - left.n) / (left.x - right.x);
    return between(x, 1, 15) && { q: str(c.q) || '¿Cuánto vale x?', left, right };
  },
};

export function validateCard(c) {
  if (!c || typeof c !== 'object' || !Object.hasOwn(RULES, c.type)) return null;
  try {
    const clean = RULES[c.type](c);
    if (!clean) return null;
    return { type: c.type, ...(str(c.q) ? { q: str(c.q) } : {}), ...clean, ...(c.type === 'concept' ? {} : { explain: str(c.explain) || '' }) };
  } catch { return null; }
}
