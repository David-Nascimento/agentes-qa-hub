// Painel · desenho: o escritório em pixel art isométrico (ADR 0035): paredes, piso, salas, mesas,
// estações e a luz da noite. A lógica continua na planta de 640 × 400 (mesas, estações, rotas);
// aqui ela vira pixels. O texto (etiquetas, placas, balões) fica nítido, por cima da arte.
'use strict';

const cv = $('coworking');
let g = cv.getContext('2d');
const LW = 1020, LH = 620;           // tamanho lógico do desenho (etiquetas, balões e cliques usam este)
const OX = 420, OY = 84;              // onde fica a origem da planta
const PAREDE_Y = 60, ALTURA_PAREDE = 96;
const ARTE_LARGURA = 480;             // largura aproximada da arte em pixels (a ampliação na tela é sempre inteira)
let S = 1;                            // pixels do canvas por unidade lógica
let assinaturaTamanho = '', chaveCamada = '';
const disponivelNaTela = () => Math.max(320, Math.floor((cv.parentElement?.clientWidth || 1100) * (window.devicePixelRatio || 1)));
function dimensionar() {
  const dpr = window.devicePixelRatio || 1, disponivel = disponivelNaTela();
  // cada pixel de arte vira um quadrado de pixels iguais: escala inteira e arte com ~480 pixels de largura
  let escala = Math.max(1, Math.round(disponivel / ARTE_LARGURA));
  while (escala > 1 && disponivel / escala < 380) escala--;
  const w = Math.floor(disponivel / escala), h = Math.round(w * LH / LW);
  cv.width = w * escala; cv.height = h * escala;
  cv.style.width = `${cv.width / dpr}px`; cv.style.height = `${cv.height / dpr}px`;
  S = cv.width / LW;
  prepararArte(w, h, w / LW, escala);
  definirProjecao(OX, OY);
  chaveCamada = '';
  assinaturaTamanho = `${disponivel}|${dpr}`;
}
const precisaDimensionar = () => `${disponivelNaTela()}|${window.devicePixelRatio || 1}` !== assinaturaTamanho;
window.addEventListener('resize', dimensionar);
dimensionar();

