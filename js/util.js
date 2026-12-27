// Utilidades pequeñas compartidas por toda la app.

// Crea elementos: h('div', { class: 'x', onclick: fn }, hijo1, 'texto', ...)
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// Igual que h(), pero para elementos SVG.
export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  el.append(...children.flat().filter(Boolean));
  return el;
}

// Arrastrar con el dedo o el mouse. start puede devolver false para no empezar.
export function drag(el, { start, move, end }) {
  el.addEventListener('pointerdown', (e) => {
    if (e.button || start?.(e) === false) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* el puntero ya se soltó */ }
    const mine = (fn) => (ev) => { if (ev.pointerId === e.pointerId) fn(ev, ev.clientX - e.clientX, ev.clientY - e.clientY); };
    const onMove = mine((ev, dx, dy) => move?.(ev, dx, dy));
    const onEnd = mine((ev, dx, dy) => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerup', onEnd);
      el.removeEventListener('pointercancel', onEnd);
      end?.(ev, dx, dy, ev.type === 'pointercancel');
    });
    el.addEventListener('pointermove', onMove);
    el.addEventListener('pointerup', onEnd);
    el.addEventListener('pointercancel', onEnd);
  });
}

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Markdown mínimo: ```bloques```, `código`, **negritas**, *cursivas*, saltos de línea.
export function md(text) {
  const blocks = [];
  let s = esc(text ?? '').replace(/```(?:\w+)?\n?([\s\S]*?)```/g, (_, code) => {
    blocks.push(`<pre><code>${code.replace(/\n$/, '')}</code></pre>`);
    return `\n\n\u0000${blocks.length - 1}\u0000\n\n`;
  });
  const inline = [];
  s = s.replace(/`([^`\n]+)`/g, (_, code) => {
    inline.push(`<code>${code}</code>`);
    return `\u0001${inline.length - 1}\u0001`;
  });
  s = s
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>');
  s = s.split(/\n{2,}/).map((p) => p.trim() ? `<p>${p.trim().replace(/\n/g, '<br>')}</p>` : '').join('');
  s = s.replace(/\u0001(\d+)\u0001/g, (_, i) => inline[i]);
  return s.replace(/<p>\u0000(\d+)\u0000<\/p>|\u0000(\d+)\u0000/g, (_, a, b) => blocks[a ?? b]);
}

// Markdown para textos de una sola línea (botones, fichas): sin el <p> de afuera.
export function mdi(text) {
  const out = md(text);
  return (out.match(/<p>/g) || []).length === 1 && !out.includes('<pre>') ? out.replace(/^<p>|<\/p>$/g, '') : out;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

// Normaliza para comparar respuestas escritas: sin acentos, mayúsculas, comillas ni espacios extra.
export function normalize(s) {
  return String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/["'`´.]+$/g, '').replace(/^["'`´]+/g, '').replace(/\s+/g, ' ').trim();
}

export function todayStr(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function dayDiff(a, b) {
  const t = (s) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((t(b) - t(a)) / 86400000);
}

let toastTimer;
export function toast(msg, ms = 2600) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

export function buzz(pattern) {
  try { navigator.vibrate?.(pattern); } catch { /* sin vibración */ }
}

// Números como en Colombia: punto para los miles y coma para los decimales.
export const fmt = (n, decimals) => Number(n).toLocaleString('es-CO', decimals == null ? {} : { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

// Lee un número escrito por una persona: «1.500», «1,500», «0,5», «0.5», «$20.000» o «10%». NaN si no es un número.
// Un solo separador seguido de tres cifras son miles, salvo que empiece por cero («0,125»).
export function parseNum(text) {
  const s = String(text ?? '').replace(/[\s$%]/g, '').replace(/^[−–]/, '-');
  if (!/^-?(\d[\d.,]*|[.,]\d+)$/.test(s)) return NaN;
  const seps = s.match(/[.,]/g) || [];
  if (!seps.length) return Number(s);
  const last = seps[seps.length - 1];
  const mixed = new Set(seps).size > 1;
  const thousands = mixed ? false : seps.length > 1 || /^-?[1-9]\d{0,2}[.,]\d{3}$/.test(s);
  if (thousands) return Number(s.replace(/[.,]/g, ''));
  const at = s.lastIndexOf(last);
  return Number(`${s.slice(0, at).replace(/[.,]/g, '')}.${s.slice(at + 1)}`);
}

// Número con unidad: "$1.200", "40.000 km", "331 a.C." (unidad «año»).
export function fmtVal(v, unit = '') {
  if (unit === '$') return `${v < 0 ? '−' : ''}$${fmt(Math.abs(v))}`;
  if (unit === '%') return `${fmt(v)}%`;
  if (unit === 'año') return v < 0 ? `${-v} a.C.` : v < 1000 ? `${v || 1} d.C.` : `${v}`;
  return `${fmt(v)}${unit ? ' ' + unit : ''}`;
}

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const snap = (v, step, from = 0) => Number((from + Math.round((v - from) / step) * step).toFixed(6));
