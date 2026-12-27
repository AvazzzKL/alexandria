// Alexandria: pantallas y navegación.
import { h, md, pick, toast, fmt, todayStr } from './util.js';
import { load, save, S, recordAnswer, markSeen, finishLesson, todayCount, currentStreak, replaceState, resetState } from './store.js';
import { QUOTES } from './content/topics.js';
import {
  allTopics, getTopic, getLesson, lessonId, parseLessonId, lessonTitles, availableLessons, pigment,
  isLessonDone, topicProgress, nextLessonIndex, dueCardIds, cardById,
} from './library.js';
import { renderCard } from './cards.js';
import { amphora, icon, flame, coin, leaves, mosaicRain } from './art.js';
import { play } from './sound.js';
import { hasKey, connect, listModels, generateLesson, createTopic, createTopicFromPlan, ensureFreshContent, isGenerating, oldLessons, renewLessons } from './gemini.js';
import { mastery } from './fsrs.js';

const view = document.getElementById('view');
let token = 0;           // cambia en cada navegación; sirve para cancelar trabajos viejos
let cleanups = [];
let combo = 0;           // aciertos seguidos

const go = (hash) => { location.hash = hash; };
const goLesson = (topicId, i) => go(`#/leccion/${encodeURIComponent(lessonId(topicId, i))}`);
const onLeave = (fn) => cleanups.push(fn);

// ───────────────────────── Piezas comunes ─────────────────────────