// (x, y, z) da planta → unidade lógica (texto por cima da arte)
const P = (x, y, z = 0) => [OX + (x - y), OY + (x + y) / 2 - z];
// pixel de arte → unidade lógica
const logico = ([x, y]) => [x / ARTE.k, y / ARTE.k];
const FONTE = 'Inter, "Segoe UI", system-ui, sans-serif';
function rr(x, y, w, h, r, fill, stroke, lw = 1) {
  g.beginPath(); g.roundRect(x, y, w, h, r);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
function circ(x, y, r, fill, stroke, lw = 1) {
  g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
function escrever(s, x, y, cor, tam = 10, peso = 600, alin = 'center', base = 'middle') {
  g.fillStyle = cor; g.font = `${peso} ${tam}px ${FONTE}`; g.textAlign = alin; g.textBaseline = base; g.fillText(s, x, y);
}
const larguraTexto = (s, tam, peso = 600) => { g.font = `${peso} ${tam}px ${FONTE}`; return g.measureText(s).width; };

// ---------- cada andar tem um ambiente (cores pensadas para a luz da noite, que escurece tudo)
const TEMAS = [
  { nome: 'Coworking', fundo: '#0B0B10', chao: 'tabuas', piso: '#6E4B30', tabua: '#4A301E', parede: '#2E2A3C', paredeEsq: '#262233', listra: '#363146', rodape: '#463D55', tapete: '#2E3148', mesa: '#9A7650', cadeira: '#2E3858', divisoria: '#3E3950', vidro: '#B4D2EE', lounge: '#30365A', luz: '255,182,104', noite: [0.55, 0.57, 0.78], quente: [1.08, 0.99, 0.86], placaFundo: '#2A2420', placaTexto: '#F5C76B' },
  { nome: 'Laboratório', fundo: '#07090D', chao: 'placas', piso: '#454C56', tabua: '#30363E', parede: '#232A33', paredeEsq: '#1E242C', listra: '#2A323C', rodape: '#2DD4BF', tapete: '#1C3B3A', mesa: '#6A7686', cadeira: '#0F766E', divisoria: '#323A46', vidro: '#A8ECFF', lounge: '#1C3B3A', luz: '120,220,255', noite: [0.46, 0.52, 0.66], quente: [0.92, 1.03, 1.08], placaFundo: '#0F172A', placaTexto: '#5EEAD4' },
  { nome: 'Terraço', fundo: '#070B14', chao: 'deck', piso: '#82623F', tabua: '#5A4330', parede: '#212A3C', paredeEsq: '#1C2435', listra: '#283249', rodape: '#5A4834', tapete: '#2F4A35', mesa: '#9A7A58', cadeira: '#7A2E1A', divisoria: '#4E4236', vidro: '#BCD8F2', lounge: '#2F4A35', luz: '255,200,140', noite: [0.52, 0.53, 0.72], quente: [1.08, 0.99, 0.86], placaFundo: '#3A2A1A', placaTexto: '#FFD58A' },
];
// o andar das equipes (titulares com subagentes, ADR 0039) tem ambiente próprio: ateliê, em tons de violeta
const TEMA_EQUIPES = { nome: 'Equipes', fundo: '#0A0910', chao: 'tabuas', piso: '#76583C', tabua: '#523A26', parede: '#33263F', paredeEsq: '#2A1F35', listra: '#3B2D48', rodape: '#C9A24A', tapete: '#3A2C4A', mesa: '#A9825A', cadeira: '#5B3A7A', divisoria: '#45385A', vidro: '#D8C8F2', lounge: '#3A2C4A', luz: '255,196,120', noite: [0.55, 0.52, 0.78], quente: [1.08, 0.98, 0.88], placaFundo: '#2A1F35', placaTexto: '#E9C46A' };
const tema = piso => (piso === pisoDasEquipes() ? TEMA_EQUIPES : TEMAS[piso % TEMAS.length]);
const nomeAndar = piso => `${piso === 0 ? 'Térreo' : `${piso}º andar`} · ${tema(piso).nome}`;
const TINTAS = new Map();
const tintasDoTema = T => { if (!TINTAS.has(T.nome)) TINTAS.set(T.nome, tintasDaLuz(T.noite, T.quente)); return TINTAS.get(T.nome); };
// semente fixa: o mesmo andar sai sempre igual (tábuas, prédios da janela, livros)
function sorteador(semente) { let s = (semente % 2147483646) + 1; return () => ((s = (s * 16807) % 2147483647) / 2147483647); }

// ================================================================== camada guardada: o que não muda no quadro
// paredes, piso, tapetes das salas, janelas, quadros e estantes (encostadas: ninguém passa atrás) e a luz das luminárias
function ceu() { // cor da janela pela hora do dia
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (h < 5.5 || h > 19) return { nome: 'noite', cima: '#141B33', baixo: '#2A3558', noite: true };
  if (h < 7 || h > 17.5) return { nome: 'tarde', cima: '#E89A74', baixo: '#F7D9B8', noite: false };
  return { nome: 'dia', cima: '#7FBCE8', baixo: '#CFE8F8', noite: false };
}
function paredes(T) {
  naParedeFundo(0, 640, 0, ALTURA_PAREDE, T.parede, PAREDE_Y);
  naParedeEsq(PAREDE_Y, 400, 0, ALTURA_PAREDE, T.paredeEsq);
  // listras do papel de parede
  for (let u = 6; u < 640; u += 12) { const a = pa(u, PAREDE_Y, 5), b = pa(u, PAREDE_Y, ALTURA_PAREDE - 3); linhaPx(a[0], a[1], b[0], b[1], T.listra); }
  for (let v = PAREDE_Y + 6; v < 400; v += 12) { const a = pa(0, v, 5), b = pa(0, v, ALTURA_PAREDE - 3); linhaPx(a[0], a[1], b[0], b[1], tom(T.listra, -0.12)); }
  // rodapé, moldura de cima e a quina
  naParedeFundo(0, 640, 0, 4, T.rodape, PAREDE_Y); naParedeEsq(PAREDE_Y, 400, 0, 4, tom(T.rodape, -0.2));
  const L = (a, b, c) => linhaPx(a[0], a[1], b[0], b[1], c);
  L(pa(0, PAREDE_Y, ALTURA_PAREDE), pa(640, PAREDE_Y, ALTURA_PAREDE), tom(T.parede, 0.4));
  L(pa(0, PAREDE_Y, ALTURA_PAREDE), pa(0, 400, ALTURA_PAREDE), tom(T.parede, 0.3));
  L(pa(0, PAREDE_Y, 0), pa(0, PAREDE_Y, ALTURA_PAREDE), tom(T.paredeEsq, -0.35));
}
function chaoDoAndar(T, piso) {
  noPiso(0, PAREDE_Y, 640, 400, T.piso);
  const rnd = sorteador(7 + piso * 101);
  const L = (a, b, c) => linhaPx(a[0], a[1], b[0], b[1], c);
  if (T.chao === 'placas') { // placas de vinil com rejunte
    for (let x = 0; x < 640; x += 32) for (let y = PAREDE_Y; y < 400; y += 32) noPiso(x + 1, y + 1, Math.min(640, x + 32) - 1, Math.min(400, y + 32) - 1, tom(T.piso, (rnd() - 0.5) * 0.08));
    return;
  }
  const largura = T.chao === 'deck' ? 12 : 16; // tábuas do assoalho (ou do deck), com emendas desencontradas
  for (let y = PAREDE_Y; y < 400; y += largura) {
    let x = -rnd() * 60;
    while (x < 640) {
      const comp = 44 + rnd() * 56;
      noPiso(Math.max(0, x), y, Math.min(640, x + comp), Math.min(400, y + largura), tom(T.piso, (rnd() - 0.5) * 0.14));
      if (x + comp < 640 && x + comp > 0) L(pa(x + comp, y), pa(x + comp, Math.min(400, y + largura)), T.tabua);
      x += comp;
    }
    L(pa(0, y), pa(640, y), T.tabua);
  }
}
// tapete de cada sala na cor do agente (mais escura), do lounge e o piso da sala de incidente
function tapetes(piso, T) {
  for (const n of ORDEM) {
    const m = MESAS[n]; if (m.piso !== piso) continue;
    const { x0, x1, y0, y1 } = m.sala, base = misturar(T.tapete, AGENTES[n].cor, 0.3);
    noPiso(x0 + 3, y0 + 3, x1 - 3, y1 - 3, tom(base, -0.25));
    for (let x = x0 + 5; x < x1 - 5; x += 10) for (let y = y0 + 5; y < y1 - 5; y += 10) {
      const par = (Math.round((x - x0) / 10) + Math.round((y - y0) / 10)) % 2;
      noPiso(x, y, Math.min(x + 10, x1 - 5), Math.min(y + 10, y1 - 5), tom(base, par ? 0.05 : -0.04));
    }
  }
  // lounge: tapete listrado
  noPiso(442, 340, 634, 398, tom(T.lounge, -0.2));
  for (let y = 344; y < 394; y += 8) noPiso(446, y, 630, y + 4, y % 16 ? T.lounge : tom(T.lounge, 0.12));
  if (piso === 0) { // sala de incidente: piso de placas claras
    const { x0, y0, x1, y1 } = SALA;
    for (let x = x0; x < x1; x += 14) for (let y = y0; y < y1; y += 14) noPiso(x, y, Math.min(x + 14, x1), Math.min(y + 14, y1), ((x - x0) / 14 + (y - y0) / 14) % 2 ? '#56657A' : '#4C5A6E');
  }
}
function janela(v0, v1) {
  const c = ceu(), rnd = sorteador(v0 * 31 + 7);
  naParedeEsq(v0 - 2, v1 + 2, 20, 80, '#D8D4E6');
  naParedeEsq(v0 - 3, v1 + 3, 18, 20, '#9E98B4'); // peitoril
  // céu em faixas (pixel art não tem degradê)
  for (let k = 0; k < 4; k++) naParedeEsq(v0, v1, 24 + k * 13, 37 + k * 13, misturar(c.baixo, c.cima, k / 3));
  // prédios lá fora e, à noite, janelas acesas
  for (let v = v0; v < v1;) {
    const larg = 7 + Math.floor(rnd() * 10), alt = 10 + Math.floor(rnd() * 26), fim = Math.min(v1, v + larg - 1);
    naParedeEsq(v, fim, 24, 24 + alt, c.noite ? (rnd() < 0.5 ? '#141A2E' : '#1B2239') : (rnd() < 0.5 ? '#8FA6BC' : '#A3B6C9'));
    if (c.noite) for (let z = 27; z < 22 + alt; z += 5) for (let u = v + 2; u < fim - 1; u += 4) if (rnd() < 0.3) { const p = pa(0, u, z); px(p[0], p[1], rnd() < 0.5 ? '#F6D27A' : '#FFE9B0'); }
    v += larg;
  }
  if (c.noite) { const p = pa(0, v1 - 12, 70); ret(p[0] - 1, p[1] - 1, 3, 3, '#F4EFE3'); px(p[0] + 1, p[1] - 1, '#2A3558'); }
  else { const p = pa(0, v0 + 18, 66); ret(p[0], p[1], 6, 2, '#FFFFFF'); ret(p[0] + 2, p[1] - 1, 3, 1, '#FFFFFF'); }
  // caixilho
  const meio = (v0 + v1) / 2;
  naParedeEsq(meio - 1, meio + 1, 24, 76, '#D8D4E6'); naParedeEsq(v0, v1, 49, 51, '#D8D4E6');
}
function quadroNaParede(lado, u, estilo) {
  const plano = (a, b, z0, z1, c) => (lado === 'fundo' ? naParedeFundo(a, b, z0, z1, c, PAREDE_Y) : naParedeEsq(a, b, z0, z1, c));
  const ponto = (w, z) => (lado === 'fundo' ? pa(w, PAREDE_Y, z) : pa(0, w, z));
  plano(u, u + 34, 38, 62, '#C9A24A'); plano(u + 2, u + 32, 40, 60, ['#E9E2D4', '#1E2A44', '#F2EEE6'][estilo]);
  if (estilo === 0) { // montanhas e sol
    for (let w = u + 3; w < u + 32; w++) { const alto = 44 + Math.round(8 - Math.abs(((w - u) % 16) - 8)); for (let z = 41; z < alto; z += 1) { const p = ponto(w, z); px(p[0], p[1], z > alto - 3 ? '#9FC0A8' : '#6F9A7E'); } }
    const s = ponto(u + 24, 55); ret(s[0] - 1, s[1] - 1, 3, 3, '#E8A33D');
  } else if (estilo === 1) { // ondas
    ['#3FA7D6', '#5B4BB7', '#E5484D'].forEach((c, k) => { for (let w = u + 3; w < u + 32; w++) { const p = ponto(w, 54 - k * 5 + Math.round(Math.sin((w - u) / 3) * 1.5)); px(p[0], p[1], c); } });
  } else { // blocos de cor
    plano(u + 4, u + 14, 50, 58, '#E5484D'); plano(u + 16, u + 29, 42, 58, '#2563A8'); plano(u + 4, u + 14, 42, 48, '#F2C14E');
  }
}
// mural de cortiça com post-its no fundo
function muralDePostits(u0, u1) {
  naParedeFundo(u0, u1, 40, 72, '#8A6A44', PAREDE_Y); naParedeFundo(u0 + 2, u1 - 2, 42, 70, '#B88A58', PAREDE_Y);
  const cores = ['#F6D36B', '#F39BC2', '#9BE1A8', '#8FC7F2', '#F6D36B', '#F2A766'];
  cores.forEach((c, k) => {
    const u = u0 + 5 + (k % 3) * 17, z = k < 3 ? 56 : 45;
    naParedeFundo(u, u + 10, z, z + 9, c, PAREDE_Y);
    const p = pa(u + 5, PAREDE_Y, z + 8); px(p[0], p[1], '#C0392B');
  });
}
// estante encostada na parede: as do fundo mostram a face +y; as da parede esquerda, a face +x
const LIVROS = ['#B3403A', '#2563A8', '#E9B52F', '#2F7A4F', '#7A3E9D', '#C2542D', '#D9D2C5'];
function estante(e, k) {
  const alto = 46, deFrente = (e.x1 - e.x0) > (e.y1 - e.y0);
  caixaPx(e.x0, e.y0, e.x1, e.y1, alto, '#5E3C22');
  const rnd = sorteador(k * 97 + 13);
  for (let pr = 0; pr < 3; pr++) {
    const z = 4 + pr * 14;
    const comp = deFrente ? e.x1 - e.x0 : e.y1 - e.y0;
    for (let w = 2; w < comp - 2; w += 2.2) {
      if (rnd() < 0.12) continue;
      const cor = LIVROS[Math.floor(rnd() * LIVROS.length)], hl = 7 + Math.floor(rnd() * 4);
      const a = deFrente ? pa(e.x0 + w, e.y1, z) : pa(e.x1, e.y0 + w, z), b = deFrente ? pa(e.x0 + w, e.y1, z + hl) : pa(e.x1, e.y0 + w, z + hl);
      linhaPx(a[0], a[1], b[0], b[1], cor);
    }
    const a = deFrente ? pa(e.x0, e.y1, z - 1) : pa(e.x1, e.y0, z - 1), b = deFrente ? pa(e.x1, e.y1, z - 1) : pa(e.x1, e.y1, z - 1);
    linhaPx(a[0], a[1], b[0], b[1], '#3A2414');
  }
}
// poças de luz das luminárias, do centro de cada sala e do lounge (em pixels de arte)
function luzes(piso) {
  const l = luminarias(piso).map(p => ({ ...p, r: 70, f: 0.3 }));
  for (const n of ORDEM) { const m = MESAS[n]; if (m.piso === piso) l.push({ x: m.cx, y: m.topo + 20, r: 60, f: 0.26 }); }
  if (piso === 0) l.push({ x: 540, y: 372, r: 80, f: 0.28 }, { x: 600, y: 110, r: 60, f: 0.2 }, { x: 540, y: 285, r: 70, f: 0.22 });
  else l.push({ x: 540, y: 372, r: 80, f: 0.28 }, { x: 515, y: 242, r: 70, f: 0.25 });
  return l;
}
// escurece as bordas da cena (cantos longe da luz)
function vinheta() {
  const { w, h } = ARTE;
  return (x, y) => { const dx = (x - w / 2) / (w * 0.62), dy = (y - h / 2) / (h * 0.7), d = Math.sqrt(dx * dx + dy * dy); return d < 0.55 ? 1 : Math.max(0.45, 1 - (d - 0.55) * 1.3); };
}
function desenharCamada(piso) {
  const T = tema(piso);
  alvoPx = arteBase;
  arteBase.fill(corPx(T.fundo));
  paredes(T);
  chaoDoAndar(T, piso);
  tapetes(piso, T);
  janela(110, 210); janela(240, 340);
  quadroNaParede('esq', 352, 0); quadroNaParede('fundo', 494, 1); if (piso > 0) quadroNaParede('esq', 66, 2);
  muralDePostits(250, 312);
  ESTANTES.forEach((e, k) => estante(e, k));
  alvoPx = artePx;
  const fontes = luzes(piso).map(l => { const [x, y] = pa(l.x, l.y, 0); return { x, y, r: l.r * ARTE.k * 1.25, i: l.f * 2.9, k: 0.55 }; });
  montarLuz(fontes, 0.22, vinheta());
}
function prepararCamada(piso) {
  const c = ceu();
  const chave = `${piso}|${ORDEM.map(n => `${n}:${AGENTES[n].cor}`).join()}|${ARTE.w}x${ARTE.h}|${c.nome}`;
  if (chave !== chaveCamada) { desenharCamada(piso); chaveCamada = chave; }
}

// ================================================================== na parede, a cada quadro
function telaoArgos(t) {
  const u0 = 18, u1 = 134;
  naParedeFundo(u0, u1, 28, 80, '#2A2433', PAREDE_Y); naParedeFundo(u0 + 3, u1 - 3, 31, 77, '#0E1220', PAREDE_Y);
  naParedeFundo(u0 + 3, u1 - 3, 72, 77, '#5B3A8A', PAREDE_Y); // faixa do título (o nome fica numa etiqueta nítida)
  const pipes = monitor?.pipelines || [];
  if (!pipes.length) { const z = 36 + Math.floor(t / 120) % 34; naParedeFundo(u0 + 4, u1 - 4, z, z + 1, '#2E3A55', PAREDE_Y); return; }
  pipes.slice(0, 5).forEach((p, i) => {
    const z = 64 - i * 7;
    const falhou = /FAILURE|UNSTABLE|ABORTED|failure|timed_out/.test(p.resultado || '');
    const cor = p.rodando ? (Math.floor(t / 300) % 2 ? '#FFD54A' : '#8A6100') : falhou ? '#F87171' : p.numero ? '#6EE7A0' : '#64748B';
    naParedeFundo(u0 + 7, u0 + 11, z, z + 4, cor, PAREDE_Y);
    const larg = 30 + Math.round(((p.sucesso ?? 60) / 100) * 60);
    naParedeFundo(u0 + 15, u0 + 15 + Math.min(larg, u1 - u0 - 22), z + 1, z + 3, '#3B4A66', PAREDE_Y);
  });
}
// quadro de luzes da esteira (ADR 0035): as 5 etapas da story em foco, uma luz para cada; o detalhe fica no quadro da esteira, por cima
function quadroDeLuzes(t) {
  const f = fluxoVisivel(), u0 = 146, u1 = 238;
  naParedeFundo(u0, u1, 36, 78, '#CFC7E3', PAREDE_Y); naParedeFundo(u0 + 2, u1 - 2, 38, 76, '#F4F1FA', PAREDE_Y);
  naParedeFundo(u0 + 2, u1 - 2, 70, 76, '#5B4BB7', PAREDE_Y);
  if (f.story && f.cor) naParedeFundo(u0 + 2, u0 + 5, 38, 70, f.cor, PAREDE_Y);
  const gg = gargalo(f);
  for (let i = 0; i < 5; i++) {
    const u = u0 + 12 + i * 16, e = f.story ? estadoDaEtapa(f, i) : 'falta';
    const cor = { erro: '#E5484D', bloqueada: '#E8A33D', instavel: '#F2C45A', feita: '#2F9E6B', agora: Math.floor(t / 400) % 2 ? '#F5C542' : '#C9961F', falta: '#CFCAD9' }[e];
    naParedeFundo(u, u + 9, 50, 62, tom(cor, -0.35), PAREDE_Y); naParedeFundo(u + 1, u + 8, 51, 61, cor, PAREDE_Y);
    naParedeFundo(u + 2, u + 4, 58, 60, tom(cor, 0.45), PAREDE_Y); // brilho da lâmpada
    if (i < 4) naParedeFundo(u + 9, u + 16, 55, 57, f.story && (e === 'feita') ? '#2F9E6B' : '#CFCAD9', PAREDE_Y); // fio entre as luzes
    if (gg && gg.n === i + 1) naParedeFundo(u, u + 9, 45, 47, '#E8A33D', PAREDE_Y);
  }
}
function relogio(u) {
  const c = pa(u, PAREDE_Y, 76), d = new Date();
  elipsePx(c[0], c[1], 4, 4, '#2A2433'); elipsePx(c[0], c[1], 3, 3, '#F4F1FA');
  const ponteiro = (ang, comp, cor) => { for (let r = 0; r <= comp; r += 0.5) px(Math.round(c[0] + Math.sin(ang) * r), Math.round(c[1] - Math.cos(ang) * r), cor); };
  ponteiro(((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, 1.6, '#2A2433');
  ponteiro(d.getMinutes() / 60 * Math.PI * 2, 2.6, '#2A2433');
  px(c[0], c[1], '#E5484D');
}
function elevador(piso, t) {
  const aberta = performance.now() < (portaAte[piso] || 0), u0 = 590, u1 = 626;
  naParedeFundo(u0 - 2, u1 + 2, 0, 76, '#B9B3C9', PAREDE_Y);
  naParedeFundo(u0, u1, 0, 72, aberta ? '#15121C' : '#DCD7E8', PAREDE_Y);
  if (!aberta) naParedeFundo((u0 + u1) / 2 - 0.6, (u0 + u1) / 2 + 0.6, 0, 72, '#9E98B4', PAREDE_Y);
  naParedeFundo(u0 + 8, u1 - 8, 80, 90, '#2A2433', PAREDE_Y);
  const p = pa((u0 + u1) / 2, PAREDE_Y, 88);
  letrasPx(piso === 0 ? 'T' : String(piso), p[0] - 1, p[1], '#6EE7A0');
}
function naParedeAgora(piso, t) {
  if (piso === 0 && tem('Argos')) telaoArgos(t);
  if (piso === 0) quadroDeLuzes(t);
  relogio(330);
  elevador(piso, t);
}

// ================================================================== sala de incidente (térreo): vidro, mesa, tela com o erro e o giroflex
const SALA = { x0: 462, y0: 240, x1: 616, y1: 330 };
function vidroPx(pts, T, forca = 0.16) {
  poliPx(pts, T.vidro, forca);
  linhaPx(pts[2][0], pts[2][1], pts[3][0], pts[3][1], tom(T.vidro, -0.15));
}
function pisoDoIncidente(t) {
  const ativo = !!incidente;
  const { x0, y0, x1, y1 } = SALA;
  if (ativo) noPiso(x0, y0, x1, y1, '#E5484D', 0.16 + 0.1 * Math.sin(t / 260));
  const c = ativo ? '#FF6B6B' : '#7F9BB8', L = (a, b) => linhaPx(a[0], a[1], b[0], b[1], c);
  L(pa(x0, y1), pa(x1, y1)); L(pa(x1, y0), pa(x1, y1));
}
function salaFundo(t) { // paredes de trás da sala (antes de quem está dentro)
  const h = 58, { x0, y0, x1 } = SALA, T = tema(0), ativo = !!incidente;
  vidroPx([pa(x0, y0, 0), pa(584, y0, 0), pa(584, y0, h), pa(x0, y0, h)], T, 0.14);
  vidroPx([pa(584, y0, h - 12), pa(x1, y0, h - 12), pa(x1, y0, h), pa(584, y0, h)], T, 0.14); // porta do lado do Jenkins
  // tela na parede de vidro: ERRO piscando enquanto o incidente está aberto
  naParedeFundo(x0 + 78, x0 + 140, 14, 44, '#1B1F2A', y0);
  naParedeFundo(x0 + 80, x0 + 138, 16, 42, ativo ? '#2A1215' : '#0F1A16', y0);
  // texto reto numa tela inclinada: cada linha centrada no ponto da tela daquela altura (a tela desce 2 px por linha)
  const [cx, cy] = pa(x0 + 109, y0, 29);
  const linha = (txt, dy, cor) => letrasPx(txt, cx + dy * 2 - Math.floor(larguraLetrasPx(txt) / 2), cy + dy, cor);
  if (ativo) {
    if (Math.floor(t / 500) % 2) linha('ERRO', -6, '#F87171');
    if (incidente.etapa) linha(`${incidente.etapa}/5`, 2, '#F4F1FA');
  } else linha('OK', -2, '#4ADE80');
  // giroflex: vermelho girando enquanto houver incidente
  const b = pa(x1, y0, h + 4);
  ret(b[0] - 1, b[1] - 1, 3, 2, ativo ? (Math.floor(t / 200) % 2 ? '#FF5A5F' : '#B91C1C') : '#9CA3AF');
  ret(b[0] - 1, b[1] + 1, 3, 1, '#2A2433');
}
function salaMoveis(t) {
  const objs = [], { x0, y0, x1, y1 } = SALA, T = tema(0);
  objs.push([(x0 + x1) / 2 + 280, () => caixaPx(486, 262, 572, 288, 16, '#ECE6DA')]);
  for (const [cx, cy] of [[500, 252], [540, 252], [500, 296], [540, 296]]) objs.push([cx + cy - 4, () => cadeiraSimples(cx, cy, '#4B4660')]);
  // vidro da frente e da direita: por cima de quem está dentro
  objs.push([x1 + y1 + 10, () => {
    vidroPx([pa(x1, y0, 0), pa(x1, y1, 0), pa(x1, y1, 58), pa(x1, y0, 58)], T, 0.12);
    vidroPx([pa(x0, y1, 0), pa(x1, y1, 0), pa(x1, y1, 22), pa(x0, y1, 22)], T, 0.12);
    vidroPx([pa(x0, y0, 0), pa(x0, 282, 0), pa(x0, 282, 58), pa(x0, y0, 58)], T, 0.12); // lateral com a porta aberta embaixo
  }]);
  return objs;
}
function placaDaSala() { // nítida, por cima da mesa de reunião
  const ativo = !!incidente;
  const txt = ativo ? 'INCIDENTE · EM USO' : 'SALA DE INCIDENTE · LIVRE';
  const [cx, cy] = P(529, 275, 86);
  const w = larguraTexto(txt, 8, 800) + 18;
  const [, my] = P(529, 275, 16);
  g.strokeStyle = ativo ? 'rgba(229,72,77,.7)' : 'rgba(47,158,107,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy + 8); g.lineTo(cx, my); g.stroke();
  rr(cx - w / 2, cy - 9, w, 18, 9, ativo ? '#E5484D' : '#2F9E6B', 'rgba(255,255,255,.35)', 0.8);
  escrever(txt, cx, cy, '#FFFFFF', 8, 800);
}

// ================================================================== estações e móveis (térreo e lounges)
const naEstacao = (estacao, so = null) => Object.values(atores).some(a => a.local === estacao && !a.caminho.length && (!so || estado[a.nome].situacao === so));
function quiosqueJira(t) {
  caixaPx(488, 68, 512, 84, 30, '#2563A8');
  const tela = [pa(491, 84, 12), pa(509, 84, 12), pa(509, 84, 27), pa(491, 84, 27)];
  poliPx(tela, '#0B2540');
  for (let k = 0; k < 3; k++) { const a = pa(493, 84, 23 - k * 4), b = pa(500 + k * 3, 84, 23 - k * 4); linhaPx(a[0], a[1], b[0], b[1], '#BFE3F2'); }
  if (naEstacao('jira')) { const z = 13 + (Math.floor(t / 60) % 13); const a = pa(491, 84, z), b = pa(509, 84, z); linhaPx(a[0], a[1], b[0], b[1], '#6EE7A0'); }
}
function arquivoZephyr(t) {
  caixaPx(548, 66, 580, 88, 40, '#B9C3CE');
  const brilha = performance.now() < zephyrBrilho;
  for (let k = 0; k < 3; k++) {
    const z0 = 4 + k * 12;
    poliPx([pa(551, 88, z0), pa(577, 88, z0), pa(577, 88, z0 + 10), pa(551, 88, z0 + 10)], k === 2 && brilha ? '#B6F2C9' : '#93A0AF');
    const a = pa(560, 88, z0 + 6), b = pa(568, 88, z0 + 6); linhaPx(a[0], a[1], b[0], b[1], '#E5E9EE');
  }
  poliPx([pa(548, 88, 37), pa(580, 88, 37), pa(580, 88, 40), pa(548, 88, 40)], '#2F9E6B');
}
const jenkinsRodando = () => naEstacao('jenkins', 'trabalhando') || Object.values(fluxos).some(o => !o.fim && o.etapa === 4);
function rackJenkins(t) {
  const rodando = jenkinsRodando();
  caixaPx(592, 172, 624, 202, 70, '#3A3F4C');
  for (let k = 0; k < 6; k++) {
    const z0 = 6 + k * 10;
    poliPx([pa(595, 202, z0), pa(621, 202, z0), pa(621, 202, z0 + 8), pa(595, 202, z0 + 8)], '#22262F');
    for (let l = 0; l < 4; l++) {
      const aceso = rodando ? (Math.floor(t / 110) + k * 3 + l * 5) % 4 === 0 : (Math.floor(t / 900) + k + l) % 9 === 0;
      const p = pa(598 + l * 4, 202, z0 + 4); px(p[0], p[1], aceso ? '#6EE7A0' : '#29453A');
    }
  }
  const b = fluxo && fluxo.build;
  poliPx([pa(600, 202, 64), pa(616, 202, 64), pa(616, 202, 67), pa(600, 202, 67)], b ? (b.fail > 0 || b.resultado === 'FAILURE' ? '#F87171' : '#6EE7A0') : '#4B5563');
  poliPx([pa(592, 202, 68), pa(624, 202, 68), pa(624, 202, 70), pa(592, 202, 70)], '#C2542D');
  // forja acesa enquanto o build roda: faíscas (o brilho entra na luz do quadro)
  if (rodando) for (let k = 0; k < 7; k++) {
    const fase = ((t / 700) + k / 7) % 1, f = pa(592, 210, 8);
    px(f[0] + Math.round(Math.sin(k * 7.3) * 9 * fase), f[1] - 3 - Math.round(fase * 16), fase < 0.5 ? '#FFD27A' : '#FF8A4C');
  }
}
function bebedouro(t) {
  caixaPx(440, 66, 454, 80, 26, '#E5ECF3');
  caixaPx(443, 69, 451, 77, 10, '#7FC6EF', 26);
  if (naEstacao('agua')) { const p = pa(447, 73, 30 + (Math.floor(t / 90) % 6)); px(p[0], p[1], '#FFFFFF'); }
}
function sofa(cor = '#3A3F63') {
  caixaPx(448, 352, 514, 366, 10, cor);
  caixaPx(448, 348, 514, 354, 22, tom(cor, 0.12));
  caixaPx(444, 348, 450, 366, 15, tom(cor, 0.12));
  for (const x of [470, 492]) { const a = pa(x, 356, 10), b = pa(x, 366, 10); linhaPx(a[0], a[1], b[0], b[1], tom(cor, -0.25)); }
}
function cafe(t) {
  caixaPx(566, 352, 628, 378, 24, '#7A5236');
  caixaPx(576, 356, 592, 368, 18, '#2A2433', 24);
  const luz = pa(584, 368, 34); px(luz[0], luz[1], Math.floor(t / 600) % 2 ? '#EF4444' : '#7F1D1D');
  const xi = pa(584, 362, 30);
  ret(xi[0] - 1, xi[1] + 3, 2, 2, '#FFFFFF');
  if (naEstacao('pausa:0') || naEstacao('pausa2:0') || naEstacao('cafe')) for (let k = 0; k < 3; k++) {
    const f = ((t / 900) + k / 3) % 1;
    px(xi[0] + Math.round(Math.sin(f * 6 + k) * 1.5), xi[1] + 1 - Math.round(f * 9), '#E9E6F2');
  }
  const c = pa(610, 360, 24); ret(c[0] - 2, c[1] - 3, 2, 3, '#FFFFFF'); ret(c[0] + 2, c[1] - 3, 2, 3, '#F5C542');
}
function planta(x, y, t, alto = 1) {
  caixaPx(x - 6, y - 6, x + 6, y + 6, 12, '#B8643A');
  const [cx, cy] = pa(x, y, 12), rnd = sorteador(x * 13 + y), F = ['#2F6E38', '#3F8F4A', '#5FAF6E'];
  const h = Math.round(12 * alto), r = Math.round(5 * alto), b = Math.round(Math.sin(t / 900 + x));
  for (let j = 0; j < h; j++) {
    const larg = Math.round(r * Math.sin(((j + 1) / (h + 1)) * Math.PI)) + 1, des = j > h / 2 ? b : 0;
    for (let i = -larg; i <= larg; i++) if (rnd() < 0.82) px(cx + i + des, cy - j, F[Math.floor(rnd() * 3)]);
    px(cx - larg - 1 + des, cy - j, CONTORNO); px(cx + larg + 1 + des, cy - j, CONTORNO);
  }
}
function pingPong(t) {
  caixaPx(474, 232, 478, 252, 12, '#2A2A33'); caixaPx(552, 232, 556, 252, 12, '#2A2A33');
  caixaPx(470, 228, 560, 256, 2, '#2F7A4F', 12);
  const L = (a, b, c) => linhaPx(a[0], a[1], b[0], b[1], c);
  L(pa(515, 228, 14), pa(515, 256, 14), '#FFFFFF'); L(pa(515, 228, 17), pa(515, 256, 17), '#E5E9EE');
  L(pa(472, 242, 14), pa(558, 242, 14), '#9FD8B0');
  const f = (t / 900) % 2, p = f < 1 ? f : 2 - f;
  const sombra = pa(478 + p * 74, 242, 14); px(sombra[0], sombra[1], '#1F5434');
  const bola = pa(478 + p * 74, 242, 14 + Math.sin(p * Math.PI) * 18); ret(bola[0], bola[1] - 1, 2, 2, '#FFFFFF');
}
function puffs() {
  [[456, 358, '#F59E0B'], [482, 364, '#8B5CF6'], [508, 358, '#EC4899']].forEach(([x, y, c]) => {
    const [cx, cy] = pa(x, y, 4);
    elipsePx(cx, cy, 5, 3, tom(c, -0.3)); elipsePx(cx, cy - 1, 4, 2, c); px(cx - 2, cy - 2, tom(c, 0.4));
  });
}
function maquinaLanches(t) {
  caixaPx(446, 120, 470, 140, 48, '#14B8A6');
  poliPx([pa(449, 140, 16), pa(467, 140, 16), pa(467, 140, 44), pa(449, 140, 44)], '#0D2B33');
  const cores = ['#F59E0B', '#EF4444', '#8B5CF6', '#22C55E', '#3B82F6'];
  for (let l = 0; l < 4; l++) for (let c = 0; c < 4; c++) { const p = pa(451 + c * 4, 140, 40 - l * 6); px(p[0], p[1], cores[(l * 4 + c) % cores.length]); }
  poliPx([pa(449, 140, 6), pa(467, 140, 6), pa(467, 140, 11), pa(449, 140, 11)], '#0B1F25');
}
// luminária de pé nos corredores: haste e cúpula acesa (a poça de luz está na luz guardada)
function luminaria(x, y, T, t) {
  caixaPx(x - 3, y - 3, x + 3, y + 3, 2, '#26232E');
  const [bx, by] = pa(x, y, 2), [tx, ty] = pa(x, y, 44);
  for (let yy = ty; yy < by; yy++) { px(bx, yy, '#8C8AA0'); px(bx + 1, yy, '#5D5A70'); }
  const luz = `rgb(${T.luz})`;
  for (let j = 0; j < 5; j++) for (let i = -2 - (j >> 1); i <= 3 + (j >> 1); i++) px(tx + i, ty - 5 + j, j === 0 ? tom(luz, 0.6) : i > j / 2 ? tom(luz, -0.15) : tom(luz, 0.35));
  for (let i = -4; i <= 5; i++) px(tx + i, ty, tom(luz, -0.35));
}
// cadeira simples (sala de reunião)
function cadeiraSimples(x, y, c) {
  caixaPx(x - 6, y - 4, x + 6, y + 4, 2, c, 7);
  caixaPx(x - 6, y - 5, x + 6, y - 3, 10, tom(c, 0.1), 9);
  caixaPx(x - 1, y - 1, x + 1, y + 1, 7, '#2A2A33');
}

// ================================================================== salas dos agentes (ADR 0021): divisórias baixas com vidro, porta na frente
const NOME_SALA = { Zeus: 'ORQUESTRADOR', Atena: 'CENÁRIOS', Hermes: 'INTEGRAÇÕES', Hefesto: 'OFICINA', Argos: 'VIGIA', 'Têmis': 'SUPERVISÃO', 'Íris': 'CAMADAS', 'Mnemósine': 'MEMÓRIA', Jano: 'PORTARIA', 'Héstia': 'RECEPÇÃO', Eco: 'AVISOS', 'Cairós': 'QUADRO', Talos: 'REGRESSÕES' };
const nomeSala = n => NOME_SALA[n] || n.toUpperCase();
function trechosDivisoria(m) { // cada parede em pedaços curtos, para a ordem de desenho funcionar com quem passa
  const { x0, x1, y0, y1, porta } = m.sala, t = [];
  const corta = (ax, ay, bx, by) => { const d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(d / 16)); for (let k = 0; k < n; k++) t.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n, ax + (bx - ax) * (k + 1) / n, ay + (by - ay) * (k + 1) / n]); };
  corta(x0, y0, x1, y0); corta(x0, y0, x0, y1); corta(x1, y0, x1, y1); corta(x0, y1, porta[0], y1); corta(porta[1], y1, x1, y1);
  return t;
}
function divisoria([ax, ay, bx, by], T) {
  const h = 7, v = 15; // base sólida e vidro em cima
  const ex = ax === bx ? 1 : 0, ey = ay === by ? 1 : 0;
  caixaPx(Math.min(ax, bx) - ex, Math.min(ay, by) - ey, Math.max(ax, bx) + ex, Math.max(ay, by) + ey, h, T.divisoria);
  const vidro = [pa(ax, ay, h), pa(bx, by, h), pa(bx, by, h + v), pa(ax, ay, h + v)];
  poliPx(vidro, T.vidro, 0.11);
  // reflexo em parte dos vidros (não em todos, para não virar padrão)
  if (Math.round(ax * 7 + ay * 13) % 3 === 0) {
    const Lp = (u, z) => pa(ax + (bx - ax) * u, ay + (by - ay) * u, z);
    const a = Lp(0.25, h + 3), b = Lp(0.45, h + v - 3);
    poliPx([a, [a[0] + 1, a[1]], [b[0] + 1, b[1]], b], T.vidro, 0.25);
  }
  linhaPx(vidro[2][0], vidro[2][1], vidro[3][0], vidro[3][1], misturar(T.vidro, T.divisoria, 0.55));
}
// mobília miúda de cada sala: planta no canto de trás e estante baixa do outro lado (também são obstáculos do A*)
function decoracaoDaSala(nome, t) {
  const m = MESAS[nome], { x0, x1, y0 } = m.sala, h = hash(nome);
  return [
    [x0 + 7 + y0 + 7, () => plantaPequena(x0 + 7, y0 + 7, t, h)],
    [x1 - 10 + y0 + 5, () => estanteBaixa(x1 - 16, y0 + 2, x1 - 3, y0 + 9, h)],
  ];
}
function plantaPequena(x, y, t, h) {
  caixaPx(x - 4, y - 4, x + 4, y + 4, 8, ['#B8643A', '#8E6B4E', '#6B7A8C'][h % 3]);
  const [cx, cy] = pa(x, y, 8), F = ['#2F6E38', '#3F8F4A', '#5FAF6E'], rnd = sorteador(h % 997 + 5);
  const b = Math.round(Math.sin(t / 1100 + h));
  for (let j = 0; j < 9; j++) {
    const larg = Math.round(3.5 * Math.sin(((j + 1) / 10) * Math.PI)) + 1, des = j > 5 ? b : 0;
    for (let i = -larg; i <= larg; i++) if (rnd() < 0.8) px(cx + i + des, cy - j, F[Math.floor(rnd() * 3)]);
  }
}
function estanteBaixa(x0, y0, x1, y1, h) {
  caixaPx(x0, y0, x1, y1, 20, '#6B4426');
  const rnd = sorteador(h % 991 + 3);
  for (const z of [3, 11]) {
    for (let w = 1.5; w < x1 - x0 - 1; w += 2) {
      if (rnd() < 0.15) continue;
      const a = pa(x0 + w, y1, z), b = pa(x0 + w, y1, z + 5 + Math.floor(rnd() * 2));
      linhaPx(a[0], a[1], b[0], b[1], LIVROS[Math.floor(rnd() * LIVROS.length)]);
    }
  }
}
function ocupacao(m, piso) {
  const { x0, x1, y0, y1 } = m.sala;
  return Object.values(atores).filter(a => a.piso === piso && !a.oculto && a.x > x0 && a.x < x1 && a.y > y0 && a.y < y1).length;
}
// etiquetas nítidas (texto por cima da arte)
function etiquetaSala(nome, m, piso) {
  const s = estado[nome], n = ocupacao(m, piso);
  const cor = s.situacao === 'trabalhando' ? '#5FD39B' : s.situacao === 'erro' ? '#FF6B6B' : n ? '#F5C76B' : '#6B6670';
  const txt = `${nomeSala(nome)} ${n}/1`;
  const [x, y] = P(m.sala.x0 + 4, m.sala.y0, 50); // acima das cabeças de quem está sentado
  const w = larguraTexto(txt, 8.5, 800) + 20;
  rr(x - 2, y - 9, w, 17, 4, 'rgba(14,14,18,.8)');
  circ(x + 6, y - 0.5, 2.6, cor);
  escrever(txt, x + 12, y, '#E8E2D8', 8.5, 800, 'left');
}
function etiquetaArea(txt, x, y, z = 26, tam = 8.5) {
  const [sx, sy] = P(x, y, z);
  const w = larguraTexto(txt, tam, 800) + 12;
  rr(sx - w / 2, sy - tam - 0.5, w, tam * 2, 4, 'rgba(14,14,18,.74)');
  escrever(txt, sx, sy, '#CFC8BD', tam, 800);
}
// plaquinha com o nome na frente da mesa
function plaquinha(nome) {
  const m = MESAS[nome], a = AGENTES[nome];
  const [x, y] = P(m.cx, m.topo + 32, 3);
  const w = larguraTexto(curto(nome, 12), 7, 700) + 12;
  rr(x - w / 2, y - 6, w, 12, 3, 'rgba(17,18,26,.82)');
  g.fillStyle = a.cor; g.fillRect(x - w / 2, y - 6, 2.5, 12);
  escrever(curto(nome, 12), x + 1, y + 0.5, '#E8E2D8', 7, 700);
}
function placaDoAndar(piso) {
  const T = tema(piso), s = nomeAndar(piso).toUpperCase();
  const [x, y] = P(420, PAREDE_Y, 84);
  const w = larguraTexto(s, 7.5, 800) + 18;
  rr(x - w / 2, y - 8, w, 16, 8, T.placaFundo, 'rgba(255,255,255,.12)');
  escrever(s, x, y + 0.5, T.placaTexto, 7.5, 800);
}
function etiquetasDoAndar(piso) {
  placaDoAndar(piso);
  if (piso === 0) {
    etiquetaArea('JIRA', 500, 76, 40, 6.5); etiquetaArea('ZEPHYR', 564, 77, 50, 6.5); etiquetaArea('JENKINS', 608, 187, 80, 6.5);
    if (tem('Argos')) etiquetaArea('ARGOS', 76, PAREDE_Y, 86, 6.5);
  }
  etiquetaArea('LOUNGE', 480, 372, 36);
  etiquetaArea('CAFÉ', 597, 378, 30, 6.5);
}

// ================================================================== a sala de cada agente: luz, rastro do mensageiro e destaque
// mesa acesa ou apagada (ADR 0021): quem trabalha tem a sala com luz na cor dele; quem está ocioso, a sala na penumbra
function luzDaSala(nome, t) {
  const m = MESAS[nome], s = estado[nome], a = atores[nome];
  const naMesa = a.local === `mesa:${nome}` && !a.caminho.length;
  const { x0, x1, y0, y1 } = m.sala;
  if (s.situacao === 'trabalhando' && naMesa) noPiso(x0 + 3, y0 + 3, x1 - 3, y1 - 3, AGENTES[nome].cor, 0.12 + 0.05 * Math.sin(t / 420));
  else if (s.situacao === 'ocioso' || dormindo(nome) || !naMesa) noPiso(x0 + 3, y0 + 3, x1 - 3, y1 - 3, '#04030A', 0.3);
}
// rastro do mensageiro: o caminho que ele ainda vai fazer, tracejado no chão
function rastro(a, t) {
  if (!a.caminho.length || a.oculto) return;
  const cor = AGENTES[a.nome]?.cor || '#FFFFFF';
  const pts = [{ x: a.x, y: a.y }, ...a.caminho];
  let dist = -t / 40;
  for (let k = 1; k < pts.length; k++) {
    const A = pts[k - 1], B = pts[k], d = Math.hypot(B.x - A.x, B.y - A.y);
    for (let s = 0; s < d; s += 2) {
      if (Math.floor((dist + s) / 6) % 2 === 0) { const p = pa(A.x + (B.x - A.x) * s / d, A.y + (B.y - A.y) * s / d, 0); px(p[0], p[1], cor); }
    }
    dist += d;
  }
  const fim = pts[pts.length - 1], [fx, fy] = pa(fim.x, fim.y, 0), r = 4 + (Math.floor(t / 300) % 2);
  elipsePx(fx, fy, r, Math.max(1, Math.round(r / 2)), cor, { contorno: true });
}
// quem trabalha ilumina a própria mesa (luz do quadro, na cor do agente)
function brilhoDoMonitor(m, cor) {
  const [x, y] = pa(m.cx - m.larg / 2 + 12, m.topo + 16, 22);
  return { x, y, r: 20, k: 0.7, rgb: rgbDe(cor).map(v => v * 0.55 + 60), forca: 0.55 };
}
// o agente do cartão aberto: um anel tracejado na cor dele, nos pés
function destaque(a, t) {
  if (a.oculto) return;
  const [x, y] = pa(a.x, a.y, 0), r = 8 + (Math.floor(t / 400) % 2);
  elipsePx(x, y, r, Math.round(r / 2), AGENTES[a.nome].cor, { contorno: true, traco: 3, desloca: Math.floor(t / 120) });
}
// luzes do quadro: monitor de quem trabalha, forja do Jenkins e giroflex do incidente
function luzesDoQuadro(piso, t, daqui) {
  const l = [];
  for (const n of daqui) if (estado[n].situacao === 'trabalhando' && atores[n].local === `mesa:${n}`) l.push(brilhoDoMonitor(MESAS[n], AGENTES[n].cor));
  for (const [n, m] of Object.entries(SUB_MESAS)) if (m.piso === piso && estado[n].situacao === 'trabalhando') l.push(brilhoDoMonitor({ cx: m.cx, larg: m.larg, topo: m.sy - 10 }, SUBAGENTES[n].cor));
  if (piso === 0 && jenkinsRodando()) { const [x, y] = pa(592, 210, 8); l.push({ x, y, r: 26, k: 0.6, rgb: [255, 138, 76], forca: 0.55 + 0.1 * Math.sin(t / 90) }); }
  if (piso === 0 && incidente) {
    const ang = t / 260, [bx, by] = pa(SALA.x1, SALA.y0, 62);
    l.push({ x: bx + Math.cos(ang) * 18, y: by + 14 + Math.sin(ang) * 9, r: 22, k: 0.6, rgb: [255, 60, 60], forca: 0.5 });
  }
  return l;
}

// ================================================================== mesas
function cadeiraDe(nome) {
  const m = MESAS[nome], T = tema(m.piso), c = T.cadeira, cx = m.cx, y = m.topo;
  caixaPx(cx - 7, y + 5, cx + 7, y + 15, 1, '#1E1E26');            // base com rodinhas
  caixaPx(cx - 1, y + 9, cx + 1, y + 11, 9, '#2A2A33', 1);         // coluna
  caixaPx(cx - 8, y + 4, cx + 8, y + 14, 3, c, 10);                // assento
  caixaPx(cx - 8, y + 1, cx + 8, y + 4, 18, tom(c, 0.08), 12);     // encosto
}
function mesaDe(nome, t) {
  const m = MESAS[nome], a = AGENTES[nome], s = estado[nome], at = atores[nome], T = tema(m.piso), L = m.larg;
  const presente = at.local === `mesa:${nome}` && !at.caminho.length;
  const trabalhando = presente && s.situacao === 'trabalhando';
  const x0 = m.cx - L / 2, x1 = m.cx + L / 2, y0 = m.topo + 16, y1 = m.topo + 32;
  caixaPx(x0 + 1, y0 + 1, x0 + 4, y1 - 1, 13, tom(T.mesa, -0.25));     // lateral esquerda
  caixaPx(x1 - 4, y0 + 1, x1 - 1, y1 - 1, 13, tom(T.mesa, -0.25));     // lateral direita
  caixaPx(x0 + 2, y1 - 4, x1 - 2, y1 - 2, 12, tom(T.mesa, -0.15), 1);  // painel da frente (esconde as pernas de quem senta)
  caixaPx(x0, y0, x1, y1, 3, T.mesa, 13);                              // tampo
  notebook(x0 + 5, y0 + 3, a, s, trabalhando, t);
  objetoDaMesa(a.extra, x1 - 11, y0 + 8, t);
  caneca(m.cx + 9, y0 + 9, a.cor, trabalhando, t);
  if (hash(nome) % 2 === 0) vasinho(m.cx - 6, y0 + 6, t);
}
// notebook aberto para quem senta: quem olha vê a tampa (com a bolinha na cor do agente) e a luz da tela por cima
function notebook(x, y, a, s, trabalhando, t) {
  caixaPx(x, y, x + 14, y + 8, 1, '#C9CED8', 16);
  const tampa = s.situacao === 'erro' ? '#E5484D' : '#3A3546';
  caixaPx(x, y + 7, x + 14, y + 8, 11, tampa, 17);
  const logo = pa(x + 7, y + 8, 22); px(logo[0], logo[1], a.cor); px(logo[0] + 1, logo[1], a.cor);
  if (trabalhando) { const p = pa(x, y + 7, 28), q = pa(x + 14, y + 7, 28); linhaPx(p[0], p[1] - 1, q[0], q[1] - 1, Math.floor(t / 200) % 3 ? '#BFE3F2' : '#FFFFFF'); }
}
function caneca(x, y, cor, quente, t) {
  const [cx, cy] = pa(x, y, 16);
  ret(cx - 1, cy - 3, 3, 3, cor); px(cx + 2, cy - 2, cor); ret(cx - 1, cy - 3, 3, 1, '#3B2618');
  if (quente) for (let k = 0; k < 2; k++) { const f = ((t / 1100) + k / 2) % 1; px(cx + Math.round(Math.sin(f * 7 + k)), cy - 4 - Math.round(f * 6), '#E9E6F2'); }
}
function vasinho(x, y, t) {
  const [cx, cy] = pa(x, y, 16), b = Math.floor(t / 1500 + x) % 2;
  ret(cx - 1, cy - 2, 3, 2, '#B8643A');
  px(cx - 1, cy - 3, '#3F8F4A'); px(cx + 1, cy - 3, '#5FAF6E'); px(cx + b - 0, cy - 4, '#3F8F4A'); px(cx, cy - 5, '#5FAF6E');
}
// o objeto de cada um na mesa (desenhado reto, em pixels, no ponto da mesa)
function objetoDaMesa(extra, x, y, t) {
  const [cx, cy] = pa(x, y, 16);
  const R = (dx, dy, w, h, c) => ret(cx + dx, cy + dy, w, h, c), Q = (dx, dy, c) => px(cx + dx, cy + dy, c);
  switch (extra) {
    case 'atena': R(-3, -2, 6, 1, '#B3403A'); R(-2, -3, 5, 1, '#2563A8'); R(-3, -4, 6, 1, '#E9B52F'); Q(-3, -3, CONTORNO); break; // livros
    case 'hermes': R(-3, -3, 6, 3, '#F4F2EA'); Q(-2, -3, '#9AA7B8'); Q(-1, -2, '#9AA7B8'); Q(0, -2, '#9AA7B8'); Q(1, -3, '#9AA7B8'); Q(0, -1, '#E5484D'); break; // envelopes
    case 'hefesto': R(-3, -2, 6, 2, '#4B4F58'); Q(-4, -2, '#4B4F58'); R(1, -6, 1, 4, '#8B5A2B'); R(0, -7, 3, 1, '#9AA1AD'); break; // bigorna e martelo
    case 'zeus': R(0, -6, 1, 6, '#2A2433'); R(-2, -8, 5, 2, Math.floor(t / 500) % 2 ? '#FFE680' : '#E9B52F'); break; // luminária do raio
    case 'argos': {
      const cores = (monitor?.pipelines || []).slice(0, 3).map(p => (/FAILURE|UNSTABLE|failure/.test(p.resultado || '') ? '#F87171' : p.rodando ? '#FFD54A' : '#6EE7A0'));
      for (let i = 0; i < 3; i++) { R(-5 + i * 4, -4, 3, 3, '#2A2433'); Q(-4 + i * 4, -3, cores[i] || (Math.floor(t / 700 + i) % 3 ? '#29453A' : '#6EE7A0')); }
      break;
    }
    case 'mnemosine': R(-3, -3, 6, 3, '#8E6B4E'); Q(-2, -4, '#FFF7E0'); Q(0, -5, '#F6D7E4'); Q(2, -4, '#D6E9F8'); break; // fichário de memórias
    case 'hestia': R(-1, -2, 3, 2, '#8A5A2B'); Q(0, -3, Math.floor(t / 150) % 2 ? '#FFB13B' : '#FF8A2A'); Q(0, -4, '#FFE08A'); break; // chama
    case 'cairos': { // mini quadro com um cartão passando para "em teste"
      R(-4, -5, 8, 4, '#F4EFE3'); Q(-2, -4, '#F2C14E'); Q(0, -4, '#3FA7D6'); Q(2, -4, '#2F9E6B');
      Q(-3 + (Math.floor(t / 900) % 3) * 2, -2, '#E5484D'); break;
    }
    case 'eco': { // megafone; ondas logo depois de um aviso
      R(-3, -3, 4, 2, '#E9E4D8'); Q(1, -4, '#E9E4D8'); Q(1, -1, '#E9E4D8'); Q(-4, -3, '#3E8E7E');
      if ((estado.Eco?.badgeAte || 0) > agora() && Math.floor(t / 200) % 2) { Q(3, -4, '#6EE7B7'); Q(3, -2, '#6EE7B7'); Q(4, -3, '#6EE7B7'); }
      break;
    }
    case 'jano': Q(-2, -3, '#C9A24A'); Q(-3, -2, '#C9A24A'); Q(-1, -2, '#C9A24A'); Q(-2, -1, '#C9A24A'); R(0, -2, 4, 1, '#C9A24A'); R(0, -3, 4, 1, '#B7B2C4'); break; // chaves
    case 'iris': Q(-2, -3, '#CFE8F8'); R(-3, -2, 3, 2, '#CFE8F8'); ['#E4572E', '#F2C14E', '#2F9E6B', '#3FA7D6'].forEach((c, k) => R(0, -4 + k, 4, 1, c)); break; // prisma
    case 'temis': { // balança: pende quando há incidente ou revisão bloqueada
      const pende = incidente || fluxo?.revisao === 'bloqueada' ? 1 : 0;
      R(0, -6, 1, 6, '#B8901F'); R(-3, -5 + pende, 3, 1, '#E9C95C'); R(1, -5 - pende, 3, 1, '#E9C95C');
      break;
    }
    default: R(-1, -3, 2, 3, '#FFFFFF'); Q(2, -4, '#5FAF6E'); Q(3, -3, '#3F8F4A');
  }
}

// ================================================================== mesas menores dos subagentes (ADR 0039)
// a fileira fica na frente da sala do titular, sobre um tapete na cor dele; quem trabalha acende a própria mesa
function tapeteDaEquipe(titular) {
  const subs = EQUIPES[titular].map(n => SUB_MESAS[n]).filter(Boolean);
  if (!subs.length) return;
  const x0 = Math.min(...subs.map(m => m.cx - m.larg / 2)) - 8, x1 = Math.max(...subs.map(m => m.cx + m.larg / 2)) + 8;
  const y0 = subs[0].sy - 14, y1 = subs[0].sy + 22;
  noPiso(x0, y0, x1, y1, misturar(TEMA_EQUIPES.tapete, AGENTES[titular]?.cor || '#888', 0.35));
  noPiso(x0 + 3, y0 + 3, x1 - 3, y1 - 3, misturar(TEMA_EQUIPES.tapete, AGENTES[titular]?.cor || '#888', 0.5), 0.35);
}
function luzDoSubagente(nome, t) {
  const m = SUB_MESAS[nome], s = estado[nome];
  if (s.situacao === 'trabalhando') noPiso(m.cx - m.larg / 2 - 2, m.sy - 10, m.cx + m.larg / 2 + 2, m.sy + 18, SUBAGENTES[nome].cor, 0.16 + 0.05 * Math.sin(t / 420));
}
function cadeiraSub(nome) {
  const m = SUB_MESAS[nome], c = TEMA_EQUIPES.cadeira, y = m.sy - 10;
  caixaPx(m.cx - 5, y + 5, m.cx + 5, y + 12, 1, '#1E1E26');
  caixaPx(m.cx - 6, y + 4, m.cx + 6, y + 12, 3, c, 8);
  caixaPx(m.cx - 6, y + 2, m.cx + 6, y + 4, 14, tom(c, 0.08), 9);
}
function mesaSub(nome, t) {
  const m = SUB_MESAS[nome], d = SUBAGENTES[nome], s = estado[nome], T = TEMA_EQUIPES;
  const x0 = m.cx - m.larg / 2, x1 = m.cx + m.larg / 2, y0 = m.sy + 6, y1 = m.sy + 16;
  caixaPx(x0 + 1, y0 + 1, x0 + 3, y1 - 1, 11, tom(T.mesa, -0.25));
  caixaPx(x1 - 3, y0 + 1, x1 - 1, y1 - 1, 11, tom(T.mesa, -0.25));
  caixaPx(x0 + 2, y1 - 3, x1 - 2, y1 - 1, 10, tom(T.mesa, -0.15), 1);
  caixaPx(x0, y0, x1, y1, 3, T.mesa, 11);
  notebook(x0 + 3, y0 + 1, d, s, s.situacao === 'trabalhando', t);
  caneca(x1 - 6, y0 + 5, d.cor, s.situacao === 'trabalhando', t);
}
// plaquinha com o nome, menor que a do titular, e o selo da equipe por cima da fileira
function plaquinhaSub(nome) {
  const m = SUB_MESAS[nome], d = SUBAGENTES[nome];
  const [x, y] = P(m.cx, m.sy + 16, 3);
  const w = larguraTexto(nome, 6.5, 700) + 10;
  rr(x - w / 2, y - 5.5, w, 11, 3, 'rgba(17,18,26,.82)');
  g.fillStyle = d.cor; g.fillRect(x - w / 2, y - 5.5, 2, 11);
  escrever(nome, x + 1, y + 0.5, '#E8E2D8', 6.5, 700);
}
function seloDaEquipe(titular) {
  const subs = EQUIPES[titular].map(n => SUB_MESAS[n]).filter(Boolean);
  if (!subs.length) return;
  const txt = `SUBAGENTES ${daDo(titular).toUpperCase()} ${titular.toUpperCase()}`;
  const x = Math.min(...subs.map(m => m.cx - m.larg / 2)) - 10;
  const [sx, sy] = P(x, subs[0].sy + 10, 6); // no começo da fileira, longe da plaquinha do titular
  const w = larguraTexto(txt, 7, 800) + 18;
  rr(sx - 2, sy - 8, w, 15, 4, 'rgba(14,14,18,.8)');
  g.fillStyle = AGENTES[titular]?.cor || '#888'; g.fillRect(sx - 2, sy - 8, 3, 15);
  escrever(txt, sx + 8, sy, '#E8E2D8', 7, 800, 'left');
}
function iconeSub(nome, t) {
  const m = SUB_MESAS[nome], s = estado[nome];
  if (m.topoTela == null) return;
  const x = m.xTela + 10, y = m.topoTela - 3;
  if (s.situacao === 'trabalhando') { const f = Math.floor(t / 300) % 3; for (let k = 0; k < 3; k++) circ(x - 6 + k * 5, y, 1.6, k === f ? '#F2C45A' : '#6B6670'); }
}
