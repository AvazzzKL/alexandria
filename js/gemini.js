// Conexión con Gemini (Google AI Studio). La llave se guarda solo en este dispositivo
// y las peticiones van directo de tu teléfono a Google.
import { S, save } from './store.js';
import { validateCard } from './validate.js';
import { getTopic, lessonId, lessonTitles, getLesson, invalidate, allTopics, unseenCount, availableLessons, isLessonDone } from './library.js';

const BASE = 'https://generativelanguage.googleapis.com/v1beta';
const FALLBACK_MODEL = 'gemini-flash-latest';

// Versión de las instrucciones. Al subirla, los temas ofrecen reescribir lo generado con las anteriores.
// 2: ejercicios interactivos · 3: español, precios y números de Colombia
const LESSON_V = 3;

const SYSTEM = `Eres el autor de contenido de Alexandria, una app de microaprendizaje en español de Colombia inspirada en la Biblioteca de Alejandría.
Escribes lecciones cortas e interactivas basadas en ciencia del aprendizaje:
- Una sola idea por tarjeta. Concreto, claro y con ejemplos cotidianos.
- Práctica de recuperación: la mayoría de las tarjetas son preguntas que obligan a pensar, no a reconocer.
- Las explicaciones enseñan el PORQUÉ en 1 o 2 frases, sin repetir la pregunta.
- Dificultad progresiva dentro de la lección.
- Exactitud ante todo: no inventes datos, fechas ni citas. Si no estás seguro de un dato, no lo uses.
- Español de Colombia, tuteando. Palabras de aquí: computador, celular, carro, chaqueta, medias, alquilar, aportes, cuenta de ahorros. Sin regionalismos de México ni de España, y sin jerga.
- El dinero va en pesos colombianos con montos realistas de hoy en Colombia (miles o millones, sin centavos): $25.000, $1.500.000. En finanzas usa productos colombianos (CDT, TES, cuotas de la tarjeta, abono a capital) solo si estás seguro de cómo funcionan; no afirmes tasas, topes ni normas vigentes, preséntalos como supuestos del ejercicio.
- En los textos, punto para los miles y coma para los decimales: 40.075 km, 3,5%. Los decimales de una lista se separan con punto y coma.
- En cambio, dentro de código, en "formula" y en los campos numéricos del JSON (min, max, step, answer, at, x, y…) escribe el número sin separador de miles y con punto decimal: 1500000, 0.5.
- Nada de LaTeX: usa símbolos Unicode (², √, π, ×, ÷, ≈, ≤).
- Puedes usar **negritas**, \`código\` y bloques \`\`\` para código.
- Distractores plausibles en opción múltiple (errores típicos reales), todos de longitud parecida.
Responde SOLO con JSON válido.`;

