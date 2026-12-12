// Painel · pixel: ferramentas de pixel art (ADR 0035).
// A cena é desenhada num buffer pequeno (a "arte"), pixel a pixel, e ampliada sem suavizar para o canvas.
// Aqui ficam só as ferramentas: buffer, cores, formas isométricas, letras e a luz da noite.
// Nada aqui sabe de agentes, eventos ou da planta.
'use strict';

// ================================================================== buffer
// k: pixels de arte por unidade lógica do desenho; escala: pixels do canvas por pixel de arte (sempre inteira)
const ARTE = { w: 1, h: 1, k: 1, escala: 1 };
const arteTela = document.createElement('canvas');
const arteCtx = arteTela.getContext('2d');
let arteImg = null, artePx = null, arteBase = null, arteMascara = null, arteNivel = null;
let alvoPx = null;           // onde os pixels caem: a cena do quadro (artePx) ou a camada guardada (arteBase)
let marcandoBoneco = false;  // pixels de personagem ganham mais luz à noite (destacam do cenário)
function prepararArte(w, h, k, escala) {
  Object.assign(ARTE, { w, h, k, escala });
  arteTela.width = w; arteTela.height = h;
  arteImg = arteCtx.createImageData(w, h);
  artePx = new Uint32Array(arteImg.data.buffer);
  arteBase = new Uint32Array(w * h);
  arteMascara = new Uint8Array(w * h);
  arteNivel = new Uint8Array(w * h);
  alvoPx = artePx;
}
// começa o quadro: a camada guardada vira a cena e ninguém está marcado
function comecarQuadroArte() { artePx.set(arteBase); arteMascara.fill(0); alvoPx = artePx; }
function entregarArte() { arteCtx.putImageData(arteImg, 0, 0); return arteTela; }

