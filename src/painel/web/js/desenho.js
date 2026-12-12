// Painel · desenho: o escritório em 2.5D (piso, paredes, salas, mesas e estações).
'use strict';

// ================================================================== desenho (2.5D vetorial, ADR 0020)
// A lógica continua na planta de 640 × 400 (mesas, estações, rotas). Aqui ela vira um escritório
// isométrico: (x, y, z) da planta → tela. Personagens vetoriais com traços de cada agente.
const cv = $('coworking');
let g = cv.getContext('2d');
const LW = 1020, LH = 620;           // tamanho lógico do desenho
const OX = 420, OY = 84;              // onde fica a origem da planta na tela
const PAREDE_Y = 60, ALTURA_PAREDE = 96;
let S = 1;                            // pixels do canvas por unidade lógica
function dimensionar() {
  const dpr = window.devicePixelRatio || 1;
  const largura = cv.clientWidth || 1100;
  cv.width = Math.round(largura * dpr);
  cv.height = Math.round(largura * dpr * LH / LW);
  S = cv.width / LW;
}
window.addEventListener('resize', dimensionar);
dimensionar();

const P = (x, y, z = 0) => [OX + (x - y), OY + (x + y) / 2 - z];
const FONTE = 'Inter, "Segoe UI", system-ui, sans-serif';
function poli(pts, fill, stroke, lw = 1) {
  g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); }
  if (stroke) { g.strokeStyle = stroke; g.lineWidth = lw; g.stroke(); }
}
const retPiso = (x0, y0, x1, y1, z = 0) => [P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)];
// caixa no piso: topo, face da frente-esquerda (+y) e face da frente-direita (+x)
function caixa(x0, y0, x1, y1, h, c, z = 0) {
  poli([P(x0, y1, z), P(x1, y1, z), P(x1, y1, z + h), P(x0, y1, z + h)], c[1]);
  poli([P(x1, y0, z), P(x1, y1, z), P(x1, y1, z + h), P(x1, y0, z + h)], c[2]);
  poli(retPiso(x0, y0, x1, y1, z + h), c[0]);
}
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
// desenha numa parede como se fosse um quadro plano: u ao longo da parede, v para baixo a partir do topo
function naParede(lado, u0, fn) {
  g.save();
  if (lado === 'fundo') { const [x, y] = P(u0, PAREDE_Y, ALTURA_PAREDE); g.transform(1, 0.5, 0, 1, x, y); }
  else { const [x, y] = P(0, u0, ALTURA_PAREDE); g.transform(-1, 0.5, 0, 1, x, y); }
  fn(); g.restore();
}

// ---------- cada andar tem um ambiente
const TEMAS = [
  { nome: 'Coworking', placa: 'COWORKING DOS AGENTES', fundo: '#0A0A0E', piso: '#5A3B26', tabua: '#43291A', parede: '#1C1B21', paredeEsq: '#17161B', rodape: '#2C2A31', tapete: '#2A2D40', mesa: ['#3B3B45', '#2C2C34', '#222229'], cadeira: '#141418', divisoria: ['#2A2930', '#222127', '#1B1A1F'], luz: '255,182,104', texto: '#ECE7E1', sub: '#9C948A', placaFundo: '#2A2420', placaTexto: '#F5C76B' },
  { nome: 'Laboratório', placa: 'LABORATÓRIO DOS AGENTES', fundo: '#07090D', piso: '#2E333B', tabua: '#262A31', parede: '#15181E', paredeEsq: '#121519', rodape: '#2DD4BF', tapete: '#173332', mesa: ['#3E4552', '#2F3540', '#262B34'], cadeira: '#0F766E', divisoria: ['#2A3038', '#22272E', '#1B1F25'], luz: '120,220,255', texto: '#E6E9EF', sub: '#9AA3B5', placaFundo: '#0F172A', placaTexto: '#5EEAD4' },
  { nome: 'Terraço', placa: 'TERRAÇO DOS AGENTES', fundo: '#070B14', piso: '#6A4F37', tabua: '#55402C', parede: '#141C2B', paredeEsq: '#111826', rodape: '#3A2E22', tapete: '#2F4A35', mesa: ['#4A4038', '#3A322B', '#2E2822'], cadeira: '#7A2E1A', divisoria: ['#3A3028', '#2E2620', '#251F1A'], luz: '255,200,140', texto: '#F3E9DB', sub: '#B9A58C', placaFundo: '#3A2A1A', placaTexto: '#FFD58A' },
];
// tema claro (projetor de reunião): as mesmas salas com luz do dia
const CLAROS = [
  { fundo: '#E9E4DC', piso: '#C9A27E', tabua: '#AD8560', parede: '#F4EFE7', paredeEsq: '#E9E3D9', rodape: '#CFC6B8', tapete: '#D9CBB4', mesa: ['#F5F2ED', '#DED8CE', '#CAC3B7'], cadeira: '#55505C', divisoria: ['#E6E1D8', '#D8D2C7', '#CBC4B8'], luz: '255,240,214', texto: '#2A2420', sub: '#6B6257' },
  { fundo: '#E4EAF0', piso: '#BAC4CE', tabua: '#A6B1BC', parede: '#F2F5F8', paredeEsq: '#E5EBF0', tapete: '#C1E3DF', mesa: ['#F8FAFB', '#DEE4EA', '#CCD4DC'], divisoria: ['#E2E8EE', '#D4DBE2', '#C6CED6'], luz: '226,246,255', texto: '#1E2530', sub: '#5D6878' },
  { fundo: '#ECE5DA', piso: '#C99D70', tabua: '#AF855A', parede: '#F6EFE4', paredeEsq: '#EDE4D6', rodape: '#BFA98A', tapete: '#BBD2B2', mesa: ['#EDE4D8', '#D6C9B8', '#C4B5A1'], divisoria: ['#E6DCCE', '#D8CCBC', '#CABDAB'], luz: '255,240,214', texto: '#2E2418', sub: '#76664F' },
];
const TEMAS_DIA = TEMAS.map((t, i) => ({ ...t, ...CLAROS[i] }));
const tema = piso => (temaClaro ? TEMAS_DIA : TEMAS)[piso % TEMAS.length];
const nomeAndar = piso => `${piso === 0 ? 'Térreo' : `${piso}º andar`} · ${tema(piso).nome}`;

