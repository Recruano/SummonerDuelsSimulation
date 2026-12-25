/**
 * Los efectos del mapa, dibujados en un canvas. Cada uno recibe su avance `t` (0 a 1) y se
 * dibuja igual siempre para el mismo `t`. Casillas de 60: `x`,`y` es la esquina de la casilla.
 */
export type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Avance de `t` dentro del tramo [a, b]. */
export const part = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export const easeIn = (t: number) => t ** 3;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const backOut = (t: number) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;
/** Sube hasta `a`, se mantiene y baja desde `b`. */
const env = (t: number, a: number, b: number) => Math.min(part(t, 0, a), 1 - part(t, b, 1));
/** Número fijo entre 0 y 1 para cada partícula. */
const rnd = (n: number) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const rgba = (c: readonly number[], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a)})`;

const TEAM = { blue: [60, 215, 240], red: [255, 80, 110] } as const;
export type Side = keyof typeof TEAM;

function glow(c: Ctx, x: number, y: number, r: number, stops: readonly (readonly [number, readonly number[], number])[], alpha = 1) {
  if (r <= 0 || alpha <= 0) return;
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  for (const [at, color, a] of stops) g.addColorStop(at, rgba(color, a * alpha));
  c.fillStyle = g;
  c.beginPath(); c.arc(x, y, r, 0, TAU); c.fill();
}
const soft = (c: Ctx, x: number, y: number, r: number, color: readonly number[], a: number) =>
  glow(c, x, y, r, [[0, color, a], [0.55, color, a * 0.72], [1, color, 0]]);

/** Destello en forma de aguja vertical. */
function needle(c: Ctx, x: number, y: number, w: number, h: number, color: readonly number[], a: number) {
  c.fillStyle = rgba(color, a);
  c.beginPath(); c.moveTo(x, y - h / 2); c.quadraticCurveTo(x + w, y, x, y + h / 2); c.quadraticCurveTo(x - w, y, x, y - h / 2); c.fill();
  c.fillStyle = rgba([255, 255, 255], a * 0.85);
  c.beginPath(); c.moveTo(x, y - h * 0.32); c.quadraticCurveTo(x + w * 0.45, y, x, y + h * 0.32); c.quadraticCurveTo(x - w * 0.45, y, x, y - h * 0.32); c.fill();
}
/** Estrella de cuatro puntas. */
function star(c: Ctx, x: number, y: number, r: number, halo: readonly number[], a: number) {
  if (a <= 0 || r <= 0) return;
  glow(c, x, y, r * 1.5, [[0, halo, 0.9], [0.4, halo, 0.5], [1, halo, 0]], a);
  const shape = (k: number) => { c.beginPath(); for (let i = 0; i < 8; i++) { const d = i % 2 ? r * 0.2 * k : r * k; const w = (i * TAU) / 8; c.lineTo(x + Math.sin(w) * d, y - Math.cos(w) * d); } c.closePath(); c.fill(); };
  c.fillStyle = rgba(halo, a); shape(1.15);
  c.fillStyle = rgba([255, 255, 255], a); shape(0.85);
}

// ── Sobre una unidad ─────────────────────────────────────────────────────

/** Resplandor amarillo pálido: actúa una skill, o la unidad termina su acción. */
export function flash(c: Ctx, x: number, y: number, t: number) {
  const a = env(t, 0.18, 0.5);
  c.globalCompositeOperation = 'source-over';
  glow(c, x + 30, y + 30, lerp(30, 42, easeOut(t)), [[0, [255, 255, 238], 0.97], [0.3, [255, 250, 190], 0.92], [0.6, [252, 236, 120], 0.6], [1, [245, 220, 90], 0]], a);
  c.globalCompositeOperation = 'lighter'; glow(c, x + 30, y + 30, 46, [[0, [255, 240, 150], 0.35], [1, [255, 220, 90], 0]], a);
}

type Tones = readonly [readonly number[], readonly number[], readonly number[]];
function pillar(c: Ctx, x: number, y: number, h: number, tones: Tones, a: number) {
  const [l, r, base] = [x + 4, x + 56, y + 55];
  const g = c.createLinearGradient(0, base + 5, 0, base - h);
  g.addColorStop(0, rgba(tones[0], 0.95 * a)); g.addColorStop(0.3, rgba(tones[1], 0.85 * a)); g.addColorStop(0.62, rgba(tones[1], 0.5 * a)); g.addColorStop(1, rgba(tones[2], 0));
  c.fillStyle = g;
  c.beginPath(); c.moveTo(l, base - h); c.lineTo(l, base); c.quadraticCurveTo(x + 30, base + 9, r, base); c.lineTo(r, base - h); c.closePath(); c.fill();
}

/** Columna dorada que sube: bonus de stats. */
export function gold(c: Ctx, x: number, y: number, t: number) {
  const a = env(t, 0.1, 0.55); const h = lerp(24, 104, easeOut(part(t, 0, 0.5)));
  c.globalCompositeOperation = 'source-over'; pillar(c, x, y, h, [[255, 254, 222], [255, 228, 98], [255, 122, 40]], a * 0.8);
  c.globalCompositeOperation = 'lighter'; pillar(c, x, y, h * 0.9, [[120, 105, 60], [120, 80, 10], [120, 40, 0]], a * 0.7);
  for (let i = 0; i < 6; i++) {
    const p = part(t, 0.12 + i * 0.05, 0.75 + i * 0.05);
    needle(c, x + 9 + i * 8.4, y + lerp(44, -24 - rnd(i) * 28, p), 4.6, lerp(18, 40, p), [255, 168, 26], env(p, 0.2, 0.55) * 0.95);
  }
}

/** Columna celeste con un anillo de viento y hojas: estados positivos. */
export function cyan(c: Ctx, x: number, y: number, t: number) {
  const a = env(t, 0.1, 0.5);
  c.globalCompositeOperation = 'source-over'; pillar(c, x, y, lerp(20, 88, easeOut(part(t, 0, 0.45))), [[226, 255, 255], [84, 220, 255], [40, 130, 255]], a * 0.82);
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 4; i++) {
    const p = part(t, 0.15 + i * 0.05, 0.62 + i * 0.05);
    needle(c, x + 13 + i * 11, y + lerp(44, -18 - rnd(i + 4) * 20, p), 3, 26, [130, 235, 255], env(p, 0.2, 0.55) * 0.9);
  }
  c.globalCompositeOperation = 'source-over';
  const p = part(t, 0.1, 0.95); const ringY = y + lerp(46, 0, easeInOut(p)); const turn = p * 9;
  const fade = env(p, 0.12, 0.72); const tail = lerp(5.4, 1.3, part(p, 0.6, 1));
  for (let i = 0; i < 40; i++) {
    const w = turn + (i / 40) * tail; const k = Math.sin((i / 39) * Math.PI);
    const [px, py] = [x + 30 + Math.cos(w) * 33, ringY + Math.sin(w) * 10];
    c.fillStyle = rgba([240, 252, 255], fade * k * 0.75);
    c.beginPath(); c.ellipse(px, py, 1 + k * 3.4, 1 + k * 2.6, 0, 0, TAU); c.fill();
  }
  for (let i = 0; i < 5; i++) {
    const w = turn * 0.8 + i * 1.3; const la = env(part(t, 0.15, 0.85), 0.15, 0.6);
    c.save(); c.translate(x + 30 + Math.cos(w) * (26 + rnd(i) * 8), ringY + 6 + Math.sin(w) * 12 + rnd(i + 9) * 8); c.rotate(w * 1.7);
    c.fillStyle = rgba([46, 160, 84], la * 0.9); c.beginPath(); c.moveTo(-5, 0); c.quadraticCurveTo(0, -4.4, 5, 0); c.quadraticCurveTo(0, 4.4, -5, 0); c.fill();
    c.restore();
  }
}

/** Columna azul que cae: penalizaciones de stats. */
export function blueFall(c: Ctx, x: number, y: number, t: number) {
  const a = env(t, 0.05, 0.5);
  c.globalCompositeOperation = 'source-over';
  pillar(c, x, y, lerp(104, 52, easeOut(part(t, 0, 0.6))), [[20, 105, 255], [28, 125, 255], [70, 180, 255]], a * 0.92);
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const p = part(t, i * 0.05, 0.42 + i * 0.06);
    needle(c, x + 8 + ((i * 3) % 7) * 7.4, y + lerp(-44, 40, easeIn(p) * 0.4 + p * 0.6), 3.2, 32, [90, 215, 255], env(p, 0.12, 0.6));
  }
}

/** Nube roja con brasas: pierde sus Bonus, o Discord, Exposure… */
export function ember(c: Ctx, x: number, y: number, t: number) {
  const grow = easeOut(part(t, 0, 0.35)); const a = env(t, 0.12, 0.62);
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 12; i++) {
    const w = i * 2.4 + t * 1.2; const d = (6 + rnd(i) * 15) * grow;
    soft(c, x + 30 + Math.cos(w) * d - part(t, 0.4, 1) * 4, y + 30 + Math.sin(w) * d - part(t, 0.4, 1) * 5, 11 + 11 * grow, i % 3 ? [182, 48, 16] : [140, 28, 12], a * 0.42);
  }
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const w = i * 0.95 + t * 2.4; const d = 6 + rnd(i + 20) * 20 * grow; const la = env(part(t, 0.04 * i, 0.62 + 0.04 * i), 0.2, 0.6);
    glow(c, x + 30 + Math.cos(w) * d, y + 31 + Math.sin(w) * d, 3.5 + rnd(i + 30) * 4.5, [[0, [255, 246, 150], 1], [0.4, [255, 178, 40], 0.95], [1, [255, 110, 20], 0]], la);
  }
}

/** Anillos morados que bajan: Gravity y Stall. */
export function rings(c: Ctx, x: number, y: number, t: number) {
  c.globalCompositeOperation = 'source-over';
  for (let i = 4; i >= 0; i--) {
    const p = part(t, 0.18 + i * 0.045, 0.72 + i * 0.045); const a = env(t, 0.12, 0.68) * (1 - i * 0.2);
    const cy = y + lerp(-16, 50, easeInOut(p)); const rx = lerp(20, 31, easeOut(part(t, 0, 0.2)));
    for (const [w, color, k] of [[9, [58, 14, 170], 0.5], [5, [92, 40, 214], 0.75], [1.6, [186, 160, 255], 0.9]] as const) {
      c.strokeStyle = rgba(color, a * k); c.lineWidth = w; c.beginPath(); c.ellipse(x + 30, cy, rx, 8.5, 0, 0, TAU); c.stroke();
    }
  }
}

/** Polvo marrón a los pies: Isolation. */
export function dust(c: Ctx, x: number, y: number, t: number) {
  const a = env(t, 0.15, 0.5); const grow = easeOut(t);
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 14; i++) {
    const u = (i / 13) * 2 - 1;
    soft(c, x + 30 + u * lerp(12, 34, grow), y + 46 - (1 - u * u) * 9 * grow - rnd(i) * 7, 9 + rnd(i + 5) * 6 + grow * 3, i % 2 ? [92, 74, 34] : [66, 52, 24], a * 0.5);
  }
  for (let i = 0; i < 8; i++) {
    c.fillStyle = rgba([214, 190, 96], a * 0.9); c.fillRect(x + 30 + (rnd(i + 40) * 2 - 1) * 36 * grow, y + 48 - rnd(i + 50) * 26 * grow, 1.6, 1.6);
  }
}

/** Brillo rosa y chispas rojas que suben: otra acción, Perform o Gallop. */
export function pink(c: Ctx, x: number, y: number, t: number) {
  const a = env(part(t, 0, 0.5), 0.2, 0.55);
  c.globalCompositeOperation = 'source-over';
  const g = c.createLinearGradient(0, y + 58, 0, y);
  g.addColorStop(0, rgba([255, 205, 220], 0.95 * a)); g.addColorStop(0.35, rgba([255, 120, 155], 0.78 * a)); g.addColorStop(1, rgba([255, 80, 110], 0.4 * a));
  c.fillStyle = g; c.beginPath(); c.roundRect(x + 3, y + 3, 54, 54, 8); c.fill(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const p = part(t, 0.06 * i, 0.68 + 0.06 * i); const blink = 0.65 + 0.35 * Math.sin(t * 26 + i * 2);
    star(c, x + 10 + rnd(i + 60) * 42 + Math.sin(p * 5 + i) * 3, y + lerp(44, -16 - rnd(i + 70) * 12, easeOut(p)), (4.5 + rnd(i + 80) * 3.5) * blink, [255, 70, 40], env(p, 0.12, 0.68));
  }
}

/** Humo morado con hilos: Frozen, Panic, Feud y los demás estados negativos. */
export function smoke(c: Ctx, x: number, y: number, t: number) {
  const a = env(part(t, 0.12, 1), 0.2, 0.55); const drift = part(t, 0.5, 1) * 12;
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 11; i++) {
    const w = i * 2.4; const d = 4 + rnd(i) * 18;
    soft(c, x + 30 + Math.cos(w) * d + drift, y + 36 + Math.sin(w) * d * 0.75, 17, i % 3 ? [46, 12, 168] : [28, 6, 110], a * 0.46);
  }
  c.globalCompositeOperation = 'lighter'; c.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const p = part(t, 0.03 * i, 0.7 + 0.05 * i); const la = env(p, 0.18, 0.6); const top = y + lerp(-14, 24, p); const px = x + 9 + i * 10;
    const g = c.createLinearGradient(0, top - 4, 0, top + 30);
    g.addColorStop(0, rgba([110, 80, 255], 0)); g.addColorStop(0.45, rgba([225, 215, 255], la)); g.addColorStop(1, rgba([110, 60, 255], 0));
    c.strokeStyle = g; c.lineWidth = 3.2; c.beginPath();
    for (let k = 0; k <= 12; k++) { const u = k / 12; c.lineTo(px + Math.sin(u * 6.2 + t * 9 + i) * 3.6, top + u * 28); }
    c.stroke();
  }
}

/** Número que cae, rebota y se va; al curar, con un anillo verde que se abre. */
export function amount(c: Ctx, x: number, y: number, t: number, n: number, kind: 'heal' | 'damage') {
  const a = 1 - part(t, 0.78, 1); const drop = backOut(part(t, 0, 0.2));
  if (kind === 'heal') {
    const p = part(t, 0.1, 0.9); const r = lerp(23, 34, easeOut(p)); const ra = env(p, 0.1, 0.55);
    c.globalCompositeOperation = 'lighter'; c.strokeStyle = rgba([150, 255, 120], ra * 0.85); c.lineWidth = 1.6;
    c.beginPath(); c.arc(x + 30, y + 32, r, 0, TAU); c.stroke(); c.beginPath(); c.arc(x + 30, y + 32, r - 6, 0, TAU); c.stroke();
    c.lineWidth = 3.2; c.strokeStyle = rgba([120, 235, 100], ra * 0.6);
    for (let i = 0; i < 26; i++) { if (i % 5 === 4) continue; const w = (i / 26) * TAU + t * 0.6; c.beginPath(); c.arc(x + 30, y + 32, r - 3, w, w + 0.13); c.stroke(); }
  }
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = a;
  const s = lerp(1.35, 1, drop);
  c.save(); c.translate(x + 30, y + lerp(8, 33, drop)); c.scale(s, s);
  c.font = `${kind === 'damage' ? 'italic ' : ''}900 27px Georgia, "Times New Roman", serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.strokeStyle = '#fff'; c.lineWidth = 5.5; c.strokeText(`${n}`, 0, 0);
  c.fillStyle = kind === 'heal' ? '#17935a' : '#c4142e'; c.fillText(`${n}`, 0, 0); c.restore(); c.globalAlpha = 1;
}

