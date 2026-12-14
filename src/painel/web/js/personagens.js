// Painel · personagens: os agentes em pixel art (chibi de 16 x 24, ADR 0035), poses, o que carregam
// e, por cima da arte, os balões e os ícones (texto nítido).
'use strict';

// ================================================================== estado de um personagem para o desenho
// piscar: cada um no seu intervalo (3 a 6 s), 120 ms de olho fechado e, de vez em quando, piscada dupla
function piscando(nome, t) {
  const h = hash(nome), periodo = 3000 + (h % 3000), fase = (t + h * 37) % periodo;
  return fase < 120 || ((Math.floor((t + h * 37) / periodo) + h) % 4 === 0 && fase > 260 && fase < 380);
}
// o que ele está fazendo agora
function postura(a, s, t) {
  if (t < a.pulaAte) return 'comemorando';
  if (a.pose === 'andando') return 'andando';
  if (t < (a.alongarAte || 0)) return 'alongando'; // depois de um build longo: estica os braços
  if (dormindo(a.nome)) return 'dormindo';
  if (a.pose === 'sentado') {
    // a Têmis levanta a mão enquanto alguma story espera aprovação
    if (a.nome === 'Têmis' && Object.values(fluxos).some(o => o.aguardando && !o.aprovado)) return 'pedindo';
    if (s.situacao === 'trabalhando') return 'digitando';
    // vida na mesa, sem levantar: um gole de café, um alongamento, uma olhada no celular (cada um no seu ritmo)
    const ciclo = ((t / 1000) + (hash(a.nome) % 17)) % 17;
    if (ciclo < 2.6) return 'cafezinho';
    if (ciclo > 9 && ciclo < 10.8) return 'alongando';
    if (ciclo > 13 && ciclo < 15.2) return 'celular';
    return 'sentado';
  }
  // no café, em pé: um gole, depois uma olhada no celular (cada um no seu ritmo)
  if (String(a.local || '').startsWith('pausa')) return ((t / 1000) + (hash(a.nome) % 11)) % 11 < 5.5 ? 'cafezinho' : 'celular';
  return 'em_pe';
}
// quadro da animação de cada pose (pixel art: poucos quadros, trocados no ritmo da pose)
const RITMO_POSE = { andando: 0, digitando: 120, cafezinho: 700, alongando: 420, comemorando: 160, celular: 900, dormindo: 900, pedindo: 300, sentado: 1400, em_pe: 1400 };
function quadroDaPose(pose, a, t) {
  switch (pose) {
    case 'andando': return Math.floor((a.fase || 0) / 1.6) % 4; // passos pela distância andada
    case 'digitando': return Math.floor((t + hash(a.nome) * 13) / RITMO_POSE.digitando) % 4;
    default: return Math.floor((t + hash(a.nome) * 31) / (RITMO_POSE[pose] || 800)) % 2;
  }
}
// para onde olhar: quem está sentado acompanha o mensageiro quando ele passa perto
function olharPara(a, t) {
  const m = MENSAGEIRO();
  if (m && m !== a.nome && a.pose === 'sentado') {
    const h = atores[m];
    if (h.piso === a.piso && !h.oculto && Math.hypot(h.x - a.x, h.y - a.y) < 95) { const d = (h.x - h.y) - (a.x - a.y); return d > 8 ? 1 : d < -8 ? -1 : 0; }
  }
  const s = Math.sin(t / 1800 + hash(a.nome));
  return s > 0.7 ? 1 : s < -0.7 ? -1 : 0;
}

