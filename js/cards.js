// Dibuja una tarjeta: arriba la pregunta, en medio el ejercicio, abajo la acción y la respuesta.
// Los ejercicios de tocar y arrastrar viven en exercises.js; aquí están los sencillos.
import { h, md, mdi, shuffle, normalize, pick, buzz, fmtVal } from './util.js';
import { getTopic, pigment } from './library.js';
import { amphora, coin, flame } from './art.js';
import { play } from './sound.js';
import * as X from './exercises.js';

const PRAISE = ['¡Bien!', '¡Exacto!', '¡Eso es!', '¡Así se hace!', '¡Correcto!', '¡Muy bien!'];
const COMFORT = ['Casi', 'No exactamente', 'Ahora ya lo sabes', 'Buen intento'];

// Lo que hay que hacer en cada tipo, en una palabra.
export const VERB = {
  concept: 'Descubre', mcq: 'Elige', tf: '¿Verdadero o falso?', fill: 'Escribe', order: 'Ordena arrastrando',
  slider: 'Estima', match: 'Conecta', swipe: 'Desliza', shade: 'Pinta', spot: 'Detecta', gaps: 'Completa',
  timeline: 'Ubica', sim: 'Experimenta', trace: 'Paso a paso', dialogue: 'Conversa', balance: 'Equilibra',
};

const SIMPLE = {
  concept(card, ctx) {
    if (!card.demo) ctx.body.append(h('div', { class: 'concept-amf' }, amphora('calm')));
    ctx.body.append(h('h2', { class: 'concept-title' }, card.title));
    if (card.demo === 'sun') ctx.body.append(X.sunDemo());
    else if (card.demo) ctx.body.append(X.simPlot(card.demo).el);
    ctx.body.append(h('div', { class: 'concept-body', html: md(card.body) }));
  },

  mcq(card, ctx) {
    const order = shuffle(card.options.map((_, i) => i));
    const buttons = order.map((i) => h('button', {
      class: 'tile option', html: mdi(card.options[i]),
      onclick: () => {
        buttons.forEach((b) => { b.disabled = true; });
        const good = i === card.answer;
        buttons[order.indexOf(card.answer)].classList.add('good');
        if (!good) buttons[order.indexOf(i)].classList.add('bad');
        ctx.finish(good);
      },
    }));
    ctx.body.append(h('div', { class: 'options' }, ...buttons));
  },

  tf(card, ctx) {
    const row = h('div', { class: 'options tf' });
    const make = (val, label) => h('button', {
      class: 'tile option', onclick: (e) => {
        [...row.children].forEach((b) => { b.disabled = true; });
        const good = val === card.answer;
        e.currentTarget.classList.add(good ? 'good' : 'bad');
        if (!good) row.children[card.answer ? 0 : 1].classList.add('good');
        ctx.finish(good);
      },
    }, label);
    row.append(make(true, 'Verdadero'), make(false, 'Falso'));
    ctx.body.append(row);
  },

  fill(card, ctx) {
    const q = ctx.q;
    if (!card.q.includes('___')) q.append(h('p', {}, '___'));
    q.innerHTML = q.innerHTML.replace(/_{3,}/g, '<span class="blank">?</span>');
    const numeric = /^-?[\d.,]+$/.test(String(card.answer));
    const input = h('input', {
      class: 'fill-input', type: 'text', placeholder: 'Tu respuesta', inputmode: numeric ? 'decimal' : 'text',
      autocomplete: 'off', autocapitalize: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': 'Tu respuesta',
    });
    const reveal = (good) => {
      input.disabled = true;
      input.blur();
      input.classList.add(good ? 'good' : 'bad');
      const blank = q.querySelector('.blank');
      if (blank) { blank.textContent = card.answer; blank.classList.add('full'); }
      ctx.finish(good, good ? null : `Respuesta: ${card.answer}`);
    };
    const check = () => {
      const v = input.value.trim();
      if (!v || ctx.done()) return;
      const num = (x) => Number(String(x).replace(/,/g, ''));
      reveal([card.answer, ...(card.accept || [])].some((a) => normalize(a) === normalize(v) || (numeric && num(v) === num(a))));
    };
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
    input.addEventListener('input', () => { btn.disabled = !input.value.trim(); });
    ctx.body.append(input);
    ctx.action('No lo sé', () => reveal(false), { ghost: true });
    const btn = ctx.action('Comprobar', check, { disabled: true });
  },

  slider(card, ctx) {
    const { min, max, step, unit, answer, tolerance } = card;
    let value = min + Math.round((max - min) / step / 2) * step;
    const pct = (v) => `${((v - min) / (max - min)) * 100}%`;
    const out = h('output', { class: 'big-value' }, fmtVal(value, unit));
    const range = h('input', { type: 'range', class: 'slider', min, max, step, value, 'aria-label': 'Tu estimación' });
    const track = h('div', { class: 'est' }, range);
    range.addEventListener('input', () => { value = Number(range.value); out.textContent = fmtVal(value, unit); });
    ctx.body.append(out, track, h('div', { class: 'scale' }, h('span', {}, fmtVal(min, unit)), h('span', {}, fmtVal(max, unit))));
    ctx.action('Comprobar', () => {
      range.disabled = true;
      const good = Math.abs(value - answer) <= tolerance;
      track.append(h('i', { class: 'truth', style: `--x:${pct(answer)}` }));
      ctx.finish(good, good ? `Respuesta: ${fmtVal(answer, unit)}` : `Era ${fmtVal(answer, unit)}; dijiste ${fmtVal(value, unit)}.`);
    });
  },
};