/** Trozos que saltan al romper un muro o un bloque de hielo. */
export function shards(c: Ctx, x: number, y: number, t: number, ice: boolean) {
  const tones = ice ? [[205, 246, 255], [120, 215, 245]] : [[190, 178, 158], [128, 116, 98]];
  c.globalCompositeOperation = 'lighter'; glow(c, x + 30, y + 30, 36 * easeOut(t), [[0, [255, 255, 255], 0.9], [1, tones[1]!, 0]], 1 - part(t, 0, 0.35));
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 14; i++) {
    const w = (i / 14) * TAU + rnd(i); const d = easeOut(t) * (20 + rnd(i + 3) * 26); const s = 3 + rnd(i + 6) * 6;
    c.save(); c.translate(x + 30 + Math.cos(w) * d, y + 32 + Math.sin(w) * d * 0.8 + t * t * 34); c.rotate(w + t * 7 * (rnd(i + 8) - 0.5));
    c.fillStyle = rgba(tones[i % 2]!, 1 - part(t, 0.5, 1)); c.beginPath(); c.moveTo(-s, s * 0.6); c.lineTo(0, -s); c.lineTo(s, s * 0.5); c.closePath(); c.fill(); c.restore();
  }
}

const BUBBLES = { heart: ['#e0559a', '#ffe3f1'], attack: ['#b3122e', '#fff3e6'] } as const;
export type Bubble = keyof typeof BUBBLES;
/** Globo sobre una casilla: pareja de apoyo o rival al que se va a atacar. */
export function bubble(c: Ctx, x: number, y: number, t: number, kind: Bubble) {
  const [ink, paper] = BUBBLES[kind]; const s = backOut(part(t, 0, 0.12)) * (1 - part(t, 0.92, 1)); if (s <= 0) return;
  c.globalCompositeOperation = 'source-over'; c.save();
  c.translate(x + 30, y - 6 + Math.sin(t * 16) * 1.5); c.scale(s, s);
  c.fillStyle = paper; c.strokeStyle = ink; c.lineWidth = 2.5; c.beginPath(); c.arc(0, -8, 15, 0, TAU); c.fill(); c.stroke();
  c.beginPath(); c.moveTo(-5, 6); c.lineTo(0, 14); c.lineTo(5, 6); c.fill(); c.fillStyle = ink;
  if (kind === 'heart') { c.beginPath(); c.moveTo(0, 0); c.bezierCurveTo(-13, -8, -8, -18, 0, -12); c.bezierCurveTo(8, -18, 13, -8, 0, 0); c.fill(); }
  else { c.lineWidth = 3; c.lineCap = 'round'; for (const k of [-1, 1]) { c.beginPath(); c.moveTo(-7 * k, -15); c.lineTo(6 * k, -2); c.moveTo(2 * k, -1.5); c.lineTo(6.5 * k, -6); c.stroke(); } }
  c.restore();
}