// ================================================================== o boneco: 16 x 24 pixels, desenhado camada por camada
// paleta de cada agente (pele, cabelo, roupa) com sombra e luz
const PALETAS = new Map();
function paletaDe(nome, camisa) {
  const chave = `${nome}|${camisa}`;
  let p = PALETAS.get(chave);
  if (p) return p;
  const d = perfil(nome), pele = d.pele || '#E8B98F', cabelo = d.cabelo || '#2A2433', calca = d.calca || '#3A3F55';
  p = {
    o: CONTORNO, s: pele, S: tom(pele, -0.18), r: misturar(pele, '#FF7A7A', 0.38), m: tom(pele, -0.45), M: '#7A2E35',
    h: cabelo, H: tom(cabelo, -0.28), L: tom(cabelo, 0.32), t: camisa, T: tom(camisa, -0.25), U: tom(camisa, 0.25),
    b: calca, B: tom(calca, -0.3), k: '#22202A', w: '#F4F2EA', e: '#1D1826', z: '#7FC6EF',
  };
  PALETAS.set(chave, p);
  if (PALETAS.size > 200) PALETAS.delete(PALETAS.keys().next().value);
  return p;
}
// o: { pose, quadro, costas, espelho, sentado, piscando, humor (-1 preocupado, 0, 1 contente), olhar, carga }
function bonecoPx(nome, ox, oy, o) {
  const d = perfil(nome), estilo = d.extra || 'padrao';
  const C = paletaDe(nome, o.camisa || d.cor);
  const p = (x, y, k) => px(ox + (o.espelho ? 15 - x : x), oy + y, C[k] || k);
  const faixa = (x0, x1, y0, y1, k) => { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) p(x, y, k); };
  const { pose, quadro, costas, sentado } = o;
  const andando = pose === 'andando', passo = andando ? [0, 1, 0, -1][quadro % 4] : 0;
  const sobe = andando && passo !== 0 ? -1 : 0; // o corpo sobe um pixel a cada passo
  // pernas e sapatos (sentado: atrás da mesa)
  if (!sentado) {
    for (let y = 19; y <= 22; y++) {
      const ergueE = passo === 1 && y === 22, ergueD = passo === -1 && y === 22;
      p(4, y, 'o'); if (!ergueE) { p(5, y, 'b'); p(6, y, 'b'); p(7, y, 'B'); } p(8, y, 'B'); if (!ergueD) { p(9, y, 'b'); p(10, y, 'b'); } p(11, y, 'o');
    }
    faixa(4, 7, passo === 1 ? 22 : 23, passo === 1 ? 22 : 23, 'k'); faixa(8, 11, passo === -1 ? 22 : 23, passo === -1 ? 22 : 23, 'k');
  }
  const Y = sobe; // deslocamento do corpo inteiro
  // braço caído de um lado (desenhado antes ou depois do tronco), com a mão
  const bracoCaido = (lado, balanca = 0) => {
    const x = lado < 0 ? 3 : 12, fora = lado < 0 ? 2 : 13;
    for (let y = 13; y <= 16 + balanca; y++) { p(x, y + Y, y === 13 ? 'U' : 't'); p(fora, y + Y, 'o'); }
    p(x, 17 + balanca + Y, 's'); p(fora, 17 + balanca + Y, 'o'); p(x, 18 + balanca + Y, 'o');
  };
  // tronco
  for (let y = 12; y <= 18; y++) for (let x = 4; x <= 11; x++) {
    const borda = x === 4 || x === 11 || y === 18;
    p(x, y + Y, borda ? 'o' : x >= 9 ? 'T' : y === 12 ? 'U' : 't');
  }
  if (!costas) {
    p(7, 12 + Y, 'w'); p(8, 12 + Y, 'w'); p(7, 13 + Y, 'T'); // gola
    if (estilo === 'hefesto') faixa(6, 9, 14 + Y, 17 + Y, '#7F4F24'); // avental
    else if (estilo === 'zeus') faixa(5, 10, 16 + Y, 16 + Y, '#E9B52F'); // cinto dourado
    else { p(6, 14 + Y, 'w'); p(6, 15 + Y, 'w'); p(6, 13 + Y, d.cor === '#FFFFFF' ? 'T' : 'U'); } // crachá
    if (estilo === 'temis') for (let y = 13; y <= 17; y++) p(8, y + Y, '#E9B52F');
  }
  // braços conforme a pose (os que ficam por cima da cabeça vêm no fim)
  const bal = andando ? (quadro % 2) : 0;
  switch (pose) {
    case 'digitando': case 'sentado': case 'dormindo': {
      // antebraços para a frente; as mãos batem no teclado (digitando) ou descansam
      const mE = pose === 'digitando' ? (quadro === 1 ? -1 : 0) : 0, mD = pose === 'digitando' ? (quadro === 3 ? -1 : 0) : 0;
      for (const [x, fora] of [[3, 2], [12, 13]]) { p(x, 13 + Y, 'U'); p(x, 14 + Y, 't'); p(fora, 13 + Y, 'o'); p(fora, 14 + Y, 'o'); }
      p(4, 15 + Y, 't'); p(11, 15 + Y, 't'); p(3, 15 + Y, 'o'); p(12, 15 + Y, 'o');
      p(5, 16 + mE + Y, 's'); p(10, 16 + mD + Y, 's'); p(4, 16 + Y, 'o'); p(11, 16 + Y, 'o');
      break;
    }
    case 'cafezinho': {
      bracoCaido(-1);
      // a caneca vai e volta da boca
      const gole = quadro % 2;
      p(12, 13 + Y, 'U'); p(13, 13 + Y, 'o'); p(12, 12 + Y, 't'); p(11, 11 + Y - gole, 's');
      for (let y = 8 - gole; y <= 10 - gole; y++) { p(11, y + Y, 'w'); p(12, y + Y, 'w'); }
      p(13, 9 - gole + Y, 'w'); p(11, 8 - gole + Y, '#3B2618');
      if (!gole) p(12, 6 + Y, '#C9C6D4');
      break;
    }
    case 'celular': {
      for (const [x, fora] of [[3, 2], [12, 13]]) { p(x, 13 + Y, 'U'); p(x, 14 + Y, 't'); p(fora, 13 + Y, 'o'); p(fora, 14 + Y, 'o'); }
      faixa(6, 9, 13 + Y, 16 + Y, '#2A2433'); faixa(7, 8, 14 + Y, 15 + Y, quadro % 2 ? '#9FD1F2' : '#BFE3F2');
      p(5, 15 + Y, 's'); p(10, 15 + Y, 's');
      break;
    }
    case 'alongando': case 'comemorando': break; // braços para cima, depois da cabeça
    case 'pedindo': bracoCaido(-1); break;
    default:
      if (o.carga && !costas) { // segura o item na frente do peito
        for (const [x, fora] of [[3, 2], [12, 13]]) { p(x, 13 + Y, 'U'); p(x, 14 + Y, 't'); p(fora, 13 + Y, 'o'); p(fora, 14 + Y, 'o'); }
      } else { bracoCaido(-1, bal); bracoCaido(1, 1 - bal); }
  }
  // cabeça (cai um pouco quando dorme ou olha o celular)
  const cy = Y + (pose === 'dormindo' ? 2 : pose === 'celular' ? 1 : 0);
  for (let y = 2; y <= 11; y++) for (let x = 3; x <= 12; x++) {
    if ((y === 2 || y === 11) && (x === 3 || x === 12)) continue;
    const borda = x === 3 || x === 12 || y === 2 || y === 11 || ((y === 3 || y === 10) && (x === 3 || x === 12));
    p(x, y + cy, borda ? 'o' : x >= 10 && y > 5 ? 'S' : 's');
  }
  p(4, 2 + cy, 'o'); p(11, 2 + cy, 'o'); p(4, 11 + cy, 'o'); p(11, 11 + cy, 'o');
  if (!costas) rosto(p, estilo, cy, o);
  cabelo(p, faixa, estilo, cy, costas, o);
  // braços para cima (2 pixels de largura), por cima do cabelo
  const bracoAlto = (lado, topo, desvio = 0) => {
    for (let y = topo; y <= 13; y++) for (const c of [1, 2]) { const x = y < 8 ? c + desvio : c; p(lado < 0 ? x : 15 - x, y + Y, y <= topo ? 's' : c === 1 ? 'T' : 't'); }
    for (let y = topo - 1; y <= 13; y++) { const x0 = y < 8 ? desvio : 0; p(lado < 0 ? x0 : 15 - x0, y + Y, 'o'); if (y < 11) p(lado < 0 ? x0 + 3 : 12 - x0, y + Y, 'o'); }
  };
  if (pose === 'alongando') { const alto = quadro % 2; bracoAlto(-1, 1 - alto); bracoAlto(1, 1 - alto); }
  if (pose === 'comemorando') { bracoAlto(-1, 1, quadro % 2); bracoAlto(1, 1, 1 - (quadro % 2)); }
  if (pose === 'pedindo') bracoAlto(1, 0, quadro % 2);
  // gota de suor quando dá erro
  if (o.humor < 0 && !costas) { p(13, 4 + cy, 'z'); p(13, 5 + cy, 'z'); p(14, 5 + cy, 'z'); }
}
function rosto(p, estilo, cy, o) {
  const ol = o.olhar || 0, fechado = o.piscando || o.pose === 'dormindo';
  if (estilo === 'temis') { // venda nos olhos
    for (let x = 3; x <= 12; x++) { p(x, 6 + cy, 'w'); p(x, 7 + cy, x === 3 || x === 12 ? 'o' : 'w'); }
    p(13, 7 + cy, 'w'); p(14, 8 + cy, 'w');
  } else if (fechado) { for (const x of [5, 6, 9, 10]) p(x + ol, 8 + cy, 'e'); }
  else {
    for (const x of [5, 6, 9, 10]) { p(x + ol, 7 + cy, 'e'); p(x + ol, 8 + cy, 'e'); }
    p(5 + ol, 7 + cy, 'w'); p(9 + ol, 7 + cy, 'w'); // brilho no olho
  }
  if (o.humor < 0) { p(5, 5 + cy, 'e'); p(6, 6 + cy, 'e'); p(10, 5 + cy, 'e'); p(9, 6 + cy, 'e'); } // sobrancelhas preocupadas
  p(4, 9 + cy, 'r'); p(11, 9 + cy, 'r');
  if (o.humor > 0 || o.pose === 'pedindo' || o.pose === 'comemorando') { p(7, 10 + cy, 'M'); p(8, 10 + cy, 'M'); p(6, 9 + cy, 'm'); p(9, 9 + cy, 'm'); }
  else if (o.humor < 0) { p(7, 10 + cy, 'm'); p(8, 10 + cy, 'm'); p(6, 10 + cy, 'm'); }
  else { p(7, 10 + cy, 'm'); p(8, 10 + cy, 'm'); }
}
// o traço de cada agente na cabeça (de frente e de costas)
function cabelo(p, faixa, estilo, cy, costas, o) {
  const base = (k = 'h') => { // cabelo cobrindo o alto da cabeça e as têmporas
    faixa(4, 11, 1 + cy, 1 + cy, 'o'); faixa(3, 12, 2 + cy, 4 + cy, k); faixa(3, 3, 5 + cy, 7 + cy, k); faixa(12, 12, 5 + cy, 7 + cy, k);
    p(5, 2 + cy, 'L'); p(6, 2 + cy, 'L'); p(7, 2 + cy, 'L');
    if (!costas) { p(4, 5 + cy, k); p(11, 5 + cy, k); p(8, 5 + cy, k); } // franja
    else faixa(3, 12, 5 + cy, 9 + cy, k); // de costas: o cabelo cobre a nuca
  };
  switch (estilo) {
    case 'zeus':
      base();
      if (!costas) { // barba branca até o peito, com a boca aparecendo
        for (let y = 9; y <= 14; y++) for (let x = 4 + Math.max(0, y - 11); x <= 11 - Math.max(0, y - 11); x++) if (!(y === 10 && (x === 7 || x === 8))) p(x, y + cy, y === 9 ? 'L' : 'h');
      }
      p(3, 3 + cy, '#3F8F4A'); p(4, 2 + cy, '#3F8F4A'); p(11, 2 + cy, '#3F8F4A'); p(12, 3 + cy, '#3F8F4A'); p(7, 1 + cy, '#E9B52F'); p(8, 1 + cy, '#E9B52F'); // louros
      break;
    case 'atena': // elmo de bronze com crista vermelha; cabelo saindo pelos lados
      faixa(4, 11, 1 + cy, 1 + cy, 'o'); faixa(3, 12, 2 + cy, 4 + cy, '#B58A2A'); faixa(4, 11, 2 + cy, 2 + cy, '#D9B24A'); faixa(3, 12, 5 + cy, 5 + cy, '#8F6A1D');
      if (costas) faixa(3, 12, 6 + cy, 9 + cy, '#B58A2A');
      for (let y = -3; y <= 0; y++) { p(7, y + cy, '#C0392B'); p(8, y + cy, '#C0392B'); }
      p(6, -2 + cy, '#A5291D'); p(9, -2 + cy, '#A5291D'); p(6, -1 + cy, '#A5291D'); p(9, -1 + cy, '#A5291D');
      faixa(3, 3, 6 + cy, 11 + cy, 'h'); faixa(12, 12, 6 + cy, 12 + cy, 'h');
      break;
    case 'hermes': { // cabelo castanho e asinhas que batem
      base('#3E2A1E');
      const bate = Math.floor(performance.now() / 160) % 2;
      for (const [x, y] of [[0, 2 - bate], [1, 2], [1, 3], [2, 3], [2, 4], [1, 4], [0, 5 + bate]]) { p(x, y + cy, 'w'); p(15 - x, y + cy, 'w'); }
      p(2, 2 + cy, '#C9C2D8'); p(13, 2 + cy, '#C9C2D8');
      break;
    }
    case 'hefesto': // óculos de solda na testa e barba curta
      base('#3A2A22');
      faixa(3, 12, 4 + cy, 4 + cy, '#4B4F58');
      if (!costas) { p(5, 4 + cy, '#9FD8E8'); p(6, 4 + cy, '#9FD8E8'); p(9, 4 + cy, '#9FD8E8'); p(10, 4 + cy, '#9FD8E8'); for (let y = 9; y <= 11; y++) for (let x = 4; x <= 11; x++) if (!(y === 10 && (x === 7 || x === 8))) p(x, y + cy, '#3A2A22'); }
      break;
    case 'argos': { // faixa roxa com três olhos que olham em volta
      base('#1F1F2E');
      faixa(3, 12, 4 + cy, 4 + cy, '#7A3E9D');
      if (!costas) { const olha = Math.floor(performance.now() / 700) % 3 - 1; for (const x of [5, 7, 10]) { p(x, 4 + cy, 'w'); p(x + (olha > 0 ? 1 : 0), 4 + cy, x === 7 ? 'e' : 'w'); } p(6 + olha, 4 + cy, 'e'); }
      break;
    }
    case 'temis': // cabelo longo escuro
      base(); faixa(2, 3, 5 + cy, 15 + cy, 'h'); faixa(12, 13, 5 + cy, 15 + cy, 'h'); p(2, 15 + cy, 'o'); p(13, 15 + cy, 'o');
      if (costas) faixa(3, 12, 9 + cy, 15 + cy, 'h');
      break;
    case 'hestia': { // coque com uma chama em cima
      base('#4A2A1C'); faixa(6, 9, -1 + cy, 1 + cy, '#4A2A1C'); p(6, -1 + cy, 'o'); p(9, -1 + cy, 'o');
      const fogo = Math.floor(performance.now() / 140) % 2;
      p(9 + fogo, -2 + cy, '#F2A13A'); p(10, -3 + cy - fogo, '#FFD27A');
      break;
    }
    case 'cairos': // careca atrás e um topete na frente (a oportunidade se agarra pela frente)
      faixa(3, 12, 4 + cy, 4 + cy, '#B5872F');
      if (!costas) { p(7, 1 + cy, 'h'); p(8, 0 + cy, 'h'); p(8, 1 + cy, 'h'); p(9, 1 + cy, 'h'); p(8, 2 + cy, 'h'); p(7, 3 + cy, 'h'); p(8, 3 + cy, 'h'); }
      break;
    case 'talos': { // o gigante de bronze: cabeça lisa de metal, aro rebitado e o brilho do bronze
      faixa(4, 11, 1 + cy, 1 + cy, 'o'); faixa(3, 12, 2 + cy, 4 + cy, '#8A5523');
      faixa(3, 12, 5 + cy, 5 + cy, '#5A3414');
      for (const x of [4, 7, 10]) p(x, 5 + cy, '#F2C78A'); // rebites
      if (!costas) { p(5, 2 + cy, '#E8B877'); p(6, 2 + cy, '#E8B877'); p(5, 3 + cy, '#C9914F'); } // brilho do metal
      else { faixa(3, 12, 6 + cy, 9 + cy, '#8A5523'); for (let y = 6; y <= 9; y++) p(7, y + cy, '#E5484D'); } // a veia única do mito, nas costas
      break;
    }
    case 'eco': // cabelo longo com coroa de folhas
      base('#6B4A2E'); faixa(2, 3, 5 + cy, 13 + cy, '#6B4A2E'); faixa(12, 13, 5 + cy, 13 + cy, '#6B4A2E');
      for (let x = 3; x <= 12; x++) p(x, 2 + cy, x % 2 ? '#5FAF6E' : '#3E8E57');
      if (costas) faixa(3, 12, 9 + cy, 13 + cy, '#6B4A2E');
      break;
    case 'jano': // faixa dourada com medalhão
      base('#2E2A26'); faixa(3, 12, 4 + cy, 4 + cy, '#C9A24A'); if (!costas) { p(7, 4 + cy, '#F2D27A'); p(8, 4 + cy, '#F2D27A'); }
      break;
    case 'iris': // arco-íris na cabeça
      base('#2A2433');
      faixa(5, 10, 0 + cy, 0 + cy, '#E4572E'); faixa(4, 11, 1 + cy, 1 + cy, '#F2C14E'); faixa(3, 12, 2 + cy, 2 + cy, '#3FA7D6');
      break;
    case 'mnemosine': // coque grisalho e óculos redondos
      base('#9A97A8'); faixa(6, 9, -2 + cy, 1 + cy, '#B7B4C7'); p(6, -2 + cy, 'o'); p(9, -2 + cy, 'o');
      if (!costas) for (const x0 of [4, 8]) { p(x0, 6 + cy, '#3A2E4A'); p(x0 + 3, 6 + cy, '#3A2E4A'); p(x0, 9 + cy, '#3A2E4A'); p(x0 + 3, 9 + cy, '#3A2E4A'); p(x0 + 1, 6 + cy, '#3A2E4A'); p(x0 + 2, 9 + cy, '#3A2E4A'); }
      break;
    default: base();
  }
}
// itens que passam de mão em mão (pixels de arte, centrados em cx, cy)
function itemPx(tipo, cx, cy) {
  const R = (dx, dy, w, h, c) => ret(cx + dx, cy + dy, w, h, c), Q = (dx, dy, c) => px(cx + dx, cy + dy, c);
  switch (tipo) {
    case 'bilhete': R(-2, -2, 5, 4, '#FFFFFF'); R(-1, -1, 3, 1, '#9AA1AD'); break;
    case 'envelope': R(-3, -2, 7, 5, '#FFFFFF'); Q(-2, -1, '#C9C2D8'); Q(-1, 0, '#C9C2D8'); Q(0, 1, '#E5484D'); Q(1, 0, '#C9C2D8'); Q(2, -1, '#C9C2D8'); break;
    case 'cartao': R(-2, -2, 5, 4, '#2F9E6B'); R(-1, -1, 3, 1, '#E8F4E0'); R(-1, 1, 2, 1, '#E8F4E0'); break;
    case 'caixa': R(-3, -3, 7, 6, '#C99A5B'); R(-3, -3, 7, 1, '#E0B577'); R(0, -3, 1, 6, '#8B5A2B'); R(-3, 2, 7, 1, '#8B5A2B'); break;
    case 'relatorio': R(-3, -4, 6, 8, '#FFFFFF'); ['#2F9E6B', '#2F9E6B', '#E5484D', '#C9C2D8'].forEach((c, k) => R(-2, -3 + k * 2, 3 + (k % 2), 1, c)); break;
  }
}
// com mais de uma story no escritório, cada papel leva a etiqueta (e a cor) da sua story (texto nítido, por cima)
const etiquetasDeItens = [];
function etiquetaDaStory(story, x, y) {
  if (!story || Object.keys(fluxos).filter(k => !fluxos[k].fim || k === story).length < 2) return;
  const w = larguraTexto(story, 6) + 8;
  rr(x - w / 2, y, w, 9, 4.5, fluxos[story]?.cor || corDaStory(story));
  escrever(story, x, y + 4.8, '#FFFFFF', 6, 700);
}
// item na tela (voando entre mesas ou na mão), em pixels de arte, e a etiqueta guardada para o texto por cima
function item(tipo, ax, ay, story = null) {
  marcandoBoneco = true; itemPx(tipo, ax, ay); marcandoBoneco = false;
  if (story) { const [lx, ly] = logico([ax, ay]); etiquetasDeItens.push([story, lx, ly + 6]); }
}