const meander = () => h('div', { class: 'meander', 'aria-hidden': 'true' });
const bar = (frac) => h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(frac * 100)}%` }));
const backBtn = (hash, label) => h('button', { class: 'back', onclick: () => go(hash) }, icon('back'), label);

// Califica una tarjeta: guarda el repaso, suma dracmas y lleva la cuenta de aciertos seguidos.
function grade(card, correct) {
  combo = correct ? combo + 1 : 0;
  return { xp: recordAnswer(card.id, correct), combo };
}

function loadingNode(text) {
  const [quote, author] = pick(QUOTES);
  return h('div', { class: 'loading', role: 'status' },
    amphora('think', 1),
    h('p', {}, h('b', {}, text || 'Preparando ejercicios nuevos…')),
    h('p', { class: 'muted small' }, 'Gemini está trabajando. Suele tardar menos de un minuto.'),
    h('figure', {}, h('blockquote', {}, `«${quote}»`), h('figcaption', {}, author)));
}

function noKeyNode() {
  return h('div', { class: 'panel center' },
    amphora('think', 0.4),
    h('h2', {}, 'Esta lección aún no está escrita'),
    h('p', { class: 'muted' }, 'Alexandria usa Gemini para escribir lecciones nuevas. Conéctalo una vez y tendrás contenido sin fin.'),
    h('button', { class: 'btn', onclick: () => go('#/perfil') }, 'Conectar Gemini'));
}

function errorNode(msg, retry) {
  return h('div', { class: 'panel center' },
    amphora('oops', 0.4),
    h('h2', {}, 'No se pudo escribir la lección'),
    h('p', { class: 'muted' }, msg),
    retry && h('button', { class: 'btn', onclick: retry }, 'Intentar de nuevo'));
}

// Qué seguir estudiando: primero lo empezado, luego los temas propios, luego lo menos avanzado.
function suggestLessons(max = 3) {
  const day = Number(todayStr().replace(/-/g, ''));
  const topics = allTopics();
  return topics.map((t, n) => {
    const index = nextLessonIndex(t);
    const lesson = getLesson(lessonId(t.id, index));
    const seen = lesson ? lesson.cards.filter((c) => S().seen[c.id]).length : 0;
    return { topic: t, index, title: lessonTitles(t)[index], lesson, seen, done: topicProgress(t).done, turn: (n + day) % topics.length };
  }).filter((o) => o.title && (o.lesson || hasKey()))
    .sort((a, b) => (b.seen > 0) - (a.seen > 0) || Boolean(b.topic.custom) - Boolean(a.topic.custom) || Boolean(b.lesson) - Boolean(a.lesson) || a.done - b.done || a.turn - b.turn)
    .slice(0, max);
}

// ───────────────────────── Inicio ─────────────────────────

function greeting(today, goal, due) {
  const left = goal - today;
  if (left <= 0) return ['¡Ánfora llena!', 'Meta cumplida. Todo lo que hagas ahora es extra.'];
  if (!today && due) return ['¡Hola!', due === 1 ? 'Hay 1 tarjeta que estás por olvidar.' : `Hay ${due} tarjetas que estás por olvidar.`];
  if (!today) return ['¡Hola!', `Responde ${goal} ejercicios y llena el ánfora de hoy.`];
  return [`${today} de ${goal}`, left === 1 ? 'Te falta 1 ejercicio para llenarla.' : `Te faltan ${left} ejercicios para llenarla.`];
}

function weekStrip() {
  const s = S();
  const now = new Date();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  let met = 0;
  const days = ['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((d, i) => {
    const day = todayStr(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i));
    const n = s.days[day] || 0, full = n >= s.goal;
    if (full) met++;
    return h('div', { class: `${full ? 'full' : ''} ${day === todayStr() ? 'today' : ''}`, title: `${n} ejercicios` },
      h('i', { style: `--f:${Math.min(100, (n / s.goal) * 100)}%` }, full && icon('check')), d);
  });
  return h('section', { class: 'panel week' },
    h('h2', {}, 'Tu semana', h('span', {}, met === 1 ? '1 ánfora llena' : `${met} ánforas llenas`)),
    h('div', { class: 'week-days' }, ...days));
}

function viewHome() {
  const s = S();
  const due = dueCardIds().length;
  const today = todayCount();
  const streak = currentStreak();
  const [title, text] = greeting(today, s.goal, due);
  const next = suggestLessons();

  view.replaceChildren(
    h('header', { class: 'hero' },
      h('div', { class: 'hero-top' },
        h('h1', { class: 'brand' }, 'Alexandria'),
        h('div', { class: 'pills' },
          h('span', { role: 'img', 'aria-label': `Racha: ${streak} ${streak === 1 ? 'día' : 'días'}` }, flame(), streak),
          h('span', { role: 'img', 'aria-label': `${fmt(s.xp)} dracmas` }, coin(), fmt(s.xp)))),
      h('div', { class: 'hero-main' },
        amphora(today >= s.goal ? 'cheer' : 'calm', today / s.goal),
        h('div', { class: 'speech' }, h('b', {}, title), text)),
      h('div', { class: 'steps-stone', 'aria-hidden': 'true' })),
    h('div', { class: 'home-body' },
      h('button', { class: 'btn btn-gold btn-big', onclick: () => go('#/agora') },
        h('span', {}, 'Entrar al Ágora', h('small', {}, due ? `${due} por repasar y tarjetas nuevas` : 'Ejercicios cortos de todos los temas')), icon('play')),
      weekStrip(),
      next.length > 0 && h('h2', { class: 'home-h2' }, 'Sigue aprendiendo'),
      !next.length && h('section', { class: 'panel', style: 'margin:0' },
        h('h2', {}, 'Terminaste las lecciones incluidas'),
        h('p', { class: 'muted' }, 'Conecta Gemini, que es gratis, y se escriben lecciones nuevas de cualquier tema.'),
        h('button', { class: 'btn', onclick: () => go('#/perfil') }, 'Conectar Gemini')),
      ...next.map((n) => h('button', { class: 'tile next-lesson', 'data-pig': pigment(n.topic), onclick: () => goLesson(n.topic.id, n.index) },
        h('span', { class: 'medal', 'aria-hidden': 'true' }, n.topic.glyph),
        h('span', {}, h('b', {}, n.title), h('small', {}, n.seen ? `${n.topic.name}, vas ${n.seen} de ${n.lesson.cards.length}` : `${n.topic.name}, lección ${n.index + 1}`)),
        icon('play')))));
}

// ───────────────────────── Ágora (feed) ─────────────────────────

function viewAgora() {
  const my = token;
  const feed = h('div', { class: 'feed' });
  view.replaceChildren(feed);
  view.classList.add('is-feed');
  onLeave(() => view.classList.remove('is-feed'));

  const sess = { queued: new Set(), lastTopic: null, answered: 0, loading: false, ended: false };

  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      if (!e.isIntersecting) continue;
      const idx = [...feed.children].indexOf(e.target);
      if (idx >= feed.children.length - 3) fill();
    }
  }, { root: feed, threshold: 0.6 });
  onLeave(() => io.disconnect());

  const slide = (node) => { const sl = h('section', { class: 'slide' }, node); io.observe(sl); return sl; };

  function goNext(from) {
    const n = from.nextElementSibling;
    if (n) n.scrollIntoView({ behavior: 'smooth', block: 'start' });
    else fill().then(() => from.nextElementSibling?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  function insertAfter(ref, steps, node) {
    let target = ref;
    for (let i = 0; i < steps && target.nextElementSibling; i++) target = target.nextElementSibling;
    feed.insertBefore(node, target.nextElementSibling);
  }

  function cardSlide(card, kind) {
    let sl;
    const el = renderCard(card, {
      showTopic: true,
      label: kind,
      onResult: (correct) => {
        const result = grade(card, correct);
        sess.answered++;
        if (!correct && kind !== 'Otra vez') insertAfter(sl, 3, cardSlide(card, 'Otra vez'));
        if (sess.answered % 25 === 0) insertAfter(sl, 0, pauseSlide());
        return result;
      },
      onSeen: () => markSeen(card.id),
      onNext: () => goNext(sl),
    });
    sl = slide(el);
    return sl;
  }

  function pauseSlide() {
    let sl;
    sl = slide(h('div', { class: 'panel center pause' },
      amphora('cheer', todayCount() / S().goal),
      h('h2', {}, `Llevas ${sess.answered} ejercicios`),
      h('p', { class: 'muted' }, 'Buen momento para una pausa: tu cerebro consolida lo aprendido mientras descansas.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost', onclick: () => go('#/inicio') }, 'Terminar por hoy'),
        h('button', { class: 'btn', onclick: () => goNext(sl) }, 'Seguir'))));
    return sl;
  }

  function chunkFor(topic) {
    for (const l of availableLessons(topic)) {
      const fresh = (c) => !S().seen[c.id] && !sess.queued.has(c.id);
      const start = l.cards.findIndex(fresh);
      if (start === -1) continue;
      const out = [l.cards[start]];
      for (let k = start + 1; k < l.cards.length && out.length < 4; k++) {
        if (l.cards[k].type === 'concept') break;
        if (fresh(l.cards[k])) out.push(l.cards[k]);
      }
      return out;
    }
    return [];
  }

  // Intercalado: cada bloque nuevo viene de un tema distinto al anterior.
  function nextChunk() {
    const options = allTopics().map((t) => ({ t, ch: chunkFor(t) })).filter((o) => o.ch.length);
    if (!options.length) return [];
    const others = options.filter((o) => o.t.id !== sess.lastTopic);
    const chosen = pick(others.length ? others : options);
    sess.lastTopic = chosen.t.id;
    return chosen.ch;
  }

  function nextItems(n) {
    const out = [];
    const due = dueCardIds().filter((id) => !sess.queued.has(id));
    let di = 0;
    while (out.length < n) {
      let added = false;
      for (let k = 0; k < 2 && di < due.length; k++) {
        const c = cardById(due[di++]);
        sess.queued.add(c.id);
        out.push([c, 'Repaso']);
        added = true;
      }
      for (const c of nextChunk()) { sess.queued.add(c.id); out.push([c, 'Nuevo']); added = true; }
      if (!added) break;
    }
    return out;
  }

  function freeReview(n) {
    const seen = Object.keys(S().cards).filter((id) => !sess.queued.has(id) && cardById(id));
    const out = [];
    while (out.length < n && seen.length) {
      const id = seen.splice(Math.floor(Math.random() * seen.length), 1)[0];
      sess.queued.add(id);
      out.push([cardById(id), 'Repaso libre']);
    }
    return out;
  }

  function endSlide() {
    return slide(h('div', { class: 'panel center' },
      amphora('cheer', 1),
      h('h2', {}, 'Recorriste todo el Ágora'),
      hasKey()
        ? h('p', { class: 'muted' }, 'Por ahora no hay más tarjetas. Vuelve en un rato o abre una lección en la Biblioteca.')
        : h('p', { class: 'muted' }, 'Ya viste todo el contenido escrito a mano. Conecta Gemini y el Ágora no se acaba nunca.'),
      h('button', { class: 'btn', onclick: () => go(hasKey() ? '#/biblioteca' : '#/perfil') },
        hasKey() ? 'Ir a la Biblioteca' : 'Conectar Gemini')));
  }

  async function fill() {
    if (sess.loading || sess.ended || my !== token) return;
    sess.loading = true;
    try {
      let items = nextItems(6);
      if (!items.length) {
        const job = ensureFreshContent();
        if (job) {
          const ld = slide(loadingNode());
          feed.append(ld);
          try { await job; } catch (e) { toast(e.message, 4000); }
          ld.remove();
          if (my !== token) return;
          items = nextItems(6);
        }
      }
      if (!items.length) items = freeReview(5);
      if (!items.length) { feed.append(endSlide()); sess.ended = true; return; }
      for (const [card, kind] of items) feed.append(cardSlide(card, kind));
      ensureFreshContent()?.catch(() => {}); // prepara más contenido en segundo plano
    } finally {
      sess.loading = false;
    }
  }

  fill();
}

// ───────────────────────── Biblioteca ─────────────────────────

function viewLibrary() {
  const input = h('input', {
    class: 'text-input', type: 'text', placeholder: 'Ej. SQL, estoicismo…',
    enterkeyhint: 'go', autocomplete: 'off', 'aria-label': 'Tema para el Oráculo',
  });
  const btn = h('button', { class: 'btn' }, 'Crear tema');
  const ask = async () => {
    const q = input.value.trim();
    if (!q) { input.focus(); return; }
    if (!hasKey()) { toast('Primero conecta Gemini en Perfil.'); go('#/perfil'); return; }
    btn.disabled = input.disabled = true;
    btn.textContent = 'Creando…';
    try {
      const topic = await createTopic(q);
      go(`#/tema/${topic.id}`);
    } catch (e) {
      toast(e.message, 4000);
      btn.disabled = input.disabled = false;
      btn.textContent = 'Crear tema';
    }
  };
  btn.addEventListener('click', ask);
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ask(); });

  view.replaceChildren(h('div', { class: 'page' },
    h('h1', {}, 'Biblioteca'),
    h('p', { class: 'muted' }, 'Lecciones de 10 a 15 minutos, paso a paso.'),
    h('div', { class: 'topic-grid' }, ...allTopics().map((t) => {
      const p = topicProgress(t);
      return h('button', { class: 'topic-tile', 'data-pig': pigment(t), onclick: () => go(`#/tema/${t.id}`) },
        h('span', { class: 'glyph', 'aria-hidden': 'true' }, t.glyph),
        h('span', { class: 'name' }, t.name),
        h('span', { class: 'count' }, `${p.done} de ${p.total}`, bar(p.done / p.total)));
    })),
    h('section', { class: 'oracle' },
      h('h2', {}, 'Consulta al Oráculo'),
      h('p', { class: 'muted' }, '¿Quieres aprender algo que no está aquí? Escríbelo y se crea un tema completo.'),
      h('div', { class: 'row' }, input, btn)),
    h('section', { class: 'oracle' },
      h('h2', {}, 'Importa un plan'),
      h('p', { class: 'muted' }, '¿Tienes un plan de estudio, una guía o apuntes? Pégalo y se convierte en un curso.'),
      h('button', { class: 'btn btn-ghost', onclick: () => go('#/importar') }, 'Importar plan de estudio'))));
}