// ── De una casilla a otra, o por todo el tablero ─────────────────────────

/** La bola de luz que sale del caído, cae, da la vuelta y vuela al marcador. */
export function orb(c: Ctx, from: readonly [number, number], to: readonly [number, number], t: number, halo: readonly number[]) {
  const born = part(t, 0, 0.16); const p = part(t, 0.12, 1); const side = from[0] < 240 ? 1 : -1;
  const at = (u: number): [number, number] => {
    const e = u ** 1.9; const [b, d] = [[from[0] - 22 * side, from[1] + 120], [lerp(from[0], to[0], 0.35) + 110 * side, lerp(from[1], to[1], 0.35)]] as const; const q = 1 - e;
    return [q ** 3 * from[0] + 3 * q * q * e * b[0] + 3 * q * e * e * d[0] + e ** 3 * to[0], q ** 3 * from[1] + 3 * q * q * e * b[1] + 3 * q * e * e * d[1] + e ** 3 * to[1]];
  };
  c.globalCompositeOperation = 'lighter';
  for (let i = 12; i > 0; i--) { const u = p - i * 0.016; if (u <= 0) continue; const [x, y] = at(u); glow(c, x, y, 13 - i * 0.7, [[0, halo, 0.5], [1, halo, 0]], 1 - i / 13); }
  const [x, y] = at(p); const r = lerp(4, 17, backOut(born)); const beat = 1 + 0.12 * Math.sin(t * 40);
  glow(c, x, y, r * 1.9 * beat, [[0, halo, 0.85], [0.4, halo, 0.45], [1, halo, 0]]);
  glow(c, x, y, r * beat, [[0, [255, 255, 255], 1], [0.62, [255, 255, 255], 0.95], [1, [255, 255, 255], 0]]);
}
/** Estallido en el marcador, con destellos que caen. */
export function burst(c: Ctx, x: number, y: number, t: number, tint: readonly number[] = [255, 176, 70]) {
  const a = 1 - part(t, 0.3, 1); c.globalCompositeOperation = 'lighter';
  glow(c, x, y, lerp(8, 50, easeOut(t)), [[0, [255, 255, 255], 0.5], [0.55, tint, 0.45], [0.9, tint, 0.55], [1, tint, 0]], a);
  for (let i = 0; i < 9; i++) { const w = i * 0.7 + 0.2; const d = easeOut(t) * (24 + rnd(i) * 48); glow(c, x + Math.cos(w) * d, y + Math.sin(w) * d + t * t * 26, 3.4, [[0, [255, 255, 255], 1], [0.4, tint, 0.7], [1, tint, 0]], env(t, 0.1, 0.45)); }
}