// ================================================================== o personagem na cena
function desenharAtor(a, t) {
  const s = estado[a.nome];
  const pose = postura(a, s, t), quadroPose = quadroDaPose(pose, a, t);
  const sentado = a.pose === 'sentado';
  const costas = pose === 'andando' && (a.vy ?? 0) < -0.15;
  const espelho = pose === 'andando' ? (a.vx ?? 1) < 0 : false;
  const pulo = pose === 'comemorando' ? Math.round(Math.abs(Math.sin(t / 150)) * (sentado ? 2 : 6)) : 0;
  const [ax, ay] = pa(a.x, a.y, 0);
  const ox = ax - 8, oy = ay - 24 - pulo;
  const erro = s.situacao === 'erro';
  // sombra no chão (de pé)
  if (!sentado) elipsePx(ax, ay - 1, 5, 2, '#000000', { mistura: 0.35 });
  marcandoBoneco = true;
  bonecoPx(a.nome, ox, oy, {
    pose, quadro: quadroPose, costas, espelho, sentado, carga: a.carregando,
    camisa: erro && Math.floor(t / 300) % 2 ? '#E5484D' : null,
    piscando: piscando(a.nome, t),
    humor: erro ? -1 : pose === 'comemorando' || s.situacao === 'ok' ? 1 : 0,
    olhar: pose === 'celular' || pose === 'digitando' || costas ? 0 : olharPara(a, t),
  });
  marcandoBoneco = false;
  // o que ele carrega fica na frente do peito (de costas, escondido pelo corpo)
  if (a.carregando && !costas) item(a.carregando, ax, oy + 16, a.etiqueta);
  const [xl, topo] = logico([ax, oy]);
  a.xTela = xl;
  a.topoTela = topo + 2;
  a.centroTela = logico([ax, oy + (sentado ? 11 : 13)])[1];
}