// ───────────────────────── Importar plan ─────────────────────────

const SHARED_KEY = 'alexandria-shared';

function viewImport() {
  let shared = '';
  try { shared = sessionStorage.getItem(SHARED_KEY) || ''; sessionStorage.removeItem(SHARED_KEY); } catch { /* sin almacenamiento */ }
  const area = h('textarea', {
    class: 'text-input plan-input', rows: 12, placeholder: 'Pega aquí tu plan: temas, semanas, objetivos, apuntes…', 'aria-label': 'Texto del plan',
  });
  area.value = shared;
  const count = h('span', { class: 'small muted' });
  const updateCount = () => { count.textContent = `${fmt(area.value.trim().length)} caracteres`; };
  area.addEventListener('input', updateCount);
  updateCount();

  const file = h('input', { type: 'file', accept: '.md,.txt,.markdown,text/plain,text/markdown', hidden: true });
  file.addEventListener('change', async () => {
    const f = file.files?.[0];
    if (!f) return;
    if (f.size > 400000) { toast('Ese archivo es muy grande. Usa uno de texto o Markdown.'); return; }
    area.value = await f.text();
    updateCount();
  });

  const btn = h('button', { class: 'btn wide' }, 'Crear curso');
  btn.addEventListener('click', async () => {
    const text = area.value.trim();
    if (text.length < 80) { toast('Pega el plan completo (al menos un párrafo).'); area.focus(); return; }
    if (!hasKey()) { toast('Primero conecta Gemini en Perfil.'); go('#/perfil'); return; }
    btn.disabled = area.disabled = true;
    btn.textContent = 'Leyendo tu plan… (unos 30 s)';
    try {
      const topic = await createTopicFromPlan(text);
      toast('Curso creado. La primera lección ya está lista.');
      go(`#/tema/${topic.id}`);
    } catch (e) {
      toast(e.message, 4000);
      btn.disabled = area.disabled = false;
      btn.textContent = 'Crear curso';
    }
  });

  view.replaceChildren(h('div', { class: 'page' },
    backBtn('#/biblioteca', 'Biblioteca'),
    h('h1', {}, 'Importar plan'),
    h('p', { class: 'muted' }, 'Gemini lo lee, arma un temario de 8 a 16 lecciones en el mismo orden y escribe cada lección cuando la abres.'),
    area,
    h('div', { class: 'row import-tools' }, h('button', { class: 'btn btn-ghost', onclick: () => file.click() }, 'Elegir archivo .md o .txt'), count),
    file,
    btn,
    h('p', { class: 'small muted' }, 'El plan se guarda solo en este dispositivo. También puedes compartir texto a Alexandria desde otra app de Android.')));
}