/** La esfera que se abre desde el centro de la zona de captura. */
export function sphere(c: Ctx, cx: number, cy: number, t: number, side: Side, box: readonly [number, number, number, number]) {
  const color = TEAM[side]; const p = part(t, 0, 0.62); const r = 430 * easeInOut(p) + 1; const a = 1 - part(t, 0.62, 1);
  c.save(); c.beginPath(); c.rect(...box); c.clip(); c.globalCompositeOperation = 'source-over';
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, rgba(color, 0.42 * a)); g.addColorStop(0.8, rgba(color, 0.5 * a)); g.addColorStop(0.95, rgba([255, 255, 255], 0.62 * a)); g.addColorStop(1, rgba([255, 255, 255], 0));
  c.fillStyle = g; c.beginPath(); c.arc(cx, cy, r, 0, TAU); c.fill(); c.restore();
}

/** La mancha de luz que deja las Divine Veins: puntos, una mancha entera y las casillas. */
export function veins(c: Ctx, tiles: readonly (readonly [number, number])[], t: number, side: Side) {
  const mix = TEAM[side].map((v) => Math.round(lerp(v, 255, 0.62))); const grow = part(t, 0.12, 0.42); const a = Math.min(part(t, 0, 0.12), 1 - part(t, 0.55, 1));
  const size = lerp(16, 74, easeInOut(grow)); c.save(); c.globalCompositeOperation = 'source-over'; c.globalAlpha = a * 0.92;
  c.shadowColor = rgba(mix, 1); c.shadowBlur = 16; c.fillStyle = rgba(mix, 1); c.beginPath();
  for (const [x, y] of tiles) c.roundRect(x + 30 - size / 2, y + 30 - size / 2, size, size, lerp(8, 22, grow));
  c.fill(); c.restore();
}

