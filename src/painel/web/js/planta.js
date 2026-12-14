// Painel · planta: mesas, estações e caminhos (A*) na planta de 640 × 400.
'use strict';

// ================================================================== planta do coworking (unidades de arte: 640 x 400)
const ZONA = { x0: 16, x1: 420, y0: 96, y1: 384 };   // área das mesas (cresce com o número de agentes)
const ESTACOES = {
  quadro:  { visita: { x: 222, y: 86 } },
  jira:    { visita: { x: 500, y: 106 } },
  zephyr:  { visita: { x: 564, y: 106 } },
  jenkins: { visita: { x: 572, y: 206 } },
  cafe:    { visita: { x: 552, y: 388 } },
  cafe2:   { visita: { x: 528, y: 390 } },
  incidente1: { visita: { x: 492, y: 300 } }, // em frente à mesa de reunião (sala de incidente)
  incidente2: { visita: { x: 528, y: 300 } },
  incidente3: { visita: { x: 560, y: 262 } }, // a Têmis, na cabeceira
  incidente4: { visita: { x: 574, y: 300 } }, // a Mnemósine, com a memória dos erros
  agua:     { visita: { x: 447, y: 96 } },     // bebedouro
};

// Andar das equipes (ADR 0039): os titulares com subagentes sobem para um andar só deles, o último,
// com mesa maior e as mesas menores dos subagentes logo à frente. Os outros seguem 10 por andar.
const comuns = () => ORDEM.filter(n => !temEquipe(n));
const titulares = () => ORDEM.filter(temEquipe);
const andaresComuns = () => Math.max(1, Math.ceil(comuns().length / POR_ANDAR));
const pisoDasEquipes = () => (titulares().length ? andaresComuns() : -1);
const totalAndares = () => andaresComuns() + (titulares().length ? 1 : 0);
function distribuirMesas() {
  const lista = comuns();
  for (let piso = 0; piso < andaresComuns(); piso++) {
    const nomes = lista.slice(piso * POR_ANDAR, (piso + 1) * POR_ANDAR);
    const n = nomes.length;
    const cols = n <= 4 ? 2 : n <= 9 ? 3 : 4;
    const linhas = Math.ceil(n / cols);
    const cw = (ZONA.x1 - ZONA.x0) / cols;
    const ch = Math.min(120, (ZONA.y1 - ZONA.y0) / linhas);
    const y0 = ZONA.y0 + ((ZONA.y1 - ZONA.y0) - linhas * ch) / 2;
    nomes.forEach((nome, i) => {
      const c = i % cols, l = Math.floor(i / cols);
      const cy = Math.round(y0 + ch * l);
      const cx = Math.round(ZONA.x0 + cw * c + cw / 2), topo = cy + 44, larg = Math.round(Math.min(80, cw - 42));
      // sala do agente (ADR 0021): divisórias baixas em volta da mesa, porta na frente, corredor entre as salas
      const meia = Math.min(larg / 2 + 18, cw / 2 - 9);
      const sala = { x0: cx - meia, x1: cx + meia, y0: topo - 10, y1: topo + 46, porta: [cx - 15, cx + 15] };
      // o assento é alcançado pela lateral da mesa: o corredor entre a mesa e a divisória precisa caber
      // uma pessoa com folga (com 4 colunas as salas ficam estreitas; antes a lateral fechava e o A* desistia)
      MESAS[nome] = { cx, topo, corredor: cy + 92, piso, larg, sala, lado: (larg / 2 + meia) / 2, visita: { x: cx + 20, y: topo + 40 } };
    });
  }
  distribuirEquipes();
}
// cada titular numa coluna: a sala dele em cima (mesa maior) e, depois do corredor, a fileira de mesas menores
function distribuirEquipes() {
  for (const n of Object.keys(SUB_MESAS)) delete SUB_MESAS[n];
  const tits = titulares(), piso = pisoDasEquipes();
  if (!tits.length) return;
  const cols = Math.min(3, tits.length), linhas = Math.ceil(tits.length / cols);
  const cw = (ZONA.x1 - ZONA.x0) / cols, ALTURA = 162;
  const y0 = ZONA.y0 + Math.max(0, ((ZONA.y1 - ZONA.y0) - linhas * ALTURA) / 2);
  tits.forEach((nome, i) => {
    const c = i % cols, l = Math.floor(i / cols);
    const cy = Math.round(y0 + ALTURA * l);
    const cx = Math.round(ZONA.x0 + cw * c + cw / 2), topo = cy + 44, larg = Math.round(Math.min(108, cw - 56));
    const meia = Math.min(larg / 2 + 24, cw / 2 - 9);
    const sala = { x0: cx - meia, x1: cx + meia, y0: topo - 10, y1: topo + 46, porta: [cx - 15, cx + 15] };
    MESAS[nome] = { cx, topo, corredor: cy + 92, piso, larg, sala, lado: (larg / 2 + meia) / 2, visita: { x: cx + 20, y: topo + 40 }, equipe: true };
    const subs = EQUIPES[nome], passo = Math.min(56, (cw - 24) / subs.length);
    subs.forEach((s, k) => {
      SUB_MESAS[s] = { cx: Math.round(cx + (k - (subs.length - 1) / 2) * passo), sy: cy + 138, piso, larg: 32, titular: nome };
    });
  });
}