const DRAW = { ...SIMPLE, order: X.order, match: X.match, swipe: X.swipe, shade: X.shade, spot: X.spot, gaps: X.gaps, timeline: X.timeline, sim: X.sim, trace: X.trace, dialogue: X.dialogue, balance: X.balance };

// opts: showTopic, label, onResult(correcto) → { xp, combo }, onSeen, onNext
export function renderCard(card, opts = {}) {
  const topic = getTopic(card.topicId);
  const body = h('div', { class: 'card-body' });
  const foot = h('div', { class: 'card-foot' });
  const q = card.type !== 'concept' && h('div', { class: 'q', html: md(card.q || '') });
  const el = h('article', { class: `card t-${card.type}`, 'data-pig': pigment(topic) },
    h('header', { class: 'card-head' },
      opts.showTopic && h('span', { class: 'medal', 'aria-hidden': 'true' }, topic?.glyph || 'Α'),
      h('div', {}, opts.showTopic && h('span', { class: 'head-topic' }, topic?.name || ''), h('span', { class: 'verb' }, VERB[card.type] || '')),
      opts.label && h('span', { class: 'tag' }, opts.label)),
    body, foot);
  const inner = h('div', { class: 'card-inner' });
  if (q) body.append(q);
  body.append(inner);

  let done = false;
  const ctx = {
    q, body: inner,
    done: () => done,
    action(label, fn, { ghost, disabled } = {}) {
      const b = h('button', { class: `btn ${ghost ? 'btn-ghost' : 'btn-main'}`, disabled, onclick: () => { if (!done) fn(); } }, label);
      foot.append(b);
      return b;
    },
    finish(good, reveal) {
      if (done) return;
      done = true;
      const { xp = 0, combo = 0 } = opts.onResult?.(good) || {};
      const streak = good && combo >= 3;
      play(good ? (streak ? 'combo' : 'right') : 'wrong');
      buzz(good ? 12 : [30, 50, 30]);
      el.classList.add('finished', good ? 'is-right' : 'is-wrong');
      foot.replaceChildren(h('div', { class: 'verdict', role: 'status' },
        h('div', { class: 'verdict-head' },
          amphora(good ? 'cheer' : 'oops'),
          h('div', {}, h('strong', {}, good ? pick(PRAISE) : pick(COMFORT)),
            streak && h('span', { class: 'combo' }, flame(), `${combo} seguidas`)),
          xp ? h('span', { class: 'gain' }, coin(), `+${xp}`) : null),
        (reveal || card.explain) && h('div', { class: 'verdict-text' }, reveal && h('p', { class: 'reveal' }, reveal), card.explain && h('div', { html: md(card.explain) }))),
      h('button', { class: `btn ${good ? 'btn-good' : 'btn-bad'} btn-next`, onclick: () => opts.onNext?.() }, 'Continuar'));
    },
  };

  if (DRAW[card.type]) DRAW[card.type](card, ctx);
  else inner.append(h('p', {}, 'No conozco este ejercicio. Actualiza la app.'));
  if (card.type === 'concept' || !DRAW[card.type]) {
    foot.append(h('button', { class: 'btn btn-main btn-next', onclick: () => { opts.onSeen?.(); opts.onNext?.(); } }, 'Entendido'));
  }
  if (!foot.children.length) foot.classList.add('empty');
  return el;
}