function viewTopic(id) {
  const topic = getTopic(id);
  if (!topic) return go('#/biblioteca');
  const titles = lessonTitles(topic);
  const p = topicProgress(topic);

  const current = nextLessonIndex(topic);
  const old = hasKey() ? oldLessons(topic).length : 0;

  const rows = titles.map((title, i) => {
    const id = lessonId(topic.id, i);
    const l = getLesson(id);
    const done = Boolean(l && isLessonDone(l));
    const now = i === current;
    const seen = l && !done ? l.cards.filter((c) => S().seen[c.id]).length : 0;
    const note = done ? leaves(S().done[id] || 1)
      : isGenerating(id) ? 'Escribiéndose…'
        : seen ? `Vas ${seen} de ${l.cards.length}`
          : l ? `${l.cards.length} tarjetas`
            : hasKey() ? 'Gemini la escribe al abrirla' : 'Necesita Gemini';
    const open = () => goLesson(topic.id, i);
    const prev = i && getLesson(lessonId(topic.id, i - 1));
    return h('li', { class: `${done ? 'done' : ''} ${now ? 'now' : ''} ${prev && isLessonDone(prev) ? 'reached' : ''}` },
      h('button', { class: 'node', 'aria-label': `Lección ${i + 1}: ${title}${done ? ', completada' : ''}`, onclick: open }, done ? icon('check') : i + 1),
      h('button', { class: 'path-text', tabindex: -1, onclick: open }, h('b', {}, title), h('small', {}, note)));
  });

  const el = h('div', { 'data-pig': pigment(topic) },
    h('header', { class: 'topic-hero' },
      h('span', { class: 'glyph', 'aria-hidden': 'true' }, topic.glyph),
      backBtn('#/biblioteca', 'Biblioteca'),
      h('h1', {}, topic.name),
      h('p', {}, h('b', {}, topic.patron), `. ${topic.patronNote}`),
      bar(p.done / p.total),
      h('p', { class: 'small' }, `${p.done} de ${p.total} lecciones`),
      meander()),
    h('ol', { class: 'path' }, ...rows),
    h('div', { class: 'topic-foot' },
      old > 0 && h('button', {
        class: 'btn btn-ghost wide', onclick: () => {
          if (!confirm(`${old === 1 ? 'Se volverá a escribir 1 lección cuando la abras' : `Se volverán a escribir ${old} lecciones cuando las abras`}, con los ejercicios nuevos y en español y pesos de Colombia. Las que ya terminaste no cambian; si llevas una a medias, empieza de cero. ¿Continuar?`)) return;
          renewLessons(topic);
          toast(old === 1 ? 'Listo. Se escribe de nuevo al abrirla.' : 'Listo. Se escriben de nuevo al abrirlas.');
          viewTopic(id);
        },
      }, `Actualizar ${old === 1 ? '1 lección' : `${old} lecciones`}`),
      topic.source && h('details', { class: 'plan-source' }, h('summary', {}, 'Ver el plan original'), h('div', { class: 'plan-text' }, topic.source)),
      hasKey() && p.done >= titles.length - 1 && h('button', { class: 'btn btn-ghost wide', onclick: () => goLesson(topic.id, titles.length) }, 'Escribir una lección más'),
      topic.custom && h('button', {
        class: 'btn btn-danger wide', onclick: () => {
          if (!confirm(`¿Eliminar el tema «${topic.name}» y su progreso?`)) return;
          S().custom = S().custom.filter((t) => t.id !== topic.id);
          for (const box of [S().generated, S().cards, S().seen, S().done]) for (const k of Object.keys(box)) if (k.startsWith(`${topic.id}:`)) delete box[k];
          save();
          go('#/biblioteca');
        },
      }, 'Eliminar este tema')));
  view.replaceChildren(el);
  statusBar(getComputedStyle(el).getPropertyValue('--c').trim());
}