// ---------- piso, paredes e o que fica nelas
function ceu(t) { // cor da janela pela hora do dia
  const h = new Date().getHours() + new Date().getMinutes() / 60;
  if (temaClaro) return ['#9FD1F2', '#CFE8F8', false];
  if (h < 5.5 || h > 19) return ['#1B2440', '#2A3558', true];
  if (h < 7 || h > 17.5) return ['#F2B48C', '#F7D9B8', false];
  return ['#9FD1F2', '#CFE8F8', false];
}
function janela(y0, y1, t) {
  const [c1, c2, noite] = ceu(t);
  naParede('esq', y0, () => {
    const w = y1 - y0;
    rr(0, 20, w, 52, 4, '#FFFFFF');
    const gr = g.createLinearGradient(0, 24, 0, 68); gr.addColorStop(0, c1); gr.addColorStop(1, c2);
    rr(4, 24, w - 8, 44, 3, gr);
    if (noite) { for (let k = 0; k < 6; k++) circ(10 + ((k * 37) % (w - 20)), 29 + ((k * 13) % 12), 0.9, '#FFFFFF'); circ(w - 16, 32, 4.5, '#F4EFE3'); circ(w - 14.5, 31, 4, c1); }
    else { const nx = 6 + ((t / 120 + y0) % (w - 30)); rr(nx, 32, 18, 6, 3, 'rgba(255,255,255,.85)'); }
    // a cidade lá fora: prédios recortados e, à noite, janelas acesas que mudam devagar
    g.save(); g.beginPath(); g.rect(4, 24, w - 8, 44); g.clip();
    let sem = y0 * 31 + 7;
    const rnd = () => ((sem = (sem * 16807) % 2147483647) / 2147483647);
    for (let x = 4; x < w - 4;) {
      const bw = 8 + rnd() * 12, bh = 12 + rnd() * 24;
      g.fillStyle = noite ? (rnd() < 0.5 ? '#141A2E' : '#1A2138') : (rnd() < 0.5 ? '#8FA6BC' : '#A3B6C9');
      g.fillRect(x, 68 - bh, bw - 1.5, bh);
      if (noite) for (let yy = 68 - bh + 3; yy < 66; yy += 4) for (let xx = x + 2; xx < x + bw - 3; xx += 3) {
        const aceso = (Math.floor(xx * 3 + yy * 7 + Math.floor(t / 7000) * (xx % 5 === 0 ? 1 : 0)) % 5) === 0;
        if (aceso) { g.fillStyle = (xx + yy) % 2 ? '#F6D27A' : '#FFE9B0'; g.fillRect(xx, yy, 1.4, 1.6); }
      }
      x += bw;
    }
    g.restore();
    g.fillStyle = '#FFFFFF'; g.fillRect(w / 2 - 1.5, 24, 3, 44);
  });
}
// quadros decorativos: moldura e uma arte simples (montanhas, ondas ou blocos de cor)
function quadroNaParede(lado, u, estilo) {
  naParede(lado, u, () => {
    const w = 34, h = 24;
    rr(0, 34, w, h, 1.5, '#C9A66B'); rr(2.5, 36.5, w - 5, h - 5, 1, ['#E9E2D4', '#1E2A44', '#F2EEE6'][estilo]);
    g.save(); g.beginPath(); g.rect(2.5, 36.5, w - 5, h - 5); g.clip();
    if (estilo === 0) { g.fillStyle = '#7FA08A'; g.beginPath(); g.moveTo(2, 56); g.lineTo(12, 42); g.lineTo(19, 50); g.lineTo(25, 44); g.lineTo(33, 56); g.fill(); circ(25, 41, 2.4, '#E8A33D'); }
    else if (estilo === 1) { for (const [k, c] of [[0, '#3FA7D6'], [1, '#5B4BB7'], [2, '#E5484D']]) { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.moveTo(2, 44 + k * 4); g.bezierCurveTo(10, 40 + k * 4, 18, 48 + k * 4, 33, 43 + k * 4); g.stroke(); } }
    else { rr(5, 39, 10, 8, 1, '#E5484D'); rr(17, 39, 12, 14, 1, '#2563A8'); rr(5, 49, 10, 6, 1, '#F2C14E'); }
    g.restore();
    g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(1, 58, w - 1, 1.5);
  });
}
function telaoArgos(t) {
  naParede('fundo', 18, () => {
    rr(0, 18, 116, 66, 6, '#2A2433');
    rr(4, 22, 108, 58, 4, '#0E1220');
    escrever('ARGOS', 10, 31, '#C9B6EC', 8, 700, 'left');
    const pipes = monitor?.pipelines || [];
    if (!pipes.length) { escrever('vigiando…', 10, 46, '#64748B', 8, 500, 'left'); return; }
    escrever(hora(monitor.ts).slice(0, 5), 106, 31, '#64748B', 7, 500, 'right');
    pipes.slice(0, 5).forEach((p, i) => {
      const falhou = /FAILURE|UNSTABLE|ABORTED|failure|timed_out/.test(p.resultado || '');
      const cor = p.rodando ? (Math.floor(t / 300) % 2 ? '#FFD54A' : '#8A6100') : falhou ? '#F87171' : p.numero ? '#6EE7A0' : '#64748B';
      circ(12, 41 + i * 8, 2.2, cor);
      escrever(curto(p.nome.replace(/^Jenkins /, '').replace(/^GitHub [^·]*· /, 'GH '), 20), 18, 41 + i * 8, '#E2E8F0', 7, 500, 'left');
    });
  });
}
function quadroZeus(t) {
  const f = fluxo || {};
  naParede('fundo', 146, () => {
    rr(0, 10, 162, 78, 5, '#FFFFFF', '#CFC7E3', 1.5);
    escrever(f.story ? `FLUXO · ${f.story}` : 'QUADRO DO ZEUS', 8, 20, '#5B4BB7', 8.5, 700, 'left');
    const temOutras = Object.values(fluxos).some(o => o !== f && (!o.fim || incidentes.some(i => i.story === o.story)));
    if (f.titulo) escrever(curto(f.titulo, temOutras ? 26 : 34), 8, 30, '#6A5F80', 7, 500, 'left');
    const gg = gargalo(f);
    for (let i = 0; i < 5; i++) {
      const bx = 8 + i * 30.5, by = 38;
      const feito = f.etapa > i + 1 || (f.fim && !f.bloqueado && f.etapa >= i + 1);
      const atual = f.etapa === i + 1 && !f.fim;
      const erroAqui = f.erro && f.etapa === i + 1;
      const cor = erroAqui ? '#E5484D' : f.fim && f.bloqueado && f.etapa === i + 1 ? '#E8A33D' : feito ? '#2F9E6B' : atual ? (Math.floor(t / 400) % 2 ? '#F5C542' : '#E9B52F') : '#E7E3EF';
      rr(bx, by, 27, 14, 7, cor, gg && gg.n === i + 1 ? '#E8A33D' : null, 1.5);
      escrever(NOMES_ETAPA[i], bx + 13.5, by + 7.5, feito || erroAqui ? '#FFFFFF' : '#2A2433', 6, 700);
      const tt = f.tempos?.[i + 1];
      if (tt) {
        const fim = tt.fim ?? (f.fim ? tt.inicio : agora());
        const s = Math.max(0, (fim - tt.inicio) / 1000);
        escrever(s < 60 ? `${s.toFixed(1).replace('.', ',')}s` : `${(s / 60).toFixed(1).replace('.', ',')}min`, bx + 13.5, by + 21, '#6A5F80', 6, 500);
      }
    }
    const status = f.erro ? 'ERRO · SALA DE INCIDENTE' : f.aguardando ? 'AGUARDANDO APROVAÇÃO'
      : f.fim ? (f.bloqueado ? 'BLOQUEADA' : f.totais?.fail ? 'COM FALHAS' : 'CONCLUÍDA') : f.etapa ? 'EM ANDAMENTO' : 'AGUARDANDO STORY';
    escrever(status, 8, 72, f.erro ? '#E5484D' : f.aguardando ? '#B7791F' : '#2A2433', 8, 700, 'left');
    const resumo = [f.pontos != null ? `crit. ${f.pontos}/100` : null, f.build ? `${f.build.pass} ok · ${f.build.fail} falha` : null, gg ? `gargalo ${gg.nome} ${gg.pct}%` : null].filter(Boolean).join(' · ');
    if (resumo) escrever(curto(resumo, 40), 8, 81, '#6A5F80', 6.5, 500, 'left');
    // várias stories (ADR 0024): a cor da story em foco e, no canto do cartão, uma ficha para cada outra em andamento
    const outras = Object.values(fluxos).filter(o => o !== f && (!o.fim || incidentes.some(i => i.story === o.story)));
    if (outras.length && f.cor) rr(0, 10, 4, 78, 2, f.cor);
    outras.slice(0, 2).forEach((o, k) => {
      const x = 126 - k * 33, y = 13, erro = incidentes.some(i => i.story === o.story);
      rr(x, y, 31, 13, 3.5, erro ? '#FDECEC' : '#F6F4FA', erro ? '#E5484D' : o.cor, 1.1);
      rr(x, y, 3, 13, 1.5, o.cor);
      escrever(curto(o.story, 9), x + 17, y + 4.6, '#2A2433', 5, 700);
      escrever(erro ? 'incidente' : `${o.etapa || 0}/5 ${NOMES_ETAPA[(o.etapa || 1) - 1] || ''}`, x + 17, y + 9.8, erro ? '#E5484D' : '#6A5F80', 4.4, 600);
    });
    if (outras.length > 2) escrever(`+${outras.length - 2} story(s)`, 157, 30, '#6A5F80', 5.5, 700, 'right');
  });
}
function relogio(u) {
  naParede('fundo', u, () => {
    circ(0, 40, 11, '#2A2433'); circ(0, 40, 9, '#FFFFFF');
    const d = new Date();
    const ponteiro = (ang, comp, larg, cor) => { g.strokeStyle = cor; g.lineWidth = larg; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, 40); g.lineTo(Math.sin(ang) * comp, 40 - Math.cos(ang) * comp); g.stroke(); };
    ponteiro(((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, 4.5, 1.6, '#2A2433');
    ponteiro(d.getMinutes() / 60 * Math.PI * 2, 6.5, 1.1, '#2A2433');
    ponteiro(d.getSeconds() / 60 * Math.PI * 2, 7.5, 0.6, '#E5484D');
  });
}
function placa(piso) {
  const T = tema(piso);
  naParede('fundo', 360, () => {
    const s = nomeAndar(piso).toUpperCase();
    rr(0, 16, 120, 16, 8, T.placaFundo);
    escrever(curto(s, 28), 60, 24.5, T.placaTexto, 7, 700);
  });
}
function elevador(piso, t) {
  const aberta = performance.now() < (portaAte[piso] || 0);
  naParede('fundo', 590, () => {
    rr(0, 22, 36, 74, 3, '#B9B3C9');
    rr(3, 26, 30, 70, 2, aberta ? '#2A2433' : '#DCD7E8');
    if (!aberta) { g.fillStyle = '#B9B3C9'; g.fillRect(17.5, 26, 1, 70); }
    rr(9, 12, 18, 8, 2, '#2A2433'); escrever(String(piso === 0 ? 'T' : piso), 18, 16.5, '#6EE7A0', 6, 700);
  });
}
// o que não muda (paredes, piso de tábuas, salas e a luz das luminárias) vai para uma camada guardada
const camadaPiso = document.createElement('canvas');
let chaveCamada = '';
const naPlanta = c => c.setTransform(S, S / 2, -S, S / 2, OX * S, OY * S); // (x, y) da planta → tela
function luzes(piso) { // poças de luz: luminárias, o centro de cada sala e o lounge
  const l = luminarias(piso).map(p => ({ ...p, r: 70, f: 0.30 }));
  for (const n of ORDEM) { const m = MESAS[n]; if (m.piso === piso) l.push({ x: m.cx, y: m.topo + 20, r: 60, f: 0.26 }); }
  if (piso === 0) l.push({ x: 540, y: 372, r: 80, f: 0.28 }, { x: 600, y: 110, r: 60, f: 0.2 });
  else l.push({ x: 540, y: 372, r: 80, f: 0.28 }, { x: 515, y: 242, r: 70, f: 0.25 });
  return l;
}
function desenharCamada(piso) {
  const T = tema(piso);
  camadaPiso.width = cv.width; camadaPiso.height = cv.height;
  const c = camadaPiso.getContext('2d');
  const gAntes = g;
  // reaproveita os ajudantes de desenho (que usam g) apontando para a camada
  g = c; g.setTransform(S, 0, 0, S, 0, 0);
  g.fillStyle = T.fundo; g.fillRect(0, 0, LW, LH);
  poli([P(0, PAREDE_Y, 0), P(640, PAREDE_Y, 0), P(640, PAREDE_Y, ALTURA_PAREDE), P(0, PAREDE_Y, ALTURA_PAREDE)], T.parede);
  poli([P(0, PAREDE_Y, 0), P(0, 400, 0), P(0, 400, ALTURA_PAREDE), P(0, PAREDE_Y, ALTURA_PAREDE)], T.paredeEsq);
  g.strokeStyle = T.rodape; g.lineWidth = 3; g.lineJoin = 'round'; g.beginPath(); g.moveTo(...P(0, 400, ALTURA_PAREDE)); g.lineTo(...P(0, PAREDE_Y, ALTURA_PAREDE)); g.lineTo(...P(640, PAREDE_Y, ALTURA_PAREDE)); g.stroke();
  // tábuas: faixas ao longo de x, emendas desencontradas e tons que variam
  g.save(); naPlanta(g);
  g.fillStyle = T.piso; g.fillRect(0, PAREDE_Y, 640, 340);
  let semente = 7;
  const rnd = () => ((semente = (semente * 16807) % 2147483647) / 2147483647);
  for (let y = PAREDE_Y; y < 400; y += 8) {
    let x = -rnd() * 60;
    while (x < 640) {
      const comp = 40 + rnd() * 50, tom = rnd();
      g.fillStyle = tom < 0.5 ? `rgba(0,0,0,${(0.04 + tom * 0.12).toFixed(3)})` : `rgba(255,220,180,${((tom - 0.5) * 0.08).toFixed(3)})`;
      g.fillRect(Math.max(0, x), y, Math.min(comp, 640 - Math.max(0, x)), 8);
      if (x + comp < 640) { g.fillStyle = T.tabua; g.fillRect(x + comp - 0.6, y, 0.6, 8); }
      x += comp;
    }
    g.fillStyle = T.tabua; g.fillRect(0, y + 7.4, 640, 0.6);
  }
  // tapete de cada sala, do lounge e do incidente
  for (const n of ORDEM) {
    const m = MESAS[n]; if (m.piso !== piso) continue;
    const { x0, x1, y0, y1 } = m.sala;
    g.fillStyle = T.tapete; g.globalAlpha = 0.55; g.fillRect(x0 + 8, y0 + 8, x1 - x0 - 16, y1 - y0 - 16); g.globalAlpha = 1;
  }
  g.fillStyle = 'rgba(30,34,52,.55)'; g.fillRect(442, 340, 192, 58);
  // poças de luz quente
  g.globalCompositeOperation = temaClaro ? 'source-over' : 'lighter';
  if (!temaClaro) for (const l of luzes(piso)) {
    const gr = g.createRadialGradient(l.x, l.y, 0, l.x, l.y, l.r);
    gr.addColorStop(0, `rgba(${T.luz},${l.f})`); gr.addColorStop(1, `rgba(${T.luz},0)`);
    g.fillStyle = gr; g.fillRect(l.x - l.r, l.y - l.r, l.r * 2, l.r * 2);
  }
  g.globalCompositeOperation = 'source-over';
  g.restore();
  poli([P(0, PAREDE_Y, 0), P(640, PAREDE_Y, 0), P(640, PAREDE_Y, 4), P(0, PAREDE_Y, 4)], T.rodape);
  poli([P(0, PAREDE_Y, 0), P(0, 400, 0), P(0, 400, 4), P(0, PAREDE_Y, 4)], T.rodape);
  g = gAntes;
}
function chao(piso, t) {
  const chave = `${piso}|${ORDEM.length}|${cv.width}|${cv.height}|${temaClaro}`;
  if (chave !== chaveCamada) { desenharCamada(piso); chaveCamada = chave; }
  g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(camadaPiso, 0, 0); g.setTransform(S, 0, 0, S, 0, 0);
  // sala de incidente: piso próprio, avermelhado quando em uso
  if (piso === 0) {
    const ativo = !!incidente; // em uso até a resolução, mesmo com o cartão fechado
    const pulso = ativo ? 0.22 + 0.12 * Math.sin(t / 260) : 0;
    poli(retPiso(SALA.x0, SALA.y0, SALA.x1, SALA.y1), ativo ? `rgba(229,72,77,${pulso.toFixed(3)})` : 'rgba(40,60,75,.55)');
    poli(retPiso(SALA.x0, SALA.y0, SALA.x1, SALA.y1), null, ativo ? '#FF6B6B' : 'rgba(150,190,220,.35)', 1.2);
  }
  janela(110, 210, t); janela(240, 340, t);
  quadroNaParede('esq', 352, 0); quadroNaParede('fundo', 494, 1); if (piso > 0) quadroNaParede('esq', 66, 2);
  if (piso === 0 && tem('Argos')) telaoArgos(t);
  piso === 0 ? quadroZeus(t) : null;
  relogio(330);
  placa(piso);
  elevador(piso, t);
}

// ---------- sala de incidente (térreo): vidro, mesa, tela com o erro e o giroflex
const SALA = { x0: 462, y0: 240, x1: 616, y1: 330 };
function vidro(pts) { poli(pts, 'rgba(150,190,225,.12)', 'rgba(205,225,245,.55)', 1.1); }
function salaFundo(t) { // paredes de trás da sala (antes de quem está dentro)
  const h = 58, { x0, y0, x1, y1 } = SALA;
  vidro([P(x0, y0, 0), P(584, y0, 0), P(584, y0, h), P(x0, y0, h)]);
  vidro([P(584, y0, h - 12), P(x1, y0, h - 12), P(x1, y0, h), P(584, y0, h)]); // porta do lado do Jenkins
  const ativo = !!incidente; // em uso até a resolução, mesmo com o cartão fechado
  // tela na parede de vidro
  const [tx, ty] = P(x0 + 80, y0, 44);
  g.save(); g.transform(1, 0.5, 0, 1, tx, ty);
  rr(0, 0, 58, 30, 3, '#1B1F2A');
  if (ativo) {
    escrever('ERRO', 6, 7, '#F87171', 7, 700, 'left');
    escrever(curto(incidente.agente || '', 14), 6, 16, '#FFFFFF', 6.5, 600, 'left');
    escrever(curto((incidente.msg || '').replace(/^Etapa \d+\/5 · [^:]+: /, ''), 16), 6, 24, '#CBD5E1', 5.5, 500, 'left');
  } else escrever('sem incidentes', 29, 15, '#64748B', 6, 500);
  g.restore();
  // giroflex
  const [bx, by] = P(x1, y0, h + 4);
  circ(bx, by, 5, ativo ? (Math.floor(t / 200) % 2 ? '#FF5A5F' : '#B91C1C') : '#9CA3AF');
  if (ativo) {
    const ang = t / 160;
    g.save(); g.globalAlpha = 0.13; g.fillStyle = '#FF3B3B';
    g.beginPath(); g.moveTo(bx, by); g.arc(bx, by, 95, ang, ang + 0.6); g.closePath(); g.fill(); g.restore();
  }
}
function placaDaSala() {
  const ativo = !!incidente;
  const txt = ativo ? 'INCIDENTE · EM USO' : 'SALA DE INCIDENTE · LIVRE';
  const [cx, cy] = P(529, 275, 86); // acima da mesa de reunião e das cabeças de quem está reunido
  const w = larguraTexto(txt, 8, 800) + 18;
  // haste fininha até a mesa: deixa claro a que lugar a placa pertence
  const [, my] = P(529, 275, 16);
  g.strokeStyle = ativo ? 'rgba(229,72,77,.7)' : 'rgba(47,158,107,.7)'; g.lineWidth = 1; g.beginPath(); g.moveTo(cx, cy + 8); g.lineTo(cx, my); g.stroke();
  rr(cx - w / 2, cy - 9, w, 18, 9, ativo ? '#E5484D' : '#2F9E6B', 'rgba(255,255,255,.35)', 0.8);
  escrever(txt, cx, cy, '#FFFFFF', 8, 800);
}
function salaMoveis() {
  const objs = [];
  const { x0, y0, x1, y1 } = SALA;
  objs.push([ (x0 + x1) / 2 + 280, () => caixa(486, 262, 572, 288, 16, ['#F2EEE7', '#D9D1C3', '#C6BCAB']) ]);
  for (const [cx, cy] of [[500, 252], [540, 252], [500, 296], [540, 296]]) objs.push([cx + cy - 4, () => caixa(cx - 6, cy - 4, cx + 6, cy + 4, 9, ['#4B4660', '#3E3A52', '#34304A'])]);
  // placa com o nome da sala flutuando em cima da mesa de reunião (por cima de tudo na sala, para ler fácil)
  objs.push([x1 + y1 + 11, placaDaSala]);
  // vidro da frente e da direita: por cima de quem está dentro
  objs.push([x1 + y1 + 10, () => {
    vidro([P(x1, y0, 0), P(x1, y1, 0), P(x1, y1, 58), P(x1, y0, 58)]);
    vidro([P(x0, y1, 0), P(x1, y1, 0), P(x1, y1, 22), P(x0, y1, 22)]);
    vidro([P(x0, y0, 0), P(x0, 282, 0), P(x0, 282, 58), P(x0, y0, 58)]); // lateral com a porta aberta embaixo
  }]);
  return objs;
}

// ---------- estações do térreo
const naEstacao = (estacao, so = null) => Object.values(atores).some(a => a.local === estacao && !a.caminho.length && (!so || estado[a.nome].situacao === so));
function quiosqueJira(t) {
  caixa(488, 68, 512, 84, 30, ['#2563A8', '#1D4F86', '#183F6B']);
  const [x, y] = P(488, 84, 30);
  g.save(); g.transform(1, 0.5, 0, 1, x, y);
  rr(2, -26, 20, 20, 2, '#0B2540'); escrever('JIRA', 12, -21, '#BFE3F2', 6, 700);
  if (naEstacao('jira')) { g.fillStyle = '#6EE7A0'; g.fillRect(4, -18 + (t / 40) % 10, 16, 1.2); }
  g.restore();
}
function arquivoZephyr(t) {
  caixa(548, 66, 580, 88, 40, ['#C9D2DC', '#A9B4C0', '#8E9AA8']);
  const brilha = performance.now() < zephyrBrilho;
  const [x, y] = P(548, 88, 40);
  g.save(); g.transform(1, 0.5, 0, 1, x, y);
  for (let k = 0; k < 3; k++) { rr(3, 4 + k * 12, 26, 10, 2, k === 0 && brilha ? '#B6F2C9' : '#93A0AF'); rr(12, 8 + k * 12, 8, 2, 1, '#E5E9EE'); }
  rr(0, -10, 32, 9, 4, '#2F9E6B'); escrever('ZEPHYR', 16, -5.5, '#FFFFFF', 5.5, 700);
  g.restore();
}
function rackJenkins(t) {
  const rodando = naEstacao('jenkins', 'trabalhando') || Object.values(fluxos).some(o => !o.fim && o.etapa === 4);
  caixa(592, 172, 624, 202, 70, ['#3A3F4A', '#2B2F38', '#22252D']);
  const [x, y] = P(592, 202, 70);
  g.save(); g.transform(1, 0.5, 0, 1, x, y);
  rr(0, -11, 32, 9, 4, '#C2542D'); escrever('JENKINS', 16, -6.5, '#FFFFFF', 5.5, 700);
  for (let k = 0; k < 6; k++) {
    rr(3, 4 + k * 11, 26, 8, 1.5, '#353B46');
    for (let l = 0; l < 4; l++) {
      const aceso = rodando ? (Math.floor(t / 110) + k * 3 + l * 5) % 4 === 0 : (Math.floor(t / 900) + k + l) % 9 === 0;
      circ(7 + l * 4, 8 + k * 11, 1.2, aceso ? '#6EE7A0' : '#29453A');
    }
  }
  const b = fluxo && fluxo.build;
  rr(9, 64, 14, 4, 2, b ? (b.fail > 0 || b.resultado === 'FAILURE' ? '#F87171' : '#6EE7A0') : '#4B5563');
  g.restore();
  // forja acesa enquanto o build roda: brilho e faíscas
  if (rodando) {
    const [fx, fy] = P(592, 210, 8);
    const gr = g.createRadialGradient(fx, fy, 2, fx, fy, 46);
    gr.addColorStop(0, 'rgba(255,138,76,.45)'); gr.addColorStop(1, 'rgba(255,138,76,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(fx, fy, 46, 0, Math.PI * 2); g.fill();
    for (let k = 0; k < 7; k++) {
      const fase = ((t / 700) + k / 7) % 1;
      const sx = fx + Math.sin(k * 7.3) * 18 * fase, sy = fy - 6 - fase * 34;
      circ(sx, sy, 1.4 * (1 - fase) + 0.3, `rgba(255,${180 - k * 10},80,${(1 - fase).toFixed(2)})`);
    }
  }
}
function bebedouro(t) {
  caixa(440, 66, 454, 80, 26, ['#E5ECF3', '#C9D3DE', '#B3BFCC']);
  const [x, y] = P(447, 73, 26);
  g.fillStyle = 'rgba(120,190,240,.85)'; g.beginPath(); g.ellipse(x, y - 9, 6, 9, 0, 0, Math.PI * 2); g.fill();
  if (naEstacao('agua')) circ(x + 3, y - 4 - (t / 90) % 8, 1.2, '#FFFFFF');
}
function sofa(cor = '#3A3F63') {
  caixa(448, 352, 514, 366, 10, [cor, '#2C3050', '#242842']);
  caixa(448, 348, 514, 354, 22, ['#454B74', '#2C3050', '#242842']);
  caixa(444, 348, 450, 366, 14, ['#454B74', '#2C3050', '#242842']);
}
function cafe(t) {
  caixa(566, 352, 628, 378, 24, ['#6B4A34', '#523726', '#44301F']);
  caixa(576, 356, 592, 368, 18, ['#2A2433', '#1F1A28', '#18141F'], 24);
  const [x, y] = P(584, 362, 30);
  rr(x - 4, y + 6, 6, 5, 1, '#FFFFFF');
  if (naEstacao('pausa:0') || naEstacao('pausa2:0') || naEstacao('cafe')) for (let k = 0; k < 3; k++) {
    const f = ((t / 900) + k / 3) % 1;
    circ(x - 1 + Math.sin(f * 6 + k) * 3, y + 2 - f * 18, 2.2 * (1 - f) + 0.4, `rgba(255,255,255,${(0.7 * (1 - f)).toFixed(2)})`);
  }
  const [cx, cy] = P(610, 360, 24);
  rr(cx - 3, cy - 6, 6, 6, 1, '#FFFFFF'); rr(cx + 5, cy - 6, 6, 6, 1, '#F5C542');
  escrever('CAFÉ', ...P(597, 378, 12), '#F5C76B', 7, 700);
}
function planta(x, y, t, alto = 1) {
  caixa(x - 6, y - 6, x + 6, y + 6, 12, ['#C28B5C', '#A8744A', '#8E613C']);
  const [cx, cy] = P(x, y, 12);
  const b = Math.sin(t / 900 + x) * 1.5;
  circ(cx + b, cy - 12 * alto, 11 * alto, '#5E9E74'); circ(cx - 6 + b, cy - 6 * alto, 8 * alto, '#6FAE84'); circ(cx + 7 + b * 0.6, cy - 17 * alto, 7 * alto, '#80BE94');
}
function pingPong(t) {
  caixa(470, 228, 560, 256, 14, ['#2F7A4F', '#26663F', '#1F5434']);
  const [a, b] = [P(515, 228, 14), P(515, 256, 14)];
  g.strokeStyle = '#FFFFFF'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.stroke();
  const f = (t / 900) % 2, p = f < 1 ? f : 2 - f;
  const [bx, by] = P(478 + p * 74, 242, 14 + Math.sin(p * Math.PI) * 18);
  circ(bx, by, 2, '#FFFFFF');
}
function puffs() { [[456, 358, '#F59E0B'], [482, 364, '#8B5CF6'], [508, 358, '#EC4899']].forEach(([x, y, c]) => caixa(x - 8, y - 8, x + 8, y + 8, 9, [c, c, c])); }
function maquinaLanches() { caixa(446, 120, 470, 140, 48, ['#14B8A6', '#0F766E', '#0B5E57']); }

// ---------- salas dos agentes (ADR 0021): divisórias baixas com vidro, porta na frente e etiqueta de ocupação
const NOME_SALA = { Zeus: 'ORQUESTRADOR', Atena: 'CENÁRIOS', Hermes: 'INTEGRAÇÕES', Hefesto: 'OFICINA', Argos: 'VIGIA', 'Têmis': 'SUPERVISÃO', 'Íris': 'CAMADAS', 'Mnemósine': 'MEMÓRIA', Jano: 'PORTARIA', 'Héstia': 'RECEPÇÃO', Eco: 'AVISOS', 'Cairós': 'QUADRO' };
const nomeSala = n => NOME_SALA[n] || n.toUpperCase();
function trechosDivisoria(m) { // cada parede em pedaços curtos, para a ordem de desenho funcionar com quem passa
  const { x0, x1, y0, y1, porta } = m.sala, t = [];
  const corta = (ax, ay, bx, by) => { const d = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.round(d / 16)); for (let k = 0; k < n; k++) t.push([ax + (bx - ax) * k / n, ay + (by - ay) * k / n, ax + (bx - ax) * (k + 1) / n, ay + (by - ay) * (k + 1) / n]); };
  corta(x0, y0, x1, y0); corta(x0, y0, x0, y1); corta(x1, y0, x1, y1); corta(x0, y1, porta[0], y1); corta(porta[1], y1, x1, y1);
  return t;
}
function divisoria([ax, ay, bx, by], T) {
  const h = 7, v = 16; // base sólida e vidro em cima
  const ex = ax === bx ? 1 : 0, ey = ay === by ? 1 : 0;
  caixa(Math.min(ax, bx) - ex, Math.min(ay, by) - ey, Math.max(ax, bx) + ex, Math.max(ay, by) + ey, h, T.divisoria);
  poli([P(ax, ay, h), P(bx, by, h), P(bx, by, h + v), P(ax, ay, h + v)], 'rgba(170,200,230,.10)');
  // reflexo: uma faixa clara inclinada em parte dos vidros (não em todos, para não virar padrão)
  if (Math.round(ax * 7 + ay * 13) % 3 === 0) {
    const L = (u, z) => P(ax + (bx - ax) * u, ay + (by - ay) * u, z);
    poli([L(0.18, h + 1), L(0.34, h + 1), L(0.58, h + v - 1), L(0.42, h + v - 1)], 'rgba(255,255,255,.09)');
    poli([L(0.46, h + 1), L(0.52, h + 1), L(0.76, h + v - 1), L(0.70, h + v - 1)], 'rgba(255,255,255,.06)');
  }
  g.strokeStyle = 'rgba(210,225,240,.45)'; g.lineWidth = 1; g.beginPath(); g.moveTo(...P(ax, ay, h + v)); g.lineTo(...P(bx, by, h + v)); g.stroke();
}
function ocupacao(m, piso) {
  const { x0, x1, y0, y1 } = m.sala;
  return Object.values(atores).filter(a => a.piso === piso && !a.oculto && a.x > x0 && a.x < x1 && a.y > y0 && a.y < y1).length;
}
function etiquetaSala(nome, m, piso) {
  const s = estado[nome], n = ocupacao(m, piso);
  const cor = s.situacao === 'trabalhando' ? '#5FD39B' : s.situacao === 'erro' ? '#FF6B6B' : n ? '#F5C76B' : '#6B6670';
  const txt = `${nomeSala(nome)} ${n}/1`;
  const [x, y] = P(m.sala.x0 + 4, m.sala.y0, 30);
  const w = larguraTexto(txt, 8.5, 800) + 20;
  rr(x - 2, y - 9, w, 17, 4, 'rgba(14,14,18,.78)');
  circ(x + 6, y - 0.5, 2.6, cor);
  escrever(txt, x + 12, y, '#E8E2D8', 8.5, 800, 'left');
}
function etiquetaArea(txt, x, y, z = 26) {
  const [sx, sy] = P(x, y, z);
  const w = larguraTexto(txt, 8.5, 800) + 12;
  rr(sx - w / 2, sy - 9, w, 17, 4, 'rgba(14,14,18,.72)');
  escrever(txt, sx, sy, '#CFC8BD', 8.5, 800);
}
function luminaria(x, y, T, t) {
  caixa(x - 3, y - 3, x + 3, y + 3, 2, ['#2A2A30', '#222227', '#1A1A1F']);
  const [bx, by] = P(x, y, 2), [tx, ty] = P(x, y, 46);
  g.strokeStyle = '#3A3A42'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
  const gr = g.createRadialGradient(tx, ty + 2, 0, tx, ty + 2, 16);
  gr.addColorStop(0, `rgba(${T.luz},.55)`); gr.addColorStop(1, `rgba(${T.luz},0)`);
  g.fillStyle = gr; g.beginPath(); g.arc(tx, ty + 2, 16, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2E2C33'; g.beginPath(); g.moveTo(tx - 7, ty + 3); g.lineTo(tx + 7, ty + 3); g.lineTo(tx + 4, ty - 5); g.lineTo(tx - 4, ty - 5); g.closePath(); g.fill();
  circ(tx, ty + 4, 2.2, `rgb(${T.luz})`);
}
const LIVROS = ['#B3403A', '#2563A8', '#E9B52F', '#2F7A4F', '#7A3E9D', '#C2542D', '#D9D2C5'];
function estante(e, k) {
  const alto = 46;
  caixa(e.x0, e.y0, e.x1, e.y1, alto, ['#3A2A20', '#2E2119', '#251A14']);
  const deFrente = (e.x1 - e.x0) > (e.y1 - e.y0); // a do fundo mostra a face +y; as da parede esquerda, a face +x
  for (let pr = 0; pr < 3; pr++) {
    const z = 6 + pr * 14;
    for (let i = 0; i < 9; i++) {
      const f = (i + 0.5) / 9, cor = LIVROS[(i * 3 + pr * 5 + k) % LIVROS.length], hl = 8 + ((i + pr) % 3) * 1.5;
      if (deFrente) { const x = e.x0 + 2 + f * (e.x1 - e.x0 - 4); poli([P(x - 2.2, e.y1, z), P(x + 2.2, e.y1, z), P(x + 2.2, e.y1, z + hl), P(x - 2.2, e.y1, z + hl)], cor); }
      else { const y = e.y0 + 2 + f * (e.y1 - e.y0 - 4); poli([P(e.x1, y - 2.6, z), P(e.x1, y + 2.6, z), P(e.x1, y + 2.6, z + hl), P(e.x1, y - 2.6, z + hl)], cor); }
    }
  }
}
function vinheta() {
  const gr = g.createRadialGradient(LW / 2, LH / 2, LH * 0.35, LW / 2, LH / 2, LW * 0.7);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, temaClaro ? 'rgba(60,50,40,.16)' : 'rgba(0,0,0,.55)');
  g.fillStyle = gr; g.fillRect(0, 0, LW, LH);
}
// mesa acesa ou apagada (ADR 0021): quem trabalha tem a sala com luz na cor dele; quem está ocioso, a sala na penumbra
function luzDaSala(nome, t) {
  const m = MESAS[nome], s = estado[nome], a = atores[nome];
  const naMesa = a.local === `mesa:${nome}` && !a.caminho.length;
  const { x0, x1, y0, y1 } = m.sala;
  if (s.situacao === 'trabalhando' && naMesa) {
    const pulso = 0.12 + 0.04 * Math.sin(t / 420);
    poli(retPiso(x0 + 2, y0 + 2, x1 - 2, y1 - 2), AGENTES[nome].cor + Math.round(pulso * 255).toString(16).padStart(2, '0'));
  } else if (s.situacao === 'ocioso' || dormindo(nome) || !naMesa) {
    poli(retPiso(x0 + 2, y0 + 2, x1 - 2, y1 - 2), temaClaro ? 'rgba(40,36,60,.08)' : 'rgba(4,3,10,.28)');
  }
}
// rastro do mensageiro: o caminho que ele ainda vai fazer, tracejado no chão
function rastro(a, t) {
  if (!a.caminho.length || a.oculto) return;
  const cor = AGENTES[a.nome]?.cor || '#FFFFFF';
  g.save();
  g.setLineDash([4, 4]); g.lineDashOffset = -t / 60; g.lineCap = 'round';
  g.strokeStyle = cor; g.globalAlpha = 0.65; g.lineWidth = 1.8;
  g.beginPath(); g.moveTo(...P(a.x, a.y, 0.5)); for (const p of a.caminho) g.lineTo(...P(p.x, p.y, 0.5)); g.stroke();
  g.setLineDash([]); g.globalAlpha = 0.9;
  const fim = a.caminho[a.caminho.length - 1], [fx, fy] = P(fim.x, fim.y, 0.5);
  g.beginPath(); g.ellipse(fx, fy, 6 + Math.sin(t / 200), 3 + Math.sin(t / 200) / 2, 0, 0, Math.PI * 2); g.stroke();
  g.restore();
}
function brilhoDoMonitor(m, cor) { // quem trabalha ilumina a própria mesa
  const [x, y] = P(m.cx, m.topo + 18, 18);
  g.save(); g.globalCompositeOperation = 'lighter';
  const gr = g.createRadialGradient(x, y, 0, x, y, 46);
  gr.addColorStop(0, cor + '55'); gr.addColorStop(1, cor + '00');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, 46, 0, Math.PI * 2); g.fill(); g.restore();
}