// pontos de um lugar, do ponto final até a entrada no corredor
// elevador: mesmo lugar em todos os andares (parede da direita)
const ELEVADOR = { x: 609, porta: 76, frente: 106 };
const POR_PISO = ['elevador', 'pausa', 'pausa2'];
function pontos(chave) {
  const [tipo, arg] = chave.split(':');
  if (tipo === 'mesa') {
    const m = MESAS[arg];
    const assento = { x: m.cx, y: m.topo + 10 };
    const lado = { x: m.cx - m.lado, y: assento.y };
    return [assento, lado, { x: lado.x, y: m.corredor }];
  }
  if (tipo === 'visita') return [MESAS[arg].visita]; // dentro da sala, na frente da mesa
  if (tipo === 'elevador') return [{ x: ELEVADOR.x, y: ELEVADOR.porta }, { x: ELEVADOR.x, y: ELEVADOR.frente }];
  if (tipo === 'pausa') return [+arg === 0 ? ESTACOES.cafe.visita : { x: 552, y: 388 }];
  if (tipo === 'pausa2') return [+arg === 0 ? ESTACOES.cafe2.visita : { x: 528, y: 390 }];
  return [ESTACOES[tipo].visita];
}
// estações do Jira, Zephyr, Jenkins e o quadro ficam no térreo
function pisoDe(chave) {
  const [tipo, arg] = chave.split(':');
  if (tipo === 'mesa' || tipo === 'visita') return MESAS[arg]?.piso ?? 0;
  return POR_PISO.includes(tipo) ? +arg : 0;
}
const existe = chave => {
  const [tipo, arg] = chave.split(':');
  if (tipo === 'mesa' || tipo === 'visita') return !!MESAS[arg];
  if (POR_PISO.includes(tipo)) return arg !== undefined && +arg >= 0 && +arg < totalAndares();
  return !!ESTACOES[tipo];
};
// ---------- caminhos (ADR 0020): A* numa grade do piso, desviando de mesas, móveis e paredes
// Cada andar tem seus obstáculos (retângulos da planta). O caminho é o mais curto em 8 direções,
// depois "esticado" (linha de visão) para ficar com poucos pontos e andar reto.
const CELULA = 4, FOLGA = 2;                  // tamanho da célula e distância mínima dos obstáculos
const GX = Math.ceil(640 / CELULA), GY = Math.ceil(400 / CELULA);
const retangulo = (x0, y0, x1, y1) => ({ x0, y0, x1, y1 });
// estantes nas paredes e luminárias de chão nos corredores (ADR 0021)
const ESTANTES = [retangulo(4, 104, 14, 176), retangulo(4, 296, 14, 372), retangulo(360, 64, 424, 74)];
function luminarias(piso) {
  const l = [{ x: 425, y: 150 }, { x: 425, y: 300 }, { x: 530, y: 150 }];
  const ms = ORDEM.filter(n => MESAS[n].piso === piso).map(n => MESAS[n]);
  const topo = Math.min(...ms.map(m => m.sala.y0), 400);
  for (const m of ms) if (m.sala.y0 === topo) l.push({ x: m.sala.x1 + 9, y: topo - 16 }); // corredor de cima, entre as salas
  return l.filter(p => p.x < 420 || p.x > 424);
}
function obstaculos(piso) {
  const r = [retangulo(-10, -10, 650, 64), retangulo(-10, -10, 4, 410), retangulo(-10, 398, 650, 410), retangulo(636, -10, 650, 410)];
  for (const n of ORDEM) {
    const m = MESAS[n];
    if (m.piso !== piso) continue;
    r.push(retangulo(m.cx - m.larg / 2, m.topo + 16, m.cx + m.larg / 2, m.topo + 32)); // mesa
    r.push(retangulo(m.cx - 9, m.topo, m.cx + 9, m.topo + 6));                         // cadeira
    const { x0, x1, y0, y1, porta } = m.sala;                                           // divisórias, com a porta na frente
    r.push(retangulo(x0, y0 - 1, x1, y0 + 1), retangulo(x0 - 1, y0, x0 + 1, y1), retangulo(x1 - 1, y0, x1 + 1, y1),
      retangulo(x0, y1 - 1, porta[0], y1 + 1), retangulo(porta[1], y1 - 1, x1, y1 + 1));
    r.push(retangulo(x0 + 2, y0 + 2, x0 + 12, y0 + 12), retangulo(x1 - 16, y0 + 2, x1 - 3, y0 + 9));             // mobília miúda: planta e estante baixa (ADR 0035)
  }
  for (const s of Object.values(SUB_MESAS)) {
    if (s.piso !== piso) continue;
    r.push(retangulo(s.cx - s.larg / 2, s.sy + 6, s.cx + s.larg / 2, s.sy + 16), retangulo(s.cx - 7, s.sy - 7, s.cx + 7, s.sy + 2)); // mesa menor e cadeira
  }
  for (const e of ESTANTES) r.push(retangulo(e.x0, e.y0, e.x1, e.y1));
  for (const l of luminarias(piso)) r.push(retangulo(l.x - 4, l.y - 4, l.x + 4, l.y + 4));
  const planta = (x, y) => retangulo(x - 7, y - 7, x + 7, y + 7);
  if (piso === 0) {
    r.push(retangulo(488, 66, 512, 84), retangulo(548, 64, 580, 88), retangulo(592, 170, 624, 202), retangulo(440, 64, 454, 80), // Jira, Zephyr, Jenkins, bebedouro
      retangulo(444, 348, 514, 366), retangulo(566, 352, 628, 378), planta(316, 72), planta(628, 140), planta(24, 380));        // sofá, café, plantas
    // sala de incidente: vidro nos quatro lados, com a porta na parede da esquerda (embaixo)
    const { x0, y0, x1, y1 } = SALA;
    // duas portas: embaixo, na parede da esquerda (corredor) e no fundo, à direita (lado do Jenkins)
    r.push(retangulo(x0, y0 - 1, 584, y0 + 1), retangulo(x1 - 1, y0, x1 + 1, y1), retangulo(x0, y1 - 1, x1, y1 + 1), retangulo(x0 - 1, y0, x0 + 1, 282));
    r.push(retangulo(486, 262, 572, 288));                                                                                         // mesa de reunião
  } else if (piso % 3 === 1) {
    r.push(retangulo(446, 120, 470, 140), retangulo(470, 228, 560, 256), retangulo(448, 350, 516, 372), retangulo(566, 352, 628, 378), planta(628, 140));
  } else {
    r.push(retangulo(470, 228, 560, 256), retangulo(444, 348, 514, 366), retangulo(566, 352, 628, 378), planta(450, 214), planta(628, 300));
  }
  return r;
}
const gradeCache = {};
function grade(piso, folga = FOLGA) {
  const chave = `${piso}|${ORDEM.length}|${folga}`;
  if (gradeCache[chave]) return gradeCache[chave];
  const livre = new Uint8Array(GX * GY).fill(1);
  for (const o of obstaculos(piso)) {
    const i0 = Math.max(0, Math.floor((o.x0 - folga) / CELULA)), i1 = Math.min(GX - 1, Math.ceil((o.x1 + folga) / CELULA) - 1);
    const j0 = Math.max(0, Math.floor((o.y0 - folga) / CELULA)), j1 = Math.min(GY - 1, Math.ceil((o.y1 + folga) / CELULA) - 1);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) livre[j * GX + i] = 0;
  }
  gradeCache[chave] = livre;
  return livre;
}
const celula = p => [Math.min(GX - 1, Math.max(0, Math.floor(p.x / CELULA))), Math.min(GY - 1, Math.max(0, Math.floor(p.y / CELULA)))];
// a célula livre mais perto (o assento fica entre a cadeira e a mesa, numa célula estreita)
function maisPerto(livre, [i, j]) {
  if (livre[j * GX + i]) return [i, j];
  for (let r = 1; r < 12; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const a = i + di, b = j + dj;
    if (a >= 0 && b >= 0 && a < GX && b < GY && livre[b * GX + a]) return [a, b];
  }
  return [i, j];
}
function visivel(livre, a, b) { // linha reta entre dois pontos sem passar por obstáculo
  const d = Math.hypot(b.x - a.x, b.y - a.y), n = Math.ceil(d / (CELULA / 2));
  for (let k = 1; k < n; k++) {
    const [i, j] = celula({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n });
    if (!livre[j * GX + i]) return false;
  }
  return true;
}
function caminhoNaGrade(piso, de, para, folga = FOLGA) {
  const livre = grade(piso, folga);
  const ini = maisPerto(livre, celula(de)), fim = maisPerto(livre, celula(para));
  const idx = ([i, j]) => j * GX + i;
  const custo = new Float32Array(GX * GY).fill(Infinity), veio = new Int32Array(GX * GY).fill(-1), fechado = new Uint8Array(GX * GY);
  const h = (i, j) => { const dx = Math.abs(i - fim[0]), dy = Math.abs(j - fim[1]); return Math.max(dx, dy) + 0.414 * Math.min(dx, dy); };
  // fila de prioridade (heap binário) com [prioridade, célula]
  const aberto = [];
  const subir = () => { let k = aberto.length - 1; while (k > 0) { const pai = (k - 1) >> 1; if (aberto[pai][0] <= aberto[k][0]) break; [aberto[pai], aberto[k]] = [aberto[k], aberto[pai]]; k = pai; } };
  const tirar = () => {
    const topo = aberto[0], ult = aberto.pop();
    if (aberto.length) { aberto[0] = ult; let k = 0; for (;;) { const a = 2 * k + 1, b = a + 1; let m = k; if (a < aberto.length && aberto[a][0] < aberto[m][0]) m = a; if (b < aberto.length && aberto[b][0] < aberto[m][0]) m = b; if (m === k) break; [aberto[m], aberto[k]] = [aberto[k], aberto[m]]; k = m; } }
    return topo;
  };
  aberto.push([h(...ini), idx(ini)]);
  custo[idx(ini)] = 0;
  const VIZ = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
  let achou = false;
  while (aberto.length) {
    const [, atual] = tirar();
    if (fechado[atual]) continue;
    fechado[atual] = 1;
    if (atual === idx(fim)) { achou = true; break; }
    const ci = atual % GX, cj = (atual - ci) / GX;
    for (const [di, dj, c] of VIZ) {
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= GX || nj >= GY) continue;
      const k = nj * GX + ni;
      if (!livre[k] || fechado[k]) continue;
      if (di && dj && (!livre[cj * GX + ni] || !livre[nj * GX + ci])) continue; // sem cortar quina
      const novo = custo[atual] + c;
      if (novo < custo[k]) { custo[k] = novo; veio[k] = atual; aberto.push([novo + h(ni, nj), k]); subir(); }
    }
  }
  // sem caminho com folga: tenta encostando nos móveis; só em último caso vai direto (e um teste cobre isso)
  if (!achou) return folga > 0 ? caminhoNaGrade(piso, de, para, 0) : [para];
  const pontosGrade = [];
  for (let k = idx(fim); k !== -1; k = veio[k]) { const i = k % GX; pontosGrade.push({ x: i * CELULA + CELULA / 2, y: (k - i) / GX * CELULA + CELULA / 2 }); }
  pontosGrade.reverse();
  // estica: de cada ponto, pula para o mais distante ainda visível
  const saida = [];
  let base = de, k = 0;
  while (k < pontosGrade.length - 1) {
    let longe = k + 1;
    for (let q = pontosGrade.length - 1; q > k + 1; q--) if (visivel(livre, base, pontosGrade[q])) { longe = q; break; }
    saida.push(pontosGrade[longe]); base = pontosGrade[longe]; k = longe;
  }
  if (saida.length) saida.pop();
  saida.push(para); // termina no ponto exato (assento, estação)
  return saida;
}
// na mesa, o assento fica entre a cadeira e a mesa: entra e sai pela lateral mais perto do destino
function ladosDe(chave) {
  const [tipo, arg] = chave.split(':');
  if (tipo !== 'mesa') return [pontos(chave)[0]];
  const m = MESAS[arg], y = m.topo + 10;
  return [{ x: m.cx - m.lado, y }, { x: m.cx + m.lado, y }];
}
const comprimento = (ini, cam) => cam.reduce((s, q, k) => s + Math.hypot(q.x - (k ? cam[k - 1] : ini).x, q.y - (k ? cam[k - 1] : ini).y), 0);
function rota(de, para) {
  const A = pontos(de)[0], B = pontos(para)[0];
  let melhor = null;
  for (const sai of ladosDe(de)) for (const chega of ladosDe(para)) {
    const cam = [...(de.startsWith('mesa:') ? [sai] : []), ...caminhoNaGrade(pisoDe(para), sai, chega), ...(para.startsWith('mesa:') ? [B] : [])];
    const c = comprimento(A, cam);
    if (!melhor || c < melhor.c) melhor = { c, cam };
  }
  return melhor.cam;
}