// ───────────────────────── Lección ─────────────────────────

async function viewLesson(id) {
  const my = token;
  const { topicId, index } = parseLessonId(id);
  const topic = getTopic(topicId);
  if (!topic) return go('#/biblioteca');
  document.body.classList.add('immersive');
  onLeave(() => document.body.classList.remove('immersive'));

  combo = 0;
  const fillBar = h('div', { class: 'progress-fill', style: 'width:0%' });
  const run = h('span', { class: 'run' });
  const stage = h('div', { class: 'lesson-stage' });
  const top = h('div', { class: 'lesson-top' },
    h('button', { class: 'icon-btn', 'aria-label': 'Salir de la lección', onclick: () => go(`#/tema/${topicId}`) }, icon('x')),
    h('div', { class: 'progress' }, fillBar), run);
  view.replaceChildren(h('div', { class: 'lesson', 'data-pig': pigment(topic) }, top, stage));

  let lesson = getLesson(id);
  if (!lesson) {
    if (!hasKey()) { stage.append(noKeyNode()); return; }
    stage.append(loadingNode(`Escribiendo «${lessonTitles(topic)[index] || 'nueva lección'}»…`));
    try {
      lesson = await generateLesson(topicId, index);
    } catch (e) {
      if (my === token) stage.replaceChildren(errorNode(e.message, () => viewLesson(id)));
      return;
    }
    if (my !== token) return;
  }

  const queue = [...lesson.cards];
  const firstTry = new Map();
  let pos = 0, earned = 0;

  const show = () => {
    fillBar.style.width = `${Math.round((pos / queue.length) * 100)}%`;
    if (pos >= queue.length) return summary();
    const card = queue[pos];
    const retry = pos >= lesson.cards.length;
    const el = renderCard(card, {
      label: retry ? 'Otra vez' : null,
      onResult: (correct) => {
        if (!firstTry.has(card.id)) firstTry.set(card.id, correct);
        const result = grade(card, correct);
        earned += result.xp;
        if (!correct && !retry) queue.push(card);
        fillBar.style.width = `${Math.round(((pos + 1) / queue.length) * 100)}%`;
        run.replaceChildren(flame(), String(combo));
        run.classList.toggle('on', combo >= 2);
        return result;
      },
      onSeen: () => markSeen(card.id),
      onNext: () => { pos++; show(); },
    });
    el.classList.add('enter');
    stage.replaceChildren(el);
  };

  const summary = () => {
    const asked = [...firstTry.values()];
    const right = asked.filter(Boolean).length;
    const acc = asked.length ? right / asked.length : 1;
    const got = acc >= 0.9 ? 3 : acc >= 0.6 ? 2 : 1;
    finishLesson(id, got);
    play('done');
    const titles = lessonTitles(topic);
    const hasNext = index + 1 < titles.length || hasKey();
    const goalMet = todayCount() >= S().goal;
    top.remove();
    stage.replaceChildren(h('div', { class: 'summary' },
      mosaicRain(),
      h('div', { style: 'margin:auto 0' },
        h('div', {}, amphora('cheer', todayCount() / S().goal)),
        h('h1', {}, got === 3 ? '¡Lección dominada!' : '¡Lección completa!'),
        h('p', { class: 'muted' }, goalMet ? 'Llenaste el ánfora de hoy.' : `Llevas ${todayCount()} de ${S().goal} ejercicios de tu meta de hoy.`),
        leaves(got),
        h('div', { class: 'sum-stats', style: 'justify-content:center' },
          h('div', {}, h('b', {}, `${right}/${asked.length}`), 'a la primera'),
          h('div', {}, h('b', {}, coin(), `+${earned}`), 'dracmas'))),
      h('div', { class: 'col' },
        hasNext && h('button', { class: 'btn btn-main', onclick: () => goLesson(topicId, index + 1) }, `Sigue: ${titles[index + 1] || 'nueva lección'}`),
        h('button', { class: 'btn btn-ghost', onclick: () => go(`#/tema/${topicId}`) }, 'Volver al camino'))));
  };

  show();
}

