// Sonidos de lira, sintetizados en el momento (sin archivos de audio).
import { S } from './store.js';

let ctx;
function pluck(freq, at = 0, vol = 0.16, len = 0.7) {
  const t = ctx.currentTime + at;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(vol, t + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
  gain.connect(ctx.destination);
  for (const [mult, type, v] of [[1, 'triangle', 1], [2.003, 'sine', 0.35], [3.01, 'sine', 0.12]]) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = freq * mult; g.gain.value = v;
    o.connect(g).connect(gain);
    o.start(t); o.stop(t + len);
  }
}

const TUNES = {
  tap: () => pluck(880, 0, 0.05, 0.12),
  link: () => pluck(659.3, 0, 0.1, 0.3),
  right: () => { pluck(587.3); pluck(880, 0.09); },
  combo: () => { pluck(587.3); pluck(880, 0.08); pluck(1174.7, 0.16); },
  wrong: () => { pluck(220, 0, 0.14, 0.4); pluck(196, 0.12, 0.12, 0.5); },
  done: () => [440, 587.3, 659.3, 880, 1174.7].forEach((f, i) => pluck(f, i * 0.1, 0.15, 1)),
};

export function play(name) {
  if (S().settings.sound === false) return;
  try {
    ctx ??= new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === 'suspended') ctx.resume();
    TUNES[name]?.();
  } catch { /* sin audio */ }
}