const SCHEMA = `Formatos de tarjeta permitidos (usa exactamente estas claves; "explain" dice por qué en 1 o 2 frases):

Explicación:
{"type":"concept","title":"Título corto","body":"40 a 80 palabras"}

Ejercicios para manipular (los más valiosos: úsalos siempre que el tema lo permita):
{"type":"match","q":"Instrucción","pairs":[["elemento","pareja"],["...","..."]],"explain":"..."}   // 3 a 5 parejas, textos de máx. 30 caracteres, sin ambigüedad
{"type":"swipe","q":"Pregunta de clasificar","left":"Categoría A","right":"Categoría B","items":[{"text":"...","side":"left","why":"motivo corto"}],"explain":"..."}   // 5 o 6 frases, de los dos lados
{"type":"spot","mode":"text","q":"Toca la frase que…","parts":["frase 1","frase 2","frase 3"],"answer":[1],"explain":"..."}   // 3 a 6 partes; answer = índices desde 0. Con "mode":"code" cada parte es una línea de código o de un cálculo (ideal para encontrar un error)
{"type":"gaps","q":"Instrucción","text":"Texto con ___ y ___","answers":["palabra 1","palabra 2"],"extra":["distractor"],"explain":"..."}   // tantos ___ como answers; text puede ser un bloque \`\`\` de código
{"type":"timeline","q":"Instrucción","min":-400,"max":500,"unit":"año","events":[{"label":"Suceso corto","at":-331}],"tolerance":60,"explain":"..."}   // 2 a 4 sucesos separados entre sí; años a.C. en negativo. También sirve para otras escalas (°C, km) cambiando unit
{"type":"trace","q":"Instrucción","lines":["línea 1","línea 2"],"steps":[{"line":2,"q":"¿Cuánto vale x?","options":["8","5"],"answer":"8"}],"explain":"..."}   // seguir un código, un cálculo o un proceso paso a paso; 2 a 5 pasos; line empieza en 1; que ninguna línea revele la respuesta
{"type":"dialogue","q":"Situación","who":"Personaje","turns":[{"say":"Lo que dice","options":["respuesta A","respuesta B"],"answer":0,"hint":"Lo que dice si te equivocas"}],"end":"Cierre","explain":"..."}   // 2 a 4 turnos; para debatir ideas, negociar, atender o entrevistar
{"type":"sim","q":"Mueve el control hasta que la curva pase por el círculo…","formula":"1000000*(1+r/100)^x","params":[{"id":"r","label":"Tasa","min":0,"max":15,"step":0.5,"start":2,"unit":"%"}],"x":{"label":"Años","min":0,"max":20,"unit":""},"unit":"$","goal":{"x":10,"y":2000000,"tolerance":70000},"explain":"..."}   // solo si hay una relación numérica real; formula usa x y 1 o 2 params; operadores + - * / ^ ( ) y sqrt, exp, ln, log, sin, cos; comprueba que exista una solución
{"type":"shade","q":"Pinta…","shape":"grid","parts":20,"cols":5,"answer":7,"explain":"..."}   // shape: grid (hasta 100), bar o pie (hasta 12). Para fracciones, porcentajes o probabilidad
{"type":"balance","q":"¿Cuánto vale x?","left":{"x":2,"n":1},"right":{"x":0,"n":9},"explain":"..."}   // solo para ecuaciones: 2x + 1 = 9; x entera positiva, hasta 5 x y 20 unidades por lado
{"type":"slider","q":"Estimación numérica","min":0,"max":100,"step":1,"answer":42,"tolerance":3,"unit":"km","explain":"..."}
{"type":"order","q":"Instrucción","items":["primero","segundo","tercero"],"explain":"..."}   // EN EL ORDEN CORRECTO, 3 a 5

Preguntas rápidas:
{"type":"mcq","q":"Pregunta","options":["A","B","C","D"],"answer":0,"explain":"..."}   // answer = índice de la correcta
{"type":"tf","q":"Afirmación","answer":true,"explain":"..."}
{"type":"fill","q":"Frase con ___","answer":"1 o 2 palabras o un número","accept":["variantes"],"explain":"..."}`;

const LESSON_RULES = `Reglas de la lección:
- Entre 9 y 12 tarjetas.
- Empieza con un "concept". Máximo 3 "concept" en total, cada uno seguido de 2 a 4 ejercicios sobre él.
- Al menos la mitad de las tarjetas son ejercicios para manipular, de 4 tipos distintos o más.
- Como máximo 2 "mcq" y 1 "tf" en toda la lección. Nunca dos tarjetas seguidas del mismo tipo.
- Elige cada tipo porque ayuda a entender esa idea, no por variar. Si el tema no es numérico, no uses sim, shade ni balance.
- Textos cortos: se lee en un teléfono. Que ningún texto revele la respuesta de otra tarjeta.
- Las respuestas "fill" deben ser inequívocas.`;

export function hasKey() { return Boolean(S().settings.apiKey); }

async function apiError(res) {
  let msg = '';
  try { msg = (await res.json())?.error?.message || ''; } catch { /* sin cuerpo */ }
  if (res.status === 400 && /api key/i.test(msg)) return new Error('La API key no es válida. Revísala en Perfil.');
  if (res.status === 403) return new Error('Google rechazó la API key (permiso denegado).');
  if (res.status === 404) return new Error('El modelo elegido no existe. Vuelve a probar la conexión en Perfil.');
  if (res.status === 429) return new Error('Se alcanzó el límite gratuito de Gemini por ahora. Intenta en un rato.');
  if (res.status >= 500) return new Error('Gemini está saturado en este momento. Intenta de nuevo.');
  return new Error(msg || `Error ${res.status} de Gemini`);
}

export async function listModels(key = S().settings.apiKey) {
  const res = await fetch(`${BASE}/models?pageSize=200`, { headers: { 'x-goog-api-key': key } });
  if (!res.ok) throw await apiError(res);
  const data = await res.json();
  return (data.models || [])
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''));
}