// ───────────────────────── Perfil ─────────────────────────

function viewProfile() {
  const s = S();
  const states = Object.entries(s.cards).filter(([id]) => cardById(id));
  const mastered = states.filter(([, cs]) => mastery(cs) === 3).length;
  const acc = s.stats.answered ? Math.round((s.stats.correct / s.stats.answered) * 100) : 0;

  const segmented = (options, current, onPick) => {
    const wrap = h('div', { class: 'segmented', role: 'radiogroup' });
    for (const [val, label] of options) {
      wrap.append(h('button', {
        class: `tile ${val === current ? 'on' : ''}`, role: 'radio', 'aria-checked': String(val === current),
        onclick: () => { onPick(val); viewProfile(); },
      }, ...[label].flat()));
    }
    return wrap;
  };

  // Gemini
  const keyInput = h('input', {
    class: 'text-input', type: 'password', placeholder: 'Pega aquí tu API key', autocomplete: 'off',
    autocapitalize: 'off', spellcheck: 'false', 'aria-label': 'API key de Gemini',
  });
  const connectBtn = h('button', { class: 'btn' }, 'Conectar');
  connectBtn.addEventListener('click', async () => {
    const key = keyInput.value.trim();
    if (!key) { keyInput.focus(); return; }
    connectBtn.disabled = true;
    connectBtn.textContent = 'Probando…';
    try {
      const { model } = await connect(key);
      toast(`Conectado · ${model}`);
      viewProfile();
    } catch (e) {
      toast(e.message, 4500);
      connectBtn.disabled = false;
      connectBtn.textContent = 'Conectar';
    }
  });

  const modelSelect = h('select', { class: 'select', 'aria-label': 'Modelo de Gemini' }, h('option', { value: s.settings.model }, s.settings.model || '—'));
  let modelsLoaded = false;
  modelSelect.addEventListener('focus', async () => {
    if (modelsLoaded) return;
    modelsLoaded = true;
    try {
      const names = (await listModels()).filter((n) => n.startsWith('gemini'));
      modelSelect.replaceChildren(...names.map((n) => h('option', { value: n, selected: n === s.settings.model }, n)));
    } catch (e) { toast(e.message); }
  });
  modelSelect.addEventListener('change', () => { s.settings.model = modelSelect.value; save(); toast(`Modelo: ${modelSelect.value}`); });

  const gemini = hasKey()
    ? h('div', {},
      h('p', { class: 'status-ok' }, '● Conectado'),
      h('label', { class: 'field' }, h('span', {}, 'Modelo'), modelSelect),
      h('p', { class: 'small muted' }, 'Se eligió automáticamente el modelo "flash" más reciente: rápido y con nivel gratuito.'),
      h('button', { class: 'btn btn-ghost', onclick: () => {
        if (!confirm('¿Quitar la API key de este dispositivo?')) return;
        s.settings.apiKey = ''; s.settings.model = ''; save(); viewProfile();
      } }, 'Quitar API key'))
    : h('div', {},
      h('ol', { class: 'steps' },
        h('li', {}, 'Entra a ', h('a', { href: 'https://aistudio.google.com/apikey', target: '_blank', rel: 'noopener' }, 'aistudio.google.com/apikey'), ' con tu cuenta de Google.'),
        h('li', {}, 'Toca «Create API key» (Crear clave de API). Si te lo pide, crea un proyecto nuevo.'),
        h('li', {}, 'Copia la clave (empieza con «AIza…») y pégala aquí abajo.')),
      h('div', { class: 'row' }, keyInput, connectBtn),
      h('p', { class: 'small muted' }, 'Tu clave se guarda solo en este dispositivo y las peticiones van directo a Google. No la compartas con nadie.'));

  // Respaldo
  const fileInput = h('input', { type: 'file', accept: 'application/json', hidden: true });
  fileInput.addEventListener('change', async () => {
    const f = fileInput.files?.[0];
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || typeof data !== 'object' || !data.cards) throw new Error();
      if (!confirm('Esto reemplazará tu progreso actual con el del respaldo. ¿Continuar?')) return;
      data.settings = { ...data.settings, apiKey: s.settings.apiKey, model: s.settings.model };
      replaceState(data);
      toast('Respaldo restaurado');
      viewProfile();
    } catch { toast('Ese archivo no es un respaldo válido.'); }
  });
  const exportData = () => {
    const data = JSON.parse(JSON.stringify(S()));
    data.settings.apiKey = '';
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = h('a', { href: url, download: `alexandria-respaldo-${todayStr()}.json` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  view.replaceChildren(h('div', { class: 'page' },
    h('h1', {}, 'Perfil'),
    h('section', { class: 'stat-grid' },
      ...[[[flame(), currentStreak()], currentStreak() === 1 ? 'día de racha' : 'días de racha'], [[coin(), fmt(s.xp)], 'dracmas'],
        [[fmt(s.stats.answered)], 'respuestas'], [[`${acc}%`], 'precisión'],
        [[states.length], 'tarjetas en tu memoria'], [[mastered], 'dominadas']]
        .map(([v, l]) => h('div', { class: 'stat' }, h('strong', {}, ...v), h('span', {}, l)))),

    h('section', { class: 'panel' },
      h('h2', {}, 'Meta diaria'),
      h('p', { class: 'small muted' }, 'Ejercicios para llenar el ánfora cada día.'),
      segmented([[10, ['10', h('small', {}, 'Ligera')]], [20, ['20', h('small', {}, 'Normal')]], [40, ['40', h('small', {}, 'Intensa')]]], s.goal, (v) => { s.goal = v; save(); })),

    h('section', { class: 'panel' },
      h('h2', {}, 'Apariencia'),
      segmented([['auto', 'Automática'], ['light', 'Día'], ['dark', 'Noche']], s.settings.theme, (v) => { s.settings.theme = v; save(); applyTheme(); }),
      h('h2', { style: 'margin-top:20px' }, 'Sonidos de lira'),
      segmented([[true, 'Con sonido'], [false, 'En silencio']], s.settings.sound !== false, (v) => { s.settings.sound = v; save(); if (v) play('right'); })),

    h('section', { class: 'panel' }, h('h2', {}, 'Gemini'), gemini),

    h('section', { class: 'panel' },
      h('h2', {}, 'Cómo aprende Alexandria'),
      h('div', { html: md(
        '**Repetición espaciada (FSRS).** Cada tarjeta que respondes vuelve justo antes de que la olvides. Si aciertas, el intervalo crece; si fallas, vuelve pronto.\n\n' +
        '**Práctica de recuperación.** Casi todo son ejercicios: esforzarte por recordar fija la memoria mucho más que releer.\n\n' +
        '**Aprender manipulando.** Mover una curva, armar una línea del tiempo o equilibrar una balanza te hace probar la idea, no solo leerla.\n\n' +
        '**Intercalado.** El Ágora mezcla temas; cuesta un poco más, pero se aprende mejor que estudiando un solo tema en bloque.\n\n' +
        '**Feedback inmediato.** Cada respuesta explica el porqué, y lo que fallas se repite unos minutos después.') })),

    h('section', { class: 'panel' },
      h('h2', {}, 'Respaldo'),
      h('p', { class: 'small muted' }, 'Tu progreso vive en este dispositivo. Descarga un respaldo de vez en cuando, sobre todo antes de cambiar de teléfono.'),
      h('div', { class: 'row' },
        h('button', { class: 'btn btn-ghost', onclick: exportData }, 'Descargar respaldo'),
        h('button', { class: 'btn btn-ghost', onclick: () => fileInput.click() }, 'Restaurar')),
      fileInput),

    h('button', { class: 'btn btn-danger wide', onclick: () => {
      if (!confirm('¿Borrar todo tu progreso? Esto no se puede deshacer.')) return;
      resetState(); toast('Progreso reiniciado'); viewProfile();
    } }, 'Reiniciar progreso')));
}

// ───────────────────────── Navegación ─────────────────────────

// Pinta la barra de estado del teléfono del mismo color que la parte de arriba de la pantalla.
function statusBar(color) {
  document.querySelector('meta[name="theme-color"]').content = color || getComputedStyle(document.body).backgroundColor;
}

function applyTheme() {
  const t = S().settings.theme;
  if (t === 'auto') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.dataset.theme = t;
}

const ROUTES = { importar: viewImport, inicio: viewHome, agora: viewAgora, biblioteca: viewLibrary, tema: viewTopic, leccion: viewLesson, perfil: viewProfile };
const TAB_FOR = { inicio: 'inicio', agora: 'agora', biblioteca: 'biblioteca', tema: 'biblioteca', leccion: 'biblioteca', importar: 'biblioteca', perfil: 'perfil' };

function route() {
  token++;
  cleanups.splice(0).forEach((fn) => fn());
  const [name = 'inicio', ...args] = location.hash.replace(/^#\/?/, '').split('/');
  const key = ROUTES[name] ? name : 'inicio';
  view.scrollTop = 0;
  window.scrollTo(0, 0);
  document.querySelectorAll('#tabbar a').forEach((a) => a.setAttribute('aria-current', a.dataset.tab === TAB_FOR[key] ? 'page' : 'false'));
  statusBar(key === 'inicio' ? getComputedStyle(document.documentElement).getPropertyValue('--hero').trim() : '');
  ROUTES[key](...args.map(decodeURIComponent));
}

function buildTabbar() {
  const tabs = [['inicio', 'Inicio'], ['agora', 'Ágora'], ['biblioteca', 'Biblioteca'], ['perfil', 'Perfil']];
  document.getElementById('tabbar').replaceChildren(...tabs.map(([id, label]) =>
    h('a', { href: `#/${id}`, 'data-tab': id }, icon(id), h('span', {}, label))));
}

// Texto compartido desde otra app (Android → Compartir → Alexandria).
function takeSharedText() {
  const q = new URLSearchParams(location.search);
  const text = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n\n').trim();
  if (!text) return;
  try { sessionStorage.setItem(SHARED_KEY, text); } catch { /* sin almacenamiento */ }
  history.replaceState(null, '', `${location.pathname}#/importar`);
}

load();
applyTheme();
takeSharedText();
buildTabbar();
window.addEventListener('hashchange', route);
route();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