/** Destello entre los dos que combaten, con el mapa a oscuras. */
export function clash(c: Ctx, x: number, y: number, t: number, box: readonly [number, number, number, number]) {
  const a = env(t, 0.3, 0.62); c.globalCompositeOperation = 'source-over'; c.fillStyle = `rgba(6,26,34,${0.68 * a})`; c.fillRect(...box);
  c.save(); c.beginPath(); c.rect(...box); c.clip(); c.globalCompositeOperation = 'lighter'; const p = part(t, 0.18, 0.7); const b = env(part(t, 0.15, 1), 0.3, 0.5);
  glow(c, x, y, lerp(20, 92, easeOut(p)), [[0, [255, 255, 255], 1], [0.22, [225, 252, 255], 0.95], [0.5, [80, 200, 255], 0.4], [1, [30, 120, 220], 0]], b);
  c.save(); c.translate(x, y); c.scale(1, 0.035); glow(c, 0, 0, lerp(80, 330, easeOut(p)), [[0, [255, 255, 255], 1], [0.5, [130, 225, 255], 0.8], [1, [60, 160, 255], 0]], b); c.restore(); c.restore();
}

// ── Cartel de turno ─────────────────────────────────────────────────────────────

const FONT = '"Segoe UI", system-ui, sans-serif';
function chain(c: Ctx, x0: number, x1: number, y: number, color: string, size: number, edge: string) {
  const step = size * 2; const n = Math.round((x1 - x0) / step); c.lineWidth = 1.6;
  for (let i = 0; i < n; i++) { const x = x0 + step * (i + 0.5); c.strokeStyle = edge; c.lineWidth = 3.4; diamond(c, x, y, size); c.stroke(); c.strokeStyle = color; c.lineWidth = 1.5; c.stroke(); }
}
const diamond = (c: Ctx, x: number, y: number, r: number) => { c.beginPath(); c.moveTo(x - r, y); c.lineTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.closePath(); };

