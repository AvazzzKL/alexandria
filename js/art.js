// Dibujos de la app: el ánfora (mascota), íconos y adornos. Todo en SVG.
import { h } from './util.js';

const BODY = 'M45 20C46 33 44 39 37 45C19 55 13 72 17 92C21 112 38 121 46 132H74C82 121 99 112 103 92C107 72 101 55 83 45C76 39 74 33 75 20Z';
const ARMS = {
  calm: ['M42 25C16 20 4 44 20 62', 'M78 25C104 20 116 44 100 62'],
  cheer: ['M20 64C0 54-2 26 10 10', 'M100 64C120 54 122 26 110 10'],
  think: ['M42 25C16 20 4 44 20 62', 'M100 66C120 84 100 104 76 97'],
  oops: ['M20 64C2 74 0 96 8 110', 'M100 64C118 74 120 96 112 110'],
};
const eye = (x, dx, dy, r = 6) => `<circle cx="${x}" cy="72" r="11.5" fill="#fff"/><circle cx="${x + dx}" cy="${72 + dy}" r="${r}" fill="#1b2444" stroke="none"/><circle cx="${x + dx + 2}" cy="${70 + dy}" r="1.9" fill="#fff" stroke="none"/>`;
const FACE = {
  calm: `<g class="amf-eyes">${eye(45, 1, 0)}${eye(75, -1, 0)}</g><path d="M53 89q7 6 14 0"/>`,
  cheer: '<path d="M36 74q9-11 18 0M66 74q9-11 18 0"/><path d="M50 86h20q-1 12-10 12t-10-12z" fill="#1b2444" stroke-width="2"/>',
  think: `<g class="amf-eyes">${eye(45, 3, -4)}${eye(75, 3, -4)}</g><path d="M54 91h10"/><path d="M68 55l14-3" stroke-width="3"/>`,
  oops: `${eye(45, 0, 3, 4.5)}${eye(75, 0, 3, 4.5)}<path d="M52 94q8-7 16 0"/><path d="M35 58l13-5M85 58l-13-5" stroke-width="3"/>`,
};

let uid = 0;
// mood: calm | cheer | think | oops. fill: 0–1 para mostrar el nivel (meta del día).
export function amphora(mood = 'calm', fill = 1) {
  const id = `amf${uid++}`;
  const level = 134 - 116 * Math.min(1, Math.max(0, fill));
  const wave = fill > 0 && fill < 1
    ? `<path class="amf-wave" d="M-70 ${level}q12-7 24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0t24 0V150H-70Z" fill="var(--clay)"/>`
    : fill >= 1 ? '<path d="M0 0H120V150H0Z" fill="var(--clay)"/>' : '';
  return h('span', { class: `amf amf-${mood}`, 'aria-hidden': 'true', html: `<svg viewBox="-6 0 132 144">
    <clipPath id="${id}"><path d="${BODY}"/></clipPath>
    <g fill="none" stroke="var(--clay)" stroke-width="8" stroke-linecap="round" class="amf-arms"><path d="${ARMS[mood][0]}"/><path d="${ARMS[mood][1]}"/></g>
    <g clip-path="url(#${id})"><path d="${BODY}" fill="var(--clay-empty)"/>${wave}
      <path d="M0 103H120V119H0Z" fill="var(--glaze)"/>
      <path d="M8 115h8v-8h-5v4M22 115h8v-8h-5v4M36 115h8v-8h-5v4M50 115h8v-8h-5v4M64 115h8v-8h-5v4M78 115h8v-8h-5v4M92 115h8v-8h-5v4M106 115h8v-8h-5v4" fill="none" stroke="#ffd9a8" stroke-width="1.8"/>
      <path d="M0 40H120" stroke="var(--glaze)" stroke-width="3"/></g>
    <rect x="38" y="10" width="44" height="12" rx="6" fill="var(--glaze)"/><rect x="42" y="130" width="36" height="10" rx="5" fill="var(--glaze)"/>
    <g fill="none" stroke="#1b2444" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${FACE[mood]}</g></svg>` });
}