// Elige el mejor modelo "flash" disponible: rápido, barato y con nivel gratuito.
export function pickModel(names) {
  if (names.includes('gemini-flash-latest')) return 'gemini-flash-latest';
  const bad = /lite|image|tts|audio|live|embedding|8b|exp|thinking|vision|learnlm|robotics|computer/;
  const scored = names
    .filter((n) => /^gemini-[\d.]+-flash/.test(n) && !bad.test(n))
    .map((n) => ({ n, v: parseFloat(n.match(/^gemini-([\d.]+)/)[1]), stable: !/preview/.test(n) }))
    .sort((a, b) => (b.v - a.v) || (b.stable - a.stable) || (a.n.length - b.n.length));
  return scored[0]?.n || names.find((n) => n.includes('flash')) || names[0] || FALLBACK_MODEL;
}

export async function connect(key) {
  const names = await listModels(key);
  const model = pickModel(names);
  S().settings.apiKey = key;
  S().settings.model = model;
  save();
  return { model, names };
}

async function generateJSON(prompt) {
  const { apiKey, model } = S().settings;
  if (!apiKey) throw new Error('Configura tu API key de Gemini en Perfil.');
  const res = await fetch(`${BASE}/models/${model || FALLBACK_MODEL}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.7 },
    }),
  });
  if (!res.ok) throw await apiError(res);
  const data = await res.json();
  const text = (data.candidates?.[0]?.content?.parts || []).filter((p) => !p.thought).map((p) => p.text || '').join('');
  if (!text) throw new Error('Gemini no devolvió contenido. Intenta de nuevo.');
  try {
    return JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  } catch {
    throw new Error('Gemini devolvió un formato inesperado. Intenta de nuevo.');
  }
}

function cleanCards(cards) {
  const out = (Array.isArray(cards) ? cards : []).map(validateCard).filter(Boolean);
  if (out.filter((c) => c.type !== 'concept').length < 3) throw new Error('El contenido generado no pasó la revisión. Intenta de nuevo.');
  return out;
}

// Lecciones que Gemini escribió con instrucciones anteriores (LESSON_V) y que aún no terminas.
export function oldLessons(topic) {
  return topic.syllabus.map((_, i) => lessonId(topic.id, i))
    .filter((id) => S().generated[id] && !(S().generated[id].v >= LESSON_V) && getLesson(id) && !isLessonDone(getLesson(id)));
}

// Las borra para que se vuelvan a escribir al abrirlas. Lo ya terminado no se toca.
export function renewLessons(topic) {
  const ids = oldLessons(topic);
  for (const id of ids) {
    delete S().generated[id];
    for (const box of [S().cards, S().seen]) for (const k of Object.keys(box)) if (k.startsWith(`${id}#`)) delete box[k];
  }
  save();
  invalidate();
  return ids.length;
}

const busy = new Map();
export const isGenerating = (id) => busy.has(id);
export const anyGenerating = () => busy.size > 0;

// Genera (o devuelve si ya existe) la lección `index` de un tema.
export function generateLesson(topicId, index) {
  const id = lessonId(topicId, index);
  const existing = getLesson(id);
  if (existing) return Promise.resolve(existing);
  if (busy.has(id)) return busy.get(id);
  const job = (async () => {
    const topic = getTopic(topicId);
    const titles = lessonTitles(topic);
    const title = titles[index];
    const before = titles.slice(0, index);
    const prompt = `Tema general: ${topic.name}${topic.description ? ` (${topic.description})` : ''}.
${title ? `Lección: "${title}".` : `Elige tú el siguiente tema lógico para continuar el temario y ponle un título corto.`}
Lecciones anteriores del temario: ${before.length ? before.join('; ') : 'ninguna (es la primera)'}.
Nivel: principiante curioso; puedes apoyarte en lo visto en lecciones anteriores.
${planContext(topic)}
${SCHEMA}

${LESSON_RULES}

Devuelve: {"title":"Título de la lección","cards":[...]}`;
    const data = await generateJSON(prompt);
    const cards = cleanCards(data.cards);
    S().generated[id] = { title: title || String(data.title || 'Nueva lección').slice(0, 80), cards, at: Date.now(), v: LESSON_V };
    save();
    invalidate();
    return getLesson(id);
  })().finally(() => busy.delete(id));
  busy.set(id, job);
  return job;
}