export interface TurnText { readonly word: string; readonly turn: number; readonly of: number; readonly first: string; readonly side: Side }
/** Cartel de turno: el pergamino aparece, el número cae después y todo se desvanece. */
export function turnBanner(c: Ctx, t: number, text: TurnText, box: readonly [number, number, number, number]) {
  const a = env(t, 0.09, 0.9); const mid = 262; const h = 50; c.globalCompositeOperation = 'source-over';
  c.fillStyle = `rgba(12,8,16,${0.74 * a})`; c.fillRect(...box); c.globalAlpha = a;
  const open = lerp(0.72, 1, easeOut(part(t, 0, 0.1))) * lerp(1, 0.86, part(t, 0.91, 1));
  c.save(); c.translate(0, mid); c.scale(1, open);
  const g = c.createLinearGradient(0, 0, 480, 0); g.addColorStop(0, 'rgba(160,150,130,0.35)'); g.addColorStop(0.14, 'rgba(203,196,178,0.96)'); g.addColorStop(0.5, 'rgba(222,216,200,1)'); g.addColorStop(0.86, 'rgba(203,196,178,0.96)'); g.addColorStop(1, 'rgba(160,150,130,0.35)');
  c.fillStyle = g; c.fillRect(0, -h, 480, h * 2);
  const v = c.createLinearGradient(0, -h, 0, h); v.addColorStop(0, 'rgba(70,58,40,.55)'); v.addColorStop(0.16, 'rgba(70,58,40,0)'); v.addColorStop(0.84, 'rgba(70,58,40,0)'); v.addColorStop(1, 'rgba(70,58,40,.55)'); c.fillStyle = v; c.fillRect(0, -h, 480, h * 2);
  const slide = lerp(34, 0, easeOut(part(t, 0, 0.16)));
  c.strokeStyle = '#8d7a46'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -h); c.lineTo(480, -h); c.moveTo(0, h); c.lineTo(480, h); c.stroke();
  chain(c, -slide, 216 - slide, -h, '#e2d49c', 9, '#3f351f'); chain(c, 264 + slide, 480 + slide, h, '#e2d49c', 9, '#3f351f');
  c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  const write = (s: string, x: number, y: number, size: number, fill: string, stroke = '#4a4132', w = 5) => { c.font = `600 ${size}px Georgia, "Times New Roman", serif`; c.strokeStyle = stroke; c.lineWidth = w; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y); };
  write(text.word, 158, -6, 31, '#fff'); c.strokeStyle = '#3e3628'; c.lineWidth = 2.4; c.beginPath(); c.moveTo(252, -4); c.lineTo(384, -4); c.stroke();
  write(`${text.of}`, 318, 14, 21, '#fff');
  const p = part(t, 0.4, 0.5); if (p > 0) { c.save(); c.globalAlpha = a * p; c.translate(318, -23); const s = lerp(1.85, 1, easeOut(p)); c.scale(s, s); write(`${text.turn}`, 0, 0, 36, '#fff'); c.restore(); }
  c.globalAlpha = a * part(t, 0.08, 0.16); c.font = `700 14px ${FONT}`; c.strokeStyle = '#17323a'; c.lineWidth = 4; if (text.side === 'red') c.strokeStyle = '#4b1020'; c.strokeText(text.first, 240, 36); c.fillStyle = text.side === 'blue' ? '#6fe6f7' : '#ff8ba0'; c.fillText(text.first, 240, 36);
  c.restore(); c.globalAlpha = 1;
}