// ================================================================== cores
const CORES_PX = new Map();
function rgbDe(c) { // '#rrggbb', '#rgb', 'rgb(r,g,b)' ou 'hsl(h s% l%)' → [r, g, b]
  c = String(c).trim();
  let m;
  if (c[0] === '#') {
    let h = c.slice(1);
    if (h.length === 3) h = [...h].map(x => x + x).join('');
    const n = parseInt(h.slice(0, 6), 16);
    return Number.isNaN(n) ? [255, 0, 255] : [n >> 16, (n >> 8) & 255, n & 255];
  }
  if ((m = c.match(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/))) return [+m[1], +m[2], +m[3]].map(Math.round);
  if ((m = c.match(/hsl\(\s*([\d.]+)[\s,]+([\d.]+)%[\s,]+([\d.]+)%/))) {
    const h = (+m[1] % 360) / 360, s = +m[2] / 100, l = +m[3] / 100;
    if (!s) return [l, l, l].map(v => Math.round(v * 255));
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
    const f = t => { t = (t + 1) % 1; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
    return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map(v => Math.round(v * 255));
  }
  return [255, 0, 255];
}
const hexDe = ([r, g2, b]) => '#' + [r, g2, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
// cor do pixel (ABGR, como o ImageData guarda), com cache
function corPx(c) {
  if (typeof c === 'number') return c;
  let v = CORES_PX.get(c);
  if (v === undefined) { const [r, g2, b] = rgbDe(c); v = (255 << 24 | b << 16 | g2 << 8 | r) >>> 0; CORES_PX.set(c, v); }
  return v;
}
// clareia (f > 0) ou escurece (f < 0) uma cor
function tom(c, f) { return hexDe(rgbDe(c).map(v => (f >= 0 ? v + (255 - v) * f : v * (1 + f)))); }
// mistura a cor a com a cor b (f = 0 → a; f = 1 → b)
function misturar(a, b, f) { const x = rgbDe(a), y = rgbDe(b); return hexDe(x.map((v, i) => v + (y[i] - v) * f)); }

// ================================================================== pixels e formas
function px(x, y, c) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= ARTE.w || y >= ARTE.h) return;
  const i = y * ARTE.w + x;
  alvoPx[i] = corPx(c);
  if (alvoPx === artePx) arteMascara[i] = marcandoBoneco ? 1 : 0;
}
// mistura por cima (vidro, luz da sala, piso do incidente): a = 0 não muda, a = 1 pinta
function pxMisturar(x, y, rgb, a) {
  x = Math.floor(x); y = Math.floor(y);
  if (x < 0 || y < 0 || x >= ARTE.w || y >= ARTE.h || a <= 0) return;
  const i = y * ARTE.w + x, v = alvoPx[i];
  const r = v & 255, g2 = (v >> 8) & 255, b = (v >> 16) & 255;
  alvoPx[i] = (255 << 24 | Math.round(b + (rgb[2] - b) * a) << 16 | Math.round(g2 + (rgb[1] - g2) * a) << 8 | Math.round(r + (rgb[0] - r) * a)) >>> 0;
}
function ret(x, y, w, h, c) { const v = corPx(c); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) px(x + i, y + j, v); }
function linhaPx(x0, y0, x1, y1, c) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const v = corPx(c), dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let e = dx + dy;
  for (let n = 0; n < 4000; n++) {
    px(x0, y0, v);
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * e;
    if (e2 >= dy) { e += dy; x0 += sx; }
    if (e2 <= dx) { e += dx; y0 += sy; }
  }
}
// preenche um polígono linha a linha, sem antisserrilhado; com `mistura`, mistura em vez de pintar
function poliPx(pts, c, mistura = null) {
  let y0 = Infinity, y1 = -Infinity;
  for (const p of pts) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
  y0 = Math.max(0, Math.floor(y0)); y1 = Math.min(ARTE.h - 1, Math.ceil(y1));
  const v = mistura == null ? corPx(c) : null, rgb = mistura == null ? null : rgbDe(c), xs = [];
  for (let y = y0; y <= y1; y++) {
    const yc = y + 0.5; xs.length = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((a[1] <= yc && b[1] > yc) || (b[1] <= yc && a[1] > yc)) xs.push(a[0] + (yc - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const xa = Math.max(0, Math.round(xs[k])), xb = Math.min(ARTE.w, Math.round(xs[k + 1]));
      for (let x = xa; x < xb; x++) (v != null ? px(x, y, v) : pxMisturar(x, y, rgb, mistura));
    }
  }
}
// elipse cheia ou só o contorno (com tracejado que anda, para o destaque do agente)
function elipsePx(cx, cy, rx, ry, c, { contorno = false, traco = 0, desloca = 0, mistura = null } = {}) {
  const v = corPx(c), rgb = mistura == null ? null : rgbDe(c);
  if (!contorno) {
    for (let y = -ry; y <= ry; y++) {
      const w = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
      for (let x = -w; x <= w; x++) (rgb ? pxMisturar(cx + x, cy + y, rgb, mistura) : px(cx + x, cy + y, v));
    }
    return;
  }
  const n = Math.max(16, Math.round((rx + ry) * 3));
  let ant = null;
  for (let k = 0; k <= n; k++) {
    const ang = (k / n) * Math.PI * 2, x = Math.round(cx + Math.cos(ang) * rx), y = Math.round(cy + Math.sin(ang) * ry);
    if (traco && Math.floor((k + desloca) / traco) % 2) { ant = null; continue; }
    if (!ant || ant[0] !== x || ant[1] !== y) px(x, y, v);
    ant = [x, y];
  }
}

// ================================================================== projeção isométrica 2:1 em pixels de arte
// (x, y, z) da planta → pixel de arte. A mesma projeção do painel (P), só que já na grade de pixels.
let PROJ_OX = 0, PROJ_OY = 0;
function definirProjecao(ox, oy) { PROJ_OX = ox; PROJ_OY = oy; }
const pa = (x, y, z = 0) => [Math.round((PROJ_OX + x - y) * ARTE.k), Math.round((PROJ_OY + (x + y) / 2 - z) * ARTE.k)];
const CONTORNO = '#17121D';
// caixa isométrica: topo claro, face da frente-esquerda (+y) média, face da frente-direita (+x) escura e contorno de 1 pixel
function caixaPx(x0, y0, x1, y1, h, c, z = 0, { contorno = CONTORNO, topo = null, frente = null, lado = null } = {}) {
  const T = [pa(x0, y0, z + h), pa(x1, y0, z + h), pa(x1, y1, z + h), pa(x0, y1, z + h)];
  const E = [pa(x0, y1, z), pa(x1, y1, z), T[2], T[3]];
  const D = [pa(x1, y0, z), pa(x1, y1, z), T[2], T[1]];
  if (h > 0) { poliPx(E, frente || tom(c, -0.14)); poliPx(D, lado || tom(c, -0.32)); }
  poliPx(T, topo || tom(c, 0.1));
  if (contorno) {
    const L = (a, b, k) => linhaPx(a[0], a[1], b[0], b[1], k);
    L(T[0], T[1], contorno); L(T[0], T[3], contorno);
    if (h > 0) { L(T[1], D[0], contorno); L(T[3], E[0], contorno); L(E[0], E[1], contorno); L(D[0], D[1], contorno); L(T[2], E[1], tom(c, 0.22)); }
    else { L(T[1], T[2], contorno); L(T[3], T[2], contorno); }
    L(T[3], T[2], tom(c, 0.3)); L(T[2], T[1], tom(c, 0.18));
  }
}
// plano numa parede: a do fundo fica em y = yParede; a da esquerda, em x = 0
function naParedeFundo(u0, u1, z0, z1, c, yParede, mistura = null) { poliPx([pa(u0, yParede, z0), pa(u1, yParede, z0), pa(u1, yParede, z1), pa(u0, yParede, z1)], c, mistura); }
function naParedeEsq(v0, v1, z0, z1, c, mistura = null) { poliPx([pa(0, v0, z0), pa(0, v1, z0), pa(0, v1, z1), pa(0, v0, z1)], c, mistura); }
// retângulo no piso (tapete, luz da sala), pintado ou misturado
function noPiso(x0, y0, x1, y1, c, mistura = null, z = 0) { poliPx([pa(x0, y0, z), pa(x1, y0, z), pa(x1, y1, z), pa(x0, y1, z)], c, mistura); }

// ================================================================== letras de 3 x 5 (placas pequenas: elevador, tela do incidente)
const LETRAS_PX = {
  A: ['.#.', '#.#', '###', '#.#', '#.#'], B: ['##.', '#.#', '##.', '#.#', '##.'], C: ['.##', '#..', '#..', '#..', '.##'],
  D: ['##.', '#.#', '#.#', '#.#', '##.'], E: ['###', '#..', '##.', '#..', '###'], F: ['###', '#..', '##.', '#..', '#..'],
  G: ['.##', '#..', '#.#', '#.#', '.##'], H: ['#.#', '#.#', '###', '#.#', '#.#'], I: ['###', '.#.', '.#.', '.#.', '###'],
  J: ['..#', '..#', '..#', '#.#', '.#.'], K: ['#.#', '#.#', '##.', '#.#', '#.#'], L: ['#..', '#..', '#..', '#..', '###'],
  M: ['#.#', '###', '###', '#.#', '#.#'], N: ['##.', '#.#', '#.#', '#.#', '#.#'], O: ['.#.', '#.#', '#.#', '#.#', '.#.'],
  P: ['##.', '#.#', '##.', '#..', '#..'], Q: ['.#.', '#.#', '#.#', '##.', '.##'], R: ['##.', '#.#', '##.', '#.#', '#.#'],
  S: ['.##', '#..', '.#.', '..#', '##.'], T: ['###', '.#.', '.#.', '.#.', '.#.'], U: ['#.#', '#.#', '#.#', '#.#', '###'],
  V: ['#.#', '#.#', '#.#', '#.#', '.#.'], W: ['#.#', '#.#', '###', '###', '#.#'], X: ['#.#', '#.#', '.#.', '#.#', '#.#'],
  Y: ['#.#', '#.#', '.#.', '.#.', '.#.'], Z: ['###', '..#', '.#.', '#..', '###'],
  0: ['###', '#.#', '#.#', '#.#', '###'], 1: ['.#.', '##.', '.#.', '.#.', '###'], 2: ['##.', '..#', '.#.', '#..', '###'],
  3: ['##.', '..#', '.#.', '..#', '##.'], 4: ['#.#', '#.#', '###', '..#', '..#'], 5: ['###', '#..', '##.', '..#', '##.'],
  6: ['.##', '#..', '###', '#.#', '###'], 7: ['###', '..#', '.#.', '.#.', '.#.'], 8: ['###', '#.#', '###', '#.#', '###'],
  9: ['###', '#.#', '###', '..#', '##.'],
  ' ': ['...', '...', '...', '...', '...'], '·': ['...', '...', '.#.', '...', '...'], '-': ['...', '...', '###', '...', '...'],
  '/': ['..#', '..#', '.#.', '#..', '#..'], ':': ['...', '.#.', '...', '.#.', '...'], '.': ['...', '...', '...', '...', '.#.'],
  '!': ['.#.', '.#.', '.#.', '...', '.#.'], '#': ['#.#', '###', '#.#', '###', '#.#'], '?': ['##.', '..#', '.#.', '...', '.#.'],
};
// cada letra vira uma linha de 15 caracteres (5 linhas de 3)
for (const [k, v] of Object.entries(LETRAS_PX)) LETRAS_PX[k] = v.join('');
// acentos (decomposição NFD): agudo, grave, circunflexo, til e cedilha
const ACENTOS_PX = { '́': [[2, -2], [1, -1]], '̀': [[0, -2], [1, -1]], '̂': [[1, -2], [0, -1], [2, -1]], '̃': [[0, -1], [1, -2], [2, -1]], '̧': [[1, 5], [2, 6]] };
function letrasPx(texto, x, y, c) {
  const v = corPx(c);
  let cx = Math.round(x);
  for (const ch of String(texto).toUpperCase().normalize('NFD')) {
    if (ACENTOS_PX[ch]) { for (const [dx, dy] of ACENTOS_PX[ch]) px(cx - 4 + dx, y + dy, v); continue; }
    const glifo = LETRAS_PX[ch] || LETRAS_PX['?'];
    for (let k = 0; k < 15; k++) if (glifo[k] === '#') px(cx + (k % 3), y + Math.floor(k / 3), v);
    cx += 4;
  }
  return cx - Math.round(x);
}
const larguraLetrasPx = texto => [...String(texto).toUpperCase().normalize('NFD')].filter(ch => !ACENTOS_PX[ch]).length * 4 - 1;

// ================================================================== luz da noite: escuro azulado + poças de luz com pontilhado (Bayer 4 x 4)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const NIVEIS_LUZ = 6;
// fontes: [{ x, y, r, i, k }] em pixels de arte (k achata a poça na vertical, como no piso isométrico);
// vinheta(x, y) → 0..1 escurece as bordas
function montarLuz(fontes, ambiente, vinheta) {
  const { w, h } = ARTE;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let v = ambiente;
    for (const L of fontes) {
      const dx = (x - L.x) / L.r, dy = (y - L.y) / (L.r * L.k);
      const d = dx * dx + dy * dy;
      if (d < 1) v += L.i * (1 - d);
    }
    v *= vinheta(x, y);
    const n = Math.floor(v * NIVEIS_LUZ + BAYER[(x & 3) + (y & 3) * 4] / 16 - 0.5);
    arteNivel[y * w + x] = n < 0 ? 0 : n >= NIVEIS_LUZ ? NIVEIS_LUZ - 1 : n;
  }
}
// tintas por nível: do escuro da noite (nível 0) à luz quente das luminárias (último nível)
function tintasDaLuz(noite, quente) {
  return Array.from({ length: NIVEIS_LUZ }, (_, k) => noite.map((v, i) => v + (quente[i] - v) * (k / (NIVEIS_LUZ - 1))));
}
// aplica a luz guardada e as luzes que mudam a cada quadro (monitor de quem trabalha, forja, giroflex)
// dinamicas: [{ x, y, r, k, rgb, forca }] em pixels de arte; somam cor, com pontilhado
function iluminarArte(tintas, dinamicas = []) {
  const d = arteImg.data, n = ARTE.w * ARTE.h, minBoneco = NIVEIS_LUZ - 2;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const nv = arteMascara[i] && arteNivel[i] < minBoneco ? minBoneco : arteNivel[i];
    const t = tintas[nv];
    d[j] = d[j] * t[0]; d[j + 1] = d[j + 1] * t[1]; d[j + 2] = d[j + 2] * t[2]; // Uint8ClampedArray limita sozinho
  }
  for (const L of dinamicas) {
    const x0 = Math.max(0, Math.floor(L.x - L.r)), x1 = Math.min(ARTE.w - 1, Math.ceil(L.x + L.r));
    const ry = L.r * (L.k || 0.6), y0 = Math.max(0, Math.floor(L.y - ry)), y1 = Math.min(ARTE.h - 1, Math.ceil(L.y + ry));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const dx = (x - L.x) / L.r, dy = (y - L.y) / ry, dd = dx * dx + dy * dy;
      if (dd >= 1) continue;
      const f = L.forca * (1 - dd), q = Math.floor(f * 4 + BAYER[(x & 3) + (y & 3) * 4] / 16) / 4;
      if (q <= 0) continue;
      const j = (y * ARTE.w + x) * 4;
      d[j] += L.rgb[0] * q; d[j + 1] += L.rgb[1] * q; d[j + 2] += L.rgb[2] * q;
    }
  }
}