// ---------- mesas
function cadeiraDe(nome) {
  const m = MESAS[nome], T = tema(m.piso);
  // pé e base
  const [bx, by] = P(m.cx, m.topo + 9, 0);
  g.fillStyle = 'rgba(10,6,20,.3)'; g.beginPath(); g.ellipse(bx, by + 1, 12, 5, 0, 0, Math.PI * 2); g.fill();
  rr(bx - 1.5, by - 12, 3, 12, 1.5, '#2A2730');
  // assento oval
  const [sx, sy] = P(m.cx, m.topo + 9, 12);
  g.fillStyle = T.cadeira; g.beginPath(); g.ellipse(sx, sy, 12, 6, 0, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; g.stroke();
  // encosto com cantos redondos, no plano da mesa (atrás de quem senta)
  const [ex, ey] = P(m.cx, m.topo + 2, 14);
  g.save(); g.transform(1, 0.5, 0, 1, ex, ey);
  const enc = new Path2D(); enc.roundRect(-11, -24, 22, 25, 8);
  g.fillStyle = T.cadeira; g.fill(enc);
  const gr = g.createLinearGradient(-11, -24, 11, 1); gr.addColorStop(0, 'rgba(255,255,255,.16)'); gr.addColorStop(1, 'rgba(0,0,0,.25)');
  g.fillStyle = gr; g.fill(enc); g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 1; g.stroke(enc);
  g.restore();
}
function mesaDe(nome, t) {
  const m = MESAS[nome], a = AGENTES[nome], s = estado[nome], at = atores[nome], T = tema(m.piso), L = m.larg;
  const presente = at.local === `mesa:${nome}` && !at.caminho.length;
  const trabalhando = presente && s.situacao === 'trabalhando';
  const x0 = m.cx - L / 2, x1 = m.cx + L / 2, y0 = m.topo + 16, y1 = m.topo + 32;
  caixa(x0, y0, x1, y1, 16, T.mesa);
  // plaquinha com o nome na frente da mesa
  const [nx, ny] = P(m.cx - 18, y1, 11);
  g.save(); g.transform(1, 0.5, 0, 1, nx, ny);
  rr(0, -1, 36, 9, 2, '#1E1E24', '#FFFFFF14'); g.fillStyle = a.cor; g.fillRect(0, -1, 2.5, 9);
  escrever(curto(nome, 10), 19, 3.6, '#E8E2D8', 6, 700);
  g.restore();
  // notebook de costas para quem olha: a tampa tem a cor do agente e brilha quando trabalha
  const [lx, ly] = P(x0 + 4, y0 + 3, 16); // de lado, para o rosto aparecer
  g.save(); g.transform(1, 0.5, 0, 1, lx, ly);
  if (trabalhando) { g.shadowColor = a.cor; g.shadowBlur = 10 + 4 * Math.sin(t / 200); }
  rr(0, -14, 18, 14, 2, s.situacao === 'erro' ? '#E5484D' : '#3A3546');
  g.shadowBlur = 0;
  circ(9, -7, 2.4, a.cor);
  g.restore();
  objetoDaMesa(a.extra, x1 - 10, y0 + 6, t);
  // caneca na cor do agente (fumaça quando ele está na mesa e trabalhando) e, em algumas mesas, uma plantinha
  caneca(m.cx + 9, y0 + 9, a.cor, trabalhando, t);
  if (hash(nome) % 2 === 0) vasinho(m.cx - 5, y0 + 4, t);
}
function caneca(x, y, cor, quente, t) {
  const [cx, cy] = P(x, y, 16);
  rr(cx - 2.6, cy - 6, 5.2, 6, 1.4, cor, 'rgba(0,0,0,.3)', 0.5);
  g.strokeStyle = cor; g.lineWidth = 1; g.beginPath(); g.arc(cx + 3.2, cy - 3, 1.6, -1.2, 1.2); g.stroke();
  g.fillStyle = '#3B2618'; g.beginPath(); g.ellipse(cx, cy - 6, 2.4, 0.9, 0, 0, Math.PI * 2); g.fill();
  if (quente) for (let k = 0; k < 2; k++) {
    const f = ((t / 1100) + k / 2) % 1;
    circ(cx + Math.sin(f * 7 + k) * 1.6, cy - 8 - f * 9, 1.3 * (1 - f) + 0.3, `rgba(255,255,255,${(0.45 * (1 - f)).toFixed(2)})`);
  }
}
function vasinho(x, y, t) {
  const [cx, cy] = P(x, y, 16);
  rr(cx - 3, cy - 4.5, 6, 4.5, 1, '#C28B5C', 'rgba(0,0,0,.25)', 0.5);
  const b = Math.sin(t / 1500 + x) * 0.4;
  g.fillStyle = '#5E9E74';
  for (const [dx, dy, r] of [[-1.6, -6.5, 2], [1.6, -6.8, 2], [0, -8.6, 2.2]]) { g.beginPath(); g.ellipse(cx + dx + b, cy + dy, r * 0.7, r, dx * 0.3, 0, Math.PI * 2); g.fill(); }
}
function objetoDaMesa(extra, x, y, t) {
  const [cx, cy] = P(x, y, 16);
  switch (extra) {
    case 'atena': ['#B3403A', '#2563A8', '#E9B52F'].forEach((c, k) => rr(cx - 7, cy - 4 - k * 3.2, 13, 3, 1, c)); break;
    case 'hermes': rr(cx - 7, cy - 5, 13, 6, 1, '#9AA7B8'); rr(cx - 6, cy - 8, 11, 5, 1, '#FFFFFF'); break;
    case 'hefesto': rr(cx - 7, cy - 4, 14, 4, 1, '#4B4F58'); rr(cx - 1, cy - 12, 2, 8, 1, '#8B5A2B'); rr(cx - 4, cy - 13, 8, 3, 1, '#7B818B'); break;
    case 'zeus': rr(cx - 1, cy - 14, 2, 13, 1, '#2A2433'); g.fillStyle = Math.floor(t / 500) % 2 ? '#FFE680' : '#E9B52F'; g.beginPath(); g.moveTo(cx - 6, cy - 14); g.lineTo(cx + 6, cy - 14); g.lineTo(cx + 3, cy - 19); g.lineTo(cx - 3, cy - 19); g.fill(); break;
    case 'argos': {
      const cores = (monitor?.pipelines || []).slice(0, 3).map(p => /FAILURE|UNSTABLE|failure/.test(p.resultado || '') ? '#F87171' : p.rodando ? '#FFD54A' : '#6EE7A0');
      for (let i = 0; i < 3; i++) { rr(cx - 10 + i * 7, cy - 10, 6, 6, 1, '#2A2433'); rr(cx - 9 + i * 7, cy - 9, 4, 4, 1, cores[i] || (Math.floor(t / 700 + i) % 3 ? '#29453A' : '#6EE7A0')); }
      break;
    }
    case 'mnemosine': rr(cx - 7, cy - 8, 14, 9, 1, '#8E6B4E'); ['#FFF7E0', '#F6D7E4', '#D6E9F8'].forEach((c, k) => rr(cx - 5 + k * 4, cy - 11 + (k % 2), 3, 5, 0.5, c)); break;
    case 'hestia': rr(cx - 3, cy - 4, 6, 4, 1.5, '#8A5A2B'); g.fillStyle = `rgba(255,170,60,${0.75 + Math.sin(t / 180) * 0.2})`; g.beginPath(); g.ellipse(cx, cy - 7, 2.2, 3.4 + Math.sin(t / 120) * 0.5, 0, 0, Math.PI * 2); g.fill(); break;
    case 'cairos': { // um mini quadro com três colunas e um cartão passando para "em teste"
      rr(cx - 9, cy - 11, 18, 10, 1, '#F4EFE3');
      for (const k of [0, 1]) g.fillRect(cx - 3 + k * 6, cy - 10, 0.6, 8);
      ['#F2C14E', '#3FA7D6', '#2F9E6B'].forEach((c, k) => rr(cx - 8 + k * 6, cy - 9 + (k % 2), 4, 2.4, 0.5, c));
      rr(cx - 8 + ((t / 900) % 3) * 6, cy - 5.5, 4, 2.4, 0.5, '#E5484D');
      break;
    }
    case 'eco': { // megafone; as ondas aparecem logo depois de um aviso
      g.fillStyle = '#E9E4D8'; g.beginPath(); g.moveTo(cx - 6, cy - 6); g.lineTo(cx + 2, cy - 10); g.lineTo(cx + 2, cy - 1); g.lineTo(cx - 6, cy - 4); g.fill();
      rr(cx - 8, cy - 6, 3, 3, 0.8, '#3E8E7E');
      const vivo = (estado.Eco?.badgeAte || 0) > agora();
      if (vivo) { g.strokeStyle = 'rgba(110,231,183,0.9)'; g.lineWidth = 1; for (const r of [3, 6]) { g.beginPath(); g.arc(cx + 3, cy - 5.5, r + (t / 150) % 2, -0.7, 0.7); g.stroke(); } }
      break;
    }
    case 'jano': circ(cx - 2, cy - 5, 3.2, null, '#C9A24A', 1.4); ['#C9A24A', '#B7B2C4'].forEach((c, k) => { rr(cx + 1 + k * 3, cy - 6 + k, 6, 1.6, 0.8, c); rr(cx + 5 + k * 3, cy - 6 + k, 1.4, 3, 0.5, c); }); break;
    case 'iris': g.fillStyle = '#CFE8F8'; g.beginPath(); g.moveTo(cx - 4, cy); g.lineTo(cx + 4, cy); g.lineTo(cx, cy - 9); g.fill(); ['#E4572E', '#F2C14E', '#2F9E6B', '#3FA7D6'].forEach((c, k) => { g.fillStyle = c; g.fillRect(cx + 4, cy - 6 + k * 1.6, 7, 1.2); }); break;
    case 'temis': {
      const pende = incidente || fluxo?.revisao === 'bloqueada' ? 2 : 0;
      rr(cx - 0.8, cy - 12, 1.6, 12, 0.5, '#B8901F'); rr(cx - 7, cy - 12 + pende, 6, 1.2, 0.5, '#E9C95C'); rr(cx + 1, cy - 12 - pende, 6, 1.2, 0.5, '#E9C95C');
      rr(cx - 7, cy - 10 + pende, 5, 2, 1, '#E9C95C'); rr(cx + 2, cy - 10 - pende, 5, 2, 1, '#E9C95C'); break;
    }
    default: rr(cx - 3, cy - 6, 6, 6, 1.5, '#FFFFFF'); circ(cx + 7, cy - 8, 4.5, '#6FAE84');
  }
}

// o agente do cartão aberto: um anel na cor dele, nos pés
function destaque(a, t) {
  if (a.xTela == null) return;
  const [x, y] = P(a.x, a.y, 0), r = 15 + Math.sin(t / 300) * 1.5;
  g.save(); g.strokeStyle = AGENTES[a.nome].cor; g.lineWidth = 2.2; g.setLineDash([5, 4]); g.lineDashOffset = -t / 60;
  g.beginPath(); g.ellipse(x, y, r, r / 2, 0, 0, Math.PI * 2); g.stroke(); g.restore();
}