// El Oráculo: crea un tema nuevo a partir de lo que escribas.
export async function createTopic(request) {
  const prompt = `La persona quiere aprender sobre: "${request}".
Diseña un tema de estudio para la app.
- "name": nombre corto del tema (máx. 28 caracteres).
- "description": una frase que delimite el tema.
- "glyph": UNA sola letra griega mayúscula que lo represente (por ejemplo Δ, Θ, Ω).
- "syllabus": 8 títulos de lección cortos, de lo básico a lo avanzado.
- "lesson": la primera lección completa.

${SCHEMA}

${LESSON_RULES}

Devuelve: {"name":"...","description":"...","glyph":"Δ","syllabus":["..."],"lesson":{"title":"...","cards":[...]}}`;
  const data = await generateJSON(prompt);
  const syllabus = (Array.isArray(data.syllabus) ? data.syllabus : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 12);
  if (syllabus.length < 3) throw new Error('El Oráculo dio una respuesta confusa. Intenta de nuevo.');
  const cards = cleanCards(data.lesson?.cards);
  const id = `c${Date.now().toString(36)}`;
  const glyph = [...String(data.glyph || '✦').trim()][0] || '✦';
  const topic = {
    id, name: String(data.name || request).slice(0, 40), glyph,
    description: String(data.description || ''),
    patron: 'El Oráculo', patronNote: String(data.description || 'Un tema que pediste tú.'),
    syllabus, custom: true,
  };
  S().custom.push(topic);
  S().generated[lessonId(id, 0)] = { title: syllabus[0], cards, at: Date.now(), v: LESSON_V };
  save();
  invalidate();
  return topic;
}

// Plan de estudio importado: se manda como contexto en cada lección de ese tema.
const PLAN_MAX = 40000;
function planContext(topic) {
  if (!topic.source) return '';
  return `
Este tema viene de un plan de estudio que la persona importó. Úsalo para el alcance, el orden, el nivel y los ejemplos.
La lección enseña el CONTENIDO real (conceptos, herramientas, criterios), no la logística del plan (horarios, enlaces, fechas).
Las cifras propias del plan (salarios, plazos, montos) solo se usan tal como aparecen en él.
<plan>
${topic.source.slice(0, 12000)}
</plan>
`;
}

// Importar un plan de estudio (texto o Markdown) y convertirlo en un curso.
export async function createTopicFromPlan(text) {
  const plan = String(text || '').trim().slice(0, PLAN_MAX);
  if (plan.length < 80) throw new Error('El plan es muy corto. Pega el texto completo.');
  const prompt = `La persona importó este plan de estudio y quiere convertirlo en un curso de la app:
<plan>
${plan}
</plan>

Diseña el curso:
- "name": nombre corto (máx. 28 caracteres).
- "description": una frase que diga qué cubre.
- "glyph": UNA sola letra griega mayúscula que lo represente.
- "syllabus": de 8 a 16 títulos de lección cortos, en el orden del plan. Cada lección enseña algo que el plan pide aprender o saber (conceptos, herramientas, técnicas, criterios). Divide los bloques grandes en varias lecciones. No hagas lecciones de logística (horarios, fechas, enlaces).
- "lesson": la primera lección completa, sobre el primer título.
Las cifras propias del plan (salarios, plazos, montos) solo se usan tal como aparecen en él.

${SCHEMA}

${LESSON_RULES}

Devuelve: {"name":"...","description":"...","glyph":"Δ","syllabus":["..."],"lesson":{"title":"...","cards":[...]}}`;
  const data = await generateJSON(prompt);
  const syllabus = (Array.isArray(data.syllabus) ? data.syllabus : []).map((t) => String(t).trim()).filter(Boolean).slice(0, 16);
  if (syllabus.length < 3) throw new Error('No se pudo armar el temario. Intenta de nuevo.');
  const cards = cleanCards(data.lesson?.cards);
  const id = `c${Date.now().toString(36)}`;
  const glyph = [...String(data.glyph || '✦').trim()][0] || '✦';
  const topic = {
    id, name: String(data.name || 'Mi plan').slice(0, 40), glyph,
    description: String(data.description || ''),
    patron: 'Tu plan', patronNote: String(data.description || 'Un curso hecho a partir de tu plan de estudio.'),
    syllabus, custom: true, source: plan,
  };
  S().custom.push(topic);
  S().generated[lessonId(id, 0)] = { title: syllabus[0], cards, at: Date.now(), v: LESSON_V };
  save();
  invalidate();
  return topic;
}

// Para el Ágora: si se acaba el contenido nuevo, prepara otra lección en segundo plano.
export function ensureFreshContent(min = 12) {
  if (!hasKey() || anyGenerating() || unseenCount() >= min) return null;
  const topics = allTopics();
  const topic = topics
    .map((t) => ({ t, n: availableLessons(t).length, r: Math.random() }))
    .sort((a, b) => (a.n - b.n) || (a.r - b.r))[0]?.t;
  if (!topic) return null;
  const titles = lessonTitles(topic);
  let index = titles.findIndex((_, i) => !getLesson(lessonId(topic.id, i)));
  if (index === -1) index = titles.length;
  return generateLesson(topic.id, index);
}