const ICONS = {
  inicio: '<path d="M3 9.5 12 4l9 5.5H3Z"/><path d="M5.5 10v7.5M10 10v7.5M14 10v7.5M18.5 10v7.5M3 20.5h18"/>',
  agora: '<rect x="5" y="2.5" width="14" height="19" rx="3.5"/><path d="M12 16V8M8.7 11 12 7.8l3.3 3.2"/>',
  biblioteca: '<path d="M4 5.5C4 4 5 3 6.500 3H18v14H6.500C5 17 4 18 4 19.200S5 21 6.500 21H18"/><path d="M8.500 7.500h5.500"/>',
  perfil: '<circle cx="12" cy="8" r="4"/><path d="M4.500 21c.8-4.200 3.800-6.500 7.500-6.500s6.700 2.300 7.500 6.500"/>',
  x: '<path d="M5 5l14 14M19 5 5 19"/>',
  back: '<path d="M15 4 7 12l8 8"/>',
  check: '<path d="M4.500 12.500 10 18 20 6.500"/>',
  play: '<path d="M7 4.500v15l12.500-7.500Z" fill="currentColor"/>',
  lock: '<path d="M12 5v14M5 12h14"/>',
  undo: '<path d="M8 5 3.500 9.500 8 14"/><path d="M4 9.500h10a6 6 0 0 1 0 12h-3"/>',
  grip: '<path d="M5 8.500h14M5 15.500h14"/>',
};
export const icon = (name) => h('span', { class: 'ico', 'aria-hidden': 'true', html: `<svg viewBox="0 0 24 24">${ICONS[name]}</svg>` });

// Llama olímpica (racha) y dracma (puntos).
export const flame = () => h('span', { class: 'pic', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24"><path d="M12.500 1.500c1 4 6.500 6.300 6.500 12.500a7 7 0 0 1-14 0c0-3 1.500-4.500 2.500-6.500.6 1.600 1.300 2.300 2.300 2.800C9.500 7 10.500 4 12.500 1.500Z" fill="#ff7a2f"/><path d="M12.300 11c.5 2 2.700 3 2.700 5.600a3 3 0 0 1-6 0c0-1.600 1-2.300 1.500-3.300.4.600.8.900 1.200 1 0-1.200.1-2.300.6-3.300Z" fill="#ffd34d"/></svg>' });
export const coin = () => h('span', { class: 'pic', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10.500" fill="#d8920b"/><circle cx="12" cy="11" r="10" fill="#ffc233"/><path d="M12 5.500 17.500 16h-11Z" fill="none" stroke="#a86d00" stroke-width="2" stroke-linejoin="round"/></svg>' });

// Hojas de laurel: 1 a 3 según cuántas respondiste bien a la primera.
export const leaves = (n) => h('span', { class: 'leaves', role: 'img', 'aria-label': `${n} de 3 hojas de laurel` },
  ...[0, 1, 2].map((i) => h('span', { class: i < n ? 'on' : '', html: '<svg viewBox="0 0 24 24"><path d="M12 22C4 16 4 7 12 2c8 5 8 14 0 20Z"/><path d="M12 8v14" class="vein"/></svg>' })));

// Lluvia de teselas (piezas de mosaico) al terminar una lección.
export function mosaicRain() {
  const colors = ['#2b62e3', '#ffc233', '#e2622f', '#0f9d76', '#a5337c', '#12a0c3'];
  return h('div', { class: 'rain', 'aria-hidden': 'true' }, ...Array.from({ length: 42 }, (_, i) => h('i', {
    style: `left:${(i * 37) % 100}%;background:${colors[i % 6]};--d:${(i * 83) % 900}ms;--t:${1500 + ((i * 131) % 1100)}ms;--r:${(i * 97) % 720 - 360}deg;--s:${7 + (i % 4) * 2}px`,
  })));
}