// ── En el suelo ──────────────────────────────────────────────────────────

/** Camino: rombo en la salida, franja con esquinas redondas y punta en la llegada. */
export function path(c: Ctx, points: readonly (readonly [number, number])[], a: number, arrow = true) {
  const mid = points.map(([x, y]) => [x + 30, y + 30] as const); const color = [105, 238, 255] as const; c.globalCompositeOperation = 'source-over';
  const [sx, sy] = mid[0]!; c.fillStyle = rgba(color, 0.92 * a); diamond(c, sx, sy, 9); c.fill(); for (const [dx, dy] of [[0, -13], [0, 13], [-13, 0], [13, 0]] as const) { diamond(c, sx + dx, sy + dy, 3); c.fill(); }
  if (mid.length < 2) return; const end = mid.at(-1)!; const prev = mid.at(-2)!; const [ux, uy] = [Math.sign(end[0] - prev[0]), Math.sign(end[1] - prev[1])];
  c.lineWidth = 15; c.lineJoin = 'round'; c.lineCap = 'butt'; c.strokeStyle = rgba(color, 0.6 * a); c.beginPath(); const first = mid[1]!; c.moveTo(sx + Math.sign(first[0] - sx) * 18, sy + Math.sign(first[1] - sy) * 18);
  for (let i = 1; i < mid.length; i++) { const [x, y] = mid[i]!; const n = mid[i + 1]; if (n) c.arcTo(x, y, n[0], n[1], 18); else c.lineTo(x - ux * 2, y - uy * 2); } c.stroke();
  if (arrow) { c.fillStyle = rgba(color, 0.95 * a); c.beginPath(); c.moveTo(end[0] + ux * 19, end[1] + uy * 19); c.lineTo(end[0] - ux * 3 - uy * 16, end[1] - uy * 3 - ux * 16); c.lineTo(end[0] - ux * 3 + uy * 16, end[1] - uy * 3 + ux * 16); c.fill(); }
}
/** Las cuatro esquinas alrededor de la casilla elegida; laten. */
export function brackets(c: Ctx, x: number, y: number, ms: number, a = 1) {
  const k = 2.5 * Math.sin(ms / 130); const [l, t, r, b] = [x + 3 - k, y + 3 - k, x + 57 + k, y + 57 + k]; c.globalCompositeOperation = 'source-over';
  for (const [w, color] of [[6, `rgba(30,120,160,${0.55 * a})`], [3, `rgba(235,253,255,${a})`]] as const) { c.lineWidth = w; c.strokeStyle = color; c.lineCap = 'round'; c.beginPath(); for (const [px, py, dx, dy] of [[l, t, 1, 1], [r, t, -1, 1], [l, b, 1, -1], [r, b, -1, -1]] as const) { c.moveTo(px + dx * 13, py); c.lineTo(px, py); c.lineTo(px, py + dy * 13); } c.stroke(); }
}
export const teamColor = (side: Side): readonly number[] => TEAM[side];