// ================================================================== balões e ícones sobre a cabeça (texto nítido)
// ícones dos assuntos (grade de 24): aparecem no balão de fala
const ASSUNTOS = {
  story: new Path2D('M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7'), cenario: new Path2D('M4 7h12v13H4zM8 4h12v13'),
  caso: new Path2D('M8 3h8v3H8zM6 5H5v16h14V5h-1M9 14l2 2 4-4'), build: new Path2D('M14 4l6 6-3 3-6-6zM11 9 3 17l3 3 8-8'),
  bug: new Path2D('M8 10h8v6a4 4 0 0 1-8 0zM9 10a3 3 0 0 1 6 0M3 14h5M16 14h5M5 8l3 2M19 8l-3 2M5 20l3-2M19 20l-3-2'),
  alerta: new Path2D('M12 3 22 20H2zM12 9v5M12 17v.5'), revisao: new Path2D('M12 3 20 6v6c0 5-4 8-8 9-4-1-8-4-8-9V6zM8 12l3 3 5-5'),
  fim: new Path2D('M5 21V4M5 4h11l-2 4 2 4H5'), pedido: new Path2D('M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5'),
  aviso: new Path2D('M3 10v4h4l5 4V6L7 10zM15 9c1.5 1.5 1.5 4.5 0 6M18 6c3 3 3 9 0 12'), monitor: new Path2D('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 .01 0'),
};
// tempo da etapa em curso da story do balão ("2/5 · 3,4 s"), enquanto ela roda
function tempoDaEtapa(story) {
  const f = (story && fluxos[story]) || fluxo; // sem story no evento: a story em foco
  const tt = f && !f.fim && f.etapa ? f.tempos?.[f.etapa] : null;
  if (!tt || tt.fim != null) return null;
  const s = Math.max(0, (agora() - tt.inicio) / 1000);
  return `${f.etapa}/5 · ${s < 60 ? `${s.toFixed(1).replace('.', ',')} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`}`;
}
function bolha(a, t) {
  const b = a.bolha;
  if (!b || t > b.ate || a.topoTela == null) return false;
  const cores = { fala: ['#FFFFFF', '#CFC7E3', '#2A2433'], ok: ['#E7F6EE', '#2F9E6B', '#1E5C40'], erro: ['#FDECEC', '#E5484D', '#8A1F22'], alerta: ['#FFF6DD', '#E9B52F', '#6B4E00'] }[b.tipo] || ['#FFFFFF', '#CFC7E3', '#2A2433'];
  const ic = ASSUNTOS[b.assunto], tempo = tempoDaEtapa(b.story);
  const wt = Math.ceil(larguraTexto(b.texto, 9.5)), wTempo = tempo ? Math.ceil(larguraTexto(tempo, 7, 700)) + 10 : 0;
  const w = wt + 18 + (ic ? 15 : 0) + (tempo ? wTempo + 6 : 0), h = 20;
  const x = Math.max(4, Math.min(LW - w - 4, a.xTela - w / 2)), y = Math.max(4, a.topoTela - h - 8);
  g.save(); g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 0; g.shadowOffsetY = 2;
  rr(x, y, w, h, 6, cores[0], cores[1], 1.4); g.restore();
  const cx = Math.max(x + 10, Math.min(x + w - 10, a.xTela));
  g.fillStyle = cores[0]; g.strokeStyle = cores[1]; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(cx - 5, y + h - 0.5); g.lineTo(cx, y + h + 6); g.lineTo(cx + 5, y + h - 0.5); g.fill(); g.stroke();
  g.fillStyle = cores[0]; g.fillRect(cx - 4, y + h - 2, 8, 2.2);
  let tx = x + 9;
  if (ic) { g.save(); g.translate(tx, y + 4.5); g.scale(0.46, 0.46); g.strokeStyle = cores[1]; g.lineWidth = 2.6; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(ic); g.restore(); tx += 15; }
  escrever(b.texto, tx, y + h / 2 + 0.5, cores[2], 9.5, 600, 'left');
  if (tempo) { const px0 = tx + wt + 6; rr(px0, y + 4, wTempo, 12, 6, cores[1] + '22'); escrever(tempo, px0 + wTempo / 2, y + 10.4, cores[2], 7, 700); }
  return true;
}
function icone(a, t) {
  if (a.topoTela == null) return;
  const s = estado[a.nome];
  const x = a.xTela + 12, y = a.topoTela - 4;
  if (a.emote && t < a.emote.ate) { circ(x - 12, y - 6, 8, '#F5C542'); escrever('!', x - 12, y - 5.5, '#5C3D00', 11, 800); return; }
  if (dormindo(a.nome)) { const f = Math.floor(t / 700) % 3; escrever('z', x, y - f * 3, '#8E86A8', 9, 700); escrever('Z', x + 6, y - 7 - f * 3, '#8E86A8', 12, 700); return; }
  if (a.pose !== 'sentado') return;
  if (s.situacao === 'ok') { circ(x, y, 7, '#2F9E6B'); g.strokeStyle = '#FFFFFF'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x - 1, y + 2.5); g.lineTo(x + 3.5, y - 2.5); g.stroke(); }
  else if (s.situacao === 'erro') { circ(x, y, 7, '#E5484D'); escrever('!', x, y + 0.5, '#FFFFFF', 10, 800); }
}

// ================================================================== subagentes (ADR 0039): sentados na mesa menor, sem andar pela planta
function desenharSubagente(nome, t) {
  const m = SUB_MESAS[nome], s = estado[nome];
  const trabalhando = s.situacao === 'trabalhando';
  const pose = trabalhando ? 'digitando' : 'sentado';
  const [ax, ay] = pa(m.cx, m.sy, 0);
  const oy = ay - 24;
  marcandoBoneco = true;
  bonecoPx(nome, ax - 8, oy, {
    pose, quadro: quadroDaPose(pose, { nome }, t), sentado: true,
    camisa: s.situacao === 'erro' && Math.floor(t / 300) % 2 ? '#E5484D' : null,
    piscando: piscando(nome, t), humor: s.situacao === 'erro' ? -1 : s.situacao === 'ok' ? 1 : 0, olhar: 0,
  });
  marcandoBoneco = false;
  const [xl, topo] = logico([ax, oy]);
  m.xTela = xl; m.topoTela = topo + 2; m.centroTela = logico([ax, oy + 11])[1];
}
