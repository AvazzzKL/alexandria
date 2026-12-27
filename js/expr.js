// Calculadora segura: convierte "1000*(1+r/100)^x" en una función.
// No usa eval, así que una fórmula escrita por la IA nunca puede ejecutar código.
const FN = {
  sqrt: Math.sqrt, ln: Math.log, log: Math.log10, exp: Math.exp, abs: Math.abs,
  sin: Math.sin, cos: Math.cos, tan: Math.tan, min: Math.min, max: Math.max, round: Math.round,
};
const CONST = { pi: Math.PI, e: Math.E };

export function compile(src, vars) {
  const toks = String(src).replace(/\*\*/g, '^').replace(/[×·]/g, '*').replace(/÷/g, '/').replace(/−/g, '-')
    .match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-z_]\w*|\S/gi) || [];
  let i = 0;
  const peek = () => toks[i];
  const eat = (t) => { if (toks[i] !== t) throw new Error(`Fórmula: se esperaba "${t}"`); i++; };

  function sum() {
    let a = product();
    while (peek() === '+' || peek() === '-') {
      const op = toks[i++], l = a, r = product();
      a = op === '+' ? (v) => l(v) + r(v) : (v) => l(v) - r(v);
    }
    return a;
  }
  function product() {
    let a = unary();
    while (peek() === '*' || peek() === '/') {
      const op = toks[i++], l = a, r = unary();
      a = op === '*' ? (v) => l(v) * r(v) : (v) => l(v) / r(v);
    }
    return a;
  }
  function unary() {
    if (peek() === '-') { i++; const a = unary(); return (v) => -a(v); }
    if (peek() === '+') i++;
    return power();
  }
  function power() {
    const base = atom();
    if (peek() !== '^') return base;
    i++;
    const ex = unary(); // asociativa a la derecha
    return (v) => Math.pow(base(v), ex(v));
  }
  function atom() {
    const t = toks[i++];
    if (t === '(') { const a = sum(); eat(')'); return a; }
    if (/^[\d.]/.test(t || '')) { const n = Number(t); if (Number.isNaN(n)) throw new Error('Fórmula: número inválido'); return () => n; }
    if (Object.hasOwn(FN, t)) {
      eat('(');
      const args = [sum()];
      while (peek() === ',') { i++; args.push(sum()); }
      eat(')');
      return (v) => FN[t](...args.map((a) => a(v)));
    }
    if (vars.includes(t)) return (v) => v[t];
    if (Object.hasOwn(CONST, t)) return () => CONST[t];
    throw new Error(`Fórmula: no conozco "${t}"`);
  }

  const f = sum();
  if (i !== toks.length) throw new Error('Fórmula: sobra texto');
  return f;
}
