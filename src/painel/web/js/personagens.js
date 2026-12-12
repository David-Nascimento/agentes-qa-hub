// Painel · personagens: corpo, cabeça, poses e o que eles carregam.
'use strict';

// ---------- personagens vetoriais (traço de cada agente; quem não é conhecido ganha cabelo e cores do nome)
const PELE_PADRAO = '#E8B98F';
const ICONES = {
  zeus: new Path2D('M13 2 4 14h7l-1 8 9-12h-7z'), atena: new Path2D('M5 19c0-9 6-14 14-14 0 8-5 14-14 14zM5 19 14 10'),
  hermes: new Path2D('M3 15c5 0 9-3 11-9 1 5 4 8 7 9-3 2-6 3-10 3-4 0-6-1-8-3z'), hefesto: new Path2D('M14 4l6 6-3 3-6-6zM11 9 3 17l3 3 8-8'),
  argos: new Path2D('M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z'), temis: new Path2D('M12 3v18M7 21h10M4 7h16M4 7 2 13h4zM20 7l-2 6h4z'),
  iris: new Path2D('M12 3 21 19H3z'), mnemosine: new Path2D('M4 5c3-1 6-1 8 1 2-2 5-2 8-1v14c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v14'),
  hestia: new Path2D('M12 3c3 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3 0-2-1-4 0-7z'),
  jano: new Path2D('M8 9a4 4 0 1 0 0.01 0zM12 11h9M18 11v4M21 11v3'),
  cairos: new Path2D('M7 3h10M7 21h10M8 3c0 5 8 5 8 9s-8 4-8 9M16 3c0 5-8 5-8 9s8 4 8 9'),
  eco: new Path2D('M3 10v4h4l5 4V6L7 10zM15 9c1.5 1.5 1.5 4.5 0 6M18 6c3 3 3 9 0 12'),
};
// clareia (f > 0) ou escurece (f < 0) uma cor #RRGGBB
function tom(cor, f) {
  const n = parseInt(String(cor).slice(1), 16);
  if (Number.isNaN(n)) return cor;
  const c = [n >> 16, (n >> 8) & 255, n & 255].map(v => Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f)));
  return `rgb(${c.join(',')})`;
}
// cabelo com volume: mecha caindo na testa e um brilho de cima
function cabeloPadrao(cor) {
  g.fillStyle = cor; g.beginPath(); g.moveTo(-11.4, 0); g.bezierCurveTo(-12, -11, -5.5, -15.6, 0.5, -15.4); g.bezierCurveTo(6.5, -15.2, 12, -11, 11.4, -1);
  g.bezierCurveTo(9, -6.5, 6, -7.8, 2.5, -7.4); g.quadraticCurveTo(-1, -4, -5, -5.2); g.bezierCurveTo(-8, -5.6, -10, -3.4, -11.4, 0); g.fill();
  g.strokeStyle = tom(cor, 0.32); g.lineWidth = 1.3; g.lineCap = 'round'; g.beginPath(); g.moveTo(-6, -11.5); g.quadraticCurveTo(-1, -14, 4, -12.6); g.stroke();
}
// a cabeça é desenhada com o centro em (0, 0) e raio 11
function cabeca(a, costas, t, piscando, olhar, humor = 0) {
  const extra = a.extra, pele = a.pele || PELE_PADRAO;
  // orelhas atrás, cabeça com luz de cima à esquerda e contorno suave
  // orelhas com a parte de dentro mais escura
  for (const d of [-1, 1]) { circ(10.4 * d, 2.2, 2.7, pele, 'rgba(60,30,40,.22)', 0.6); circ(10.6 * d, 2.4, 1.2, tom(pele, -0.14)); }
  // rosto levemente oval, com queixo
  const rosto = new Path2D();
  rosto.moveTo(-10.8, -1); rosto.bezierCurveTo(-11, -9, -6, -11.4, 0, -11.4); rosto.bezierCurveTo(6, -11.4, 11, -9, 10.8, -1);
  rosto.bezierCurveTo(10.6, 6, 6.5, 11.2, 0, 11.6); rosto.bezierCurveTo(-6.5, 11.2, -10.6, 6, -10.8, -1); rosto.closePath();
  g.fillStyle = pele; g.fill(rosto);
  const luz = g.createRadialGradient(-4, -5, 1, 0, 0, 13);
  luz.addColorStop(0, 'rgba(255,255,255,.3)'); luz.addColorStop(0.55, 'rgba(255,255,255,0)'); luz.addColorStop(1, 'rgba(60,30,40,.2)');
  g.fillStyle = luz; g.fill(rosto); g.strokeStyle = 'rgba(60,30,40,.24)'; g.lineWidth = 0.8; g.stroke(rosto);
  // luz quente da luminária batendo no lado direito do rosto
  g.save(); g.clip(rosto); g.strokeStyle = 'rgba(255,196,120,.35)'; g.lineWidth = 2; g.beginPath(); g.arc(1.2, 0.4, 11, -0.9, 0.9); g.stroke(); g.restore();
  const sob = tom(a.cabelo || '#2A2433', -0.15);
  const olhos = cor => {
    if (costas) return;
    const ox = olhar;
    if (humor > 0) { circ(-6.4 + ox * 0.6, 5.2, 2.1, `rgba(232,110,110,${0.16 + humor * 0.12})`); circ(6.4 + ox * 0.6, 5.2, 2.1, `rgba(232,110,110,${0.16 + humor * 0.12})`); }
    // sobrancelhas: preocupado sobe no meio; contente sobe por igual
    g.strokeStyle = sob; g.lineWidth = 1.15; g.lineCap = 'round'; g.beginPath();
    if (humor < 0) { g.moveTo(-6 + ox, -2.4); g.lineTo(-2.4 + ox, -3.6); g.moveTo(6 + ox, -2.4); g.lineTo(2.4 + ox, -3.6); }
    else { const yb = humor >= 1 ? -3.4 : -2.8; g.moveTo(-5.8 + ox, yb + 0.3); g.quadraticCurveTo(-4 + ox, yb - 0.6, -2.3 + ox, yb + 0.2); g.moveTo(2.3 + ox, yb + 0.2); g.quadraticCurveTo(4 + ox, yb - 0.6, 5.8 + ox, yb + 0.3); }
    g.stroke();
    if (piscando || humor >= 1) {
      // fechados (piscando) ou sorrindo com os olhos
      g.strokeStyle = cor; g.lineWidth = 1.2; g.beginPath();
      const k = humor >= 1 && !piscando ? -1.3 : 1;
      g.moveTo(-5.6 + ox, 1.6); g.quadraticCurveTo(-4 + ox, 1.6 + k, -2.4 + ox, 1.6); g.moveTo(2.4 + ox, 1.6); g.quadraticCurveTo(4 + ox, 1.6 + k, 5.6 + ox, 1.6); g.stroke();
    } else {
      g.fillStyle = cor; g.beginPath(); g.ellipse(-4 + ox, 1.5, 1.45, 1.9, 0, 0, Math.PI * 2); g.ellipse(4 + ox, 1.5, 1.45, 1.9, 0, 0, Math.PI * 2); g.fill();
      circ(-3.5 + ox, 0.8, 0.55, '#FFFFFF'); circ(4.5 + ox, 0.8, 0.55, '#FFFFFF');
    }
    // nariz: só uma sombra pequena
    g.strokeStyle = 'rgba(120,60,50,.35)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(0.4 + ox * 0.6, 3); g.quadraticCurveTo(1.4 + ox * 0.6, 4.6, 0 + ox * 0.6, 4.9); g.stroke();
    // boca: aberta e sorrindo, neutra ou preocupada
    const mx = ox * 0.5;
    if (humor >= 1) {
      g.fillStyle = '#7A2E2E'; g.beginPath(); g.moveTo(-2.8 + mx, 6.2); g.quadraticCurveTo(mx, 10.2, 2.8 + mx, 6.2); g.closePath(); g.fill();
      g.fillStyle = '#E58A8A'; g.beginPath(); g.ellipse(mx, 7.9, 1.4, 0.8, 0, 0, Math.PI * 2); g.fill();
    } else if (humor < 0) {
      g.strokeStyle = 'rgba(90,40,40,.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-2.2 + mx, 7.4); g.quadraticCurveTo(-1 + mx, 6.4, 0 + mx, 7); g.quadraticCurveTo(1 + mx, 7.6, 2.2 + mx, 6.6); g.stroke();
    } else {
      g.strokeStyle = 'rgba(90,40,40,.75)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-2.2 + mx, 6.3); g.quadraticCurveTo(mx, 6.3 + 1.6 * humor + 0.4, 2.2 + mx, 6.3); g.stroke();
    }
  };
  switch (extra) {
    case 'zeus':
      g.fillStyle = '#ECECEC'; g.beginPath(); g.moveTo(-11, -3); g.bezierCurveTo(-11, -12, -5, -15, 0, -15); g.bezierCurveTo(5, -15, 11, -12, 11, -3); g.bezierCurveTo(8, -6, 4, -7, 0, -7); g.bezierCurveTo(-4, -7, -8, -6, -11, -3); g.fill();
      olhos('#2A2433');
      if (!costas) { g.fillStyle = '#F4F4F4'; g.beginPath(); g.moveTo(-9, 3); g.bezierCurveTo(-7, 15, -3, 18, 0, 18); g.bezierCurveTo(3, 18, 7, 15, 9, 3); g.bezierCurveTo(6, 6, 3, 7, 0, 7); g.bezierCurveTo(-3, 7, -6, 6, -9, 3); g.fill(); }
      break;
    case 'atena':
      olhos('#2A2433');
      g.fillStyle = '#A08C3C'; g.beginPath(); g.moveTo(-12, 0); g.bezierCurveTo(-12, -11, -7, -16, 0, -16); g.bezierCurveTo(7, -16, 12, -11, 12, 0); g.lineTo(9, 1); g.lineTo(9, -4); g.lineTo(-9, -4); g.lineTo(-9, 1); g.closePath(); g.fill();
      g.strokeStyle = '#B3403A'; g.lineWidth = 4; g.lineCap = 'round'; g.beginPath(); g.moveTo(-9, -15); g.quadraticCurveTo(0, -26, 9, -15); g.stroke();
      break;
    case 'hermes':
      olhos('#2A2433'); cabeloPadrao('#7A5236');
      g.fillStyle = '#FFFFFF'; g.strokeStyle = '#C9C2D8'; g.lineWidth = 0.8;
      const asa = d => { g.beginPath(); g.moveTo(11 * d, -7); g.lineTo(20 * d, -12 + Math.sin(t / 150) * 1.5); g.lineTo(17 * d, -6); g.lineTo(21 * d, -5); g.lineTo(13 * d, -3); g.closePath(); g.fill(); g.stroke(); };
      asa(-1); asa(1); break;
    case 'hefesto':
      olhos('#2A2433'); cabeloPadrao('#3A2A22');
      rr(-11, -9, 22, 4, 2, '#4B4F58'); circ(-5, -7, 3, '#9FD8E8', '#4B4F58'); circ(5, -7, 3, '#9FD8E8', '#4B4F58');
      if (!costas) { g.fillStyle = '#3A2A22'; g.beginPath(); g.moveTo(-9, 3); g.bezierCurveTo(-7, 13, -3, 15, 0, 15); g.bezierCurveTo(3, 15, 7, 13, 9, 3); g.bezierCurveTo(6, 5, 3, 6, 0, 6); g.bezierCurveTo(-3, 6, -6, 5, -9, 3); g.fill(); }
      break;
    case 'argos':
      olhos('#2A2433'); cabeloPadrao('#2A2433');
      rr(-12, -10, 24, 5, 2.5, '#7A3E9D');
      for (const dx of [-6, 0, 6]) { circ(dx, -7.5, 1.8, '#FFFFFF'); circ(dx + Math.sin(t / 500 + dx) * 0.6, -7.5, 0.8, '#2A2433'); }
      break;
    case 'temis':
      g.fillStyle = '#3B2B25'; g.beginPath(); g.moveTo(-12, 0); g.bezierCurveTo(-12, -10, -7, -15, 0, -15); g.bezierCurveTo(7, -15, 12, -10, 12, 0); g.lineTo(12, 10); g.lineTo(8, 10); g.lineTo(8, 1); g.lineTo(-8, 1); g.lineTo(-8, 10); g.lineTo(-12, 10); g.closePath(); g.fill();
      if (!costas) rr(-11, -1, 22, 5, 2, '#FFFFFF', '#9A8F7A', 0.8);
      g.strokeStyle = '#9A8F7A'; g.lineWidth = 2; g.beginPath(); g.moveTo(11, 1); g.lineTo(15 + Math.sin(t / 400), 5); g.stroke();
      break;
    case 'hestia':
      olhos('#2A2433'); cabeloPadrao('#4A2A1C');
      circ(0, -11.5, 5, '#4A2A1C');
      g.fillStyle = '#F2A13A'; g.beginPath(); g.moveTo(5.5, -11); g.quadraticCurveTo(8.5, -15, 6.5, -18); g.quadraticCurveTo(4, -14.5, 5.5, -11); g.fill();
      break;
    case 'cairos':
      // o deus do momento certo: careca atrás e um topete na frente (a oportunidade se agarra pela frente)
      olhos('#2A2433');
      g.fillStyle = '#2A2433'; g.beginPath(); g.moveTo(-3, -10.5); g.quadraticCurveTo(0, -19 - Math.sin(t / 300), 4, -12); g.quadraticCurveTo(1, -12, -3, -10.5); g.fill();
      rr(-11.5, -7, 23, 2.4, 1.2, '#B5872F');
      break;
    case 'eco':
      // ninfa da montanha: cabelo longo com coroa de folhas
      olhos('#2A2433'); cabeloPadrao('#6B4A2E');
      g.fillStyle = '#6B4A2E'; g.beginPath(); g.moveTo(-11, -2); g.quadraticCurveTo(-14, 6, -10, 12); g.lineTo(-7, 10); g.quadraticCurveTo(-9, 4, -9, -1); g.fill();
      g.beginPath(); g.moveTo(11, -2); g.quadraticCurveTo(14, 6, 10, 12); g.lineTo(7, 10); g.quadraticCurveTo(9, 4, 9, -1); g.fill();
      for (const dx of [-8, -4, 0, 4, 8]) { g.fillStyle = dx % 8 ? '#5FAF6E' : '#3E8E57'; g.beginPath(); g.ellipse(dx, -11.5 + Math.abs(dx) * 0.35, 2.4, 1.3, dx / 12, 0, Math.PI * 2); g.fill(); }
      break;
    case 'jano':
      olhos('#2A2433'); cabeloPadrao('#2E2A26');
      rr(-11.5, -9, 23, 3.6, 1.8, '#C9A24A');
      circ(0, -7.2, 2.4, '#F2D27A', '#8A6A1E', 0.6);
      break;
    case 'iris':
      olhos('#2A2433'); cabeloPadrao('#2A2433');
      [['#E4572E', 12, 9], ['#F2C14E', 10, 7], ['#3FA7D6', 8, 5]].forEach(([c, r, h], k) => { g.strokeStyle = c; g.lineWidth = 2; g.beginPath(); g.ellipse(0, -4 - k, r, h, 0, Math.PI, 0); g.stroke(); });
      break;
    case 'mnemosine':
      olhos('#2A2433'); cabeloPadrao('#8A8798'); circ(0, -16, 5, '#8A8798');
      if (!costas) { circ(-4, 1.5, 3.2, null, '#2A2433', 1); circ(4, 1.5, 3.2, null, '#2A2433', 1); g.fillStyle = '#2A2433'; g.fillRect(-1, 1, 2, 0.8); }
      break;
    default: olhos('#2A2433'); cabeloPadrao(a.cabelo || '#2A2433');
  }
  if (costas && extra !== 'temis' && extra !== 'atena') { // de costas: o cabelo cobre a cabeça
    g.fillStyle = extra === 'zeus' ? '#ECECEC' : extra === 'mnemosine' ? '#8A8798' : extra === 'hermes' ? '#7A5236' : extra === 'hefesto' ? '#3A2A22' : a.cabelo || '#2A2433';
    g.beginPath(); g.arc(0, 0, 11, Math.PI * 1.05, Math.PI * 1.95, false); g.lineTo(11, 6); g.lineTo(-11, 6); g.closePath(); g.fill();
  }
}
// piscar: cada um no seu intervalo (3 a 6 s), 120 ms de olho fechado e, de vez em quando, piscada dupla
function piscando(nome, t) {
  const h = hash(nome), periodo = 3000 + (h % 3000), fase = (t + h * 37) % periodo;
  return fase < 120 || ((Math.floor((t + h * 37) / periodo) + h) % 4 === 0 && fase > 260 && fase < 380);
}
// estado de um personagem para o desenho: o que ele está fazendo agora
function postura(a, s, t) {
  if (t < a.pulaAte) return 'comemorando';
  if (a.pose === 'andando') return 'andando';
  if (t < (a.alongarAte || 0)) return 'alongando'; // depois de um build longo: estica os braços
  if (dormindo(a.nome)) return 'dormindo';
  if (a.pose === 'sentado') {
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
// alvo de cada parte do corpo na pose (ombro: 0 = braço para baixo, + para fora; cotovelo: dobra para dentro)
function alvoDaPose(pose, a, t) {
  const h = hash(a.nome);
  const alvo = { oE: 0.2, oD: 0.2, cE: 0.18, cD: 0.18, cab: 0, inc: 0 };
  switch (pose) {
    case 'digitando': {
      const n1 = Math.sin(t / 90 + h) * 0.08 + Math.sin(t / 37) * 0.04, n2 = Math.cos(t / 83 + h) * 0.08 + Math.sin(t / 41 + 1) * 0.04;
      Object.assign(alvo, { oE: -0.32 + n1, oD: -0.32 + n2, cE: 1.25, cD: 1.25, inc: 0.04, cab: 0.05 + Math.sin(t / 1400 + h) * 0.05 + Math.max(0, Math.sin(t / 2300 + h)) * 0.04 }); break;
    }
    case 'cafezinho': Object.assign(alvo, { oE: 0.1, oD: -0.15, cE: 0.3, cD: 2.45, cab: -0.06 }); break;
    case 'alongando': Object.assign(alvo, { oE: 2.75, oD: 2.75, cE: 0.15 + Math.sin(t / 260) * 0.08, cD: 0.15 + Math.cos(t / 260) * 0.08, inc: Math.sin(t / 500) * 0.06 }); break;
    case 'comemorando': Object.assign(alvo, { oE: 2.6 + Math.sin(t / 110) * 0.18, oD: 2.6 + Math.cos(t / 110) * 0.18, cE: 0.25, cD: 0.25 }); break;
    case 'celular': Object.assign(alvo, { oE: -0.22, oD: -0.22, cE: 1.55, cD: 1.55, cab: 0.1 }); break;
    case 'dormindo': Object.assign(alvo, { oE: -0.3, oD: -0.3, cE: 1.7, cD: 1.7, cab: 0.32, inc: 0.08 }); break;
    case 'andando': {
      const b = Math.sin(a.fase || 0) * 0.5;
      Object.assign(alvo, { oE: 0.16 + b, oD: 0.16 - b, cE: 0.3, cD: 0.3, inc: 0.05 }); break;
    }
  }
  if (a.carregando) Object.assign(alvo, { oE: -0.3, oD: -0.3, cE: 1.35, cD: 1.35 }); // segura o item na frente do peito
  return alvo;
}
// cada parte persegue o alvo com suavização exponencial: nada troca de pose num quadro só
function animar(a, alvo) {
  if (!a.an) a.an = { ...alvo };
  const k = 1 - Math.exp(-dtQuadro * 9);
  for (const c in alvo) a.an[c] += (alvo[c] - a.an[c]) * k;
  return a.an;
}
// para onde olhar: quem está sentado acompanha o mensageiro quando ele passa perto
function olharPara(a, x, t) {
  const m = MENSAGEIRO();
  if (m && m !== a.nome && a.pose === 'sentado') {
    const h = atores[m];
    if (h.piso === a.piso && !h.oculto && h.xTela != null && Math.hypot(h.x - a.x, h.y - a.y) < 95) return Math.max(-1, Math.min(1, (h.xTela - x) / 40)) * 2.2;
  }
  return Math.sin(t / 1800 + hash(a.nome)) * 1.2;
}
// corpo com volume: preenche e passa por cima uma luz de cima à esquerda e sombra embaixo à direita
function volume(caminho, cor, contorno = 'rgba(25,15,45,.35)') {
  g.fillStyle = cor; g.fill(caminho);
  const gr = g.createLinearGradient(-12, -32, 12, 4);
  gr.addColorStop(0, 'rgba(255,255,255,.24)'); gr.addColorStop(0.5, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.22)');
  g.fillStyle = gr; g.fill(caminho);
  g.strokeStyle = contorno; g.lineWidth = 0.9; g.stroke(caminho);
}
// braço em dois segmentos com pontas redondas (sem retângulos): ombro → cotovelo → mão
function braco(d, ombroY, ang, dobra, manga, pele) {
  const sx = 10.8 * d, sy = ombroY;
  const ex = sx + Math.sin(ang) * 9 * d, ey = sy + Math.cos(ang) * 9;
  const a2 = ang - dobra;
  const hx = ex + Math.sin(a2) * 8.5 * d, hy = ey + Math.cos(a2) * 8.5;
  g.lineCap = 'round'; g.lineJoin = 'round';
  g.strokeStyle = 'rgba(25,15,45,.35)'; g.lineWidth = 6.6; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.lineTo(hx, hy); g.stroke();
  g.strokeStyle = manga; g.lineWidth = 5; g.beginPath(); g.moveTo(sx, sy); g.lineTo(ex, ey); g.lineTo(hx, hy); g.stroke();
  // punho um pouco mais claro e a mão com o polegar
  const px = ex + (hx - ex) * 0.82, py = ey + (hy - ey) * 0.82;
  g.strokeStyle = tom(manga, 0.22); g.lineWidth = 5.2; g.beginPath(); g.moveTo(px, py); g.lineTo(ex + (hx - ex) * 0.92, ey + (hy - ey) * 0.92); g.stroke();
  circ(hx, hy, 2.9, pele, 'rgba(60,30,40,.3)', 0.7);
  circ(hx - 1.9 * d, hy - 1.2, 1.1, pele, 'rgba(60,30,40,.25)', 0.5);
  return [hx, hy];
}
const FS = 1.02; // escala dos personagens
const base0 = sentado => (sentado ? 2 : -12);
function desenharAtor(a, t) {
  const s = estado[a.nome], dados = AGENTES[a.nome];
  const pose = postura(a, s, t);
  const sentado = a.pose === 'sentado';
  const an = animar(a, alvoDaPose(pose, a, t));
  // comemoração: de pé dá pulinhos; sentado, quica na cadeira
  const pulo = pose === 'comemorando' ? Math.abs(Math.sin(t / 150)) * (sentado ? 2.5 : 10) : 0;
  const [x, y] = P(a.x, a.y, pulo);
  const costas = pose === 'andando' && (a.vy ?? 0) < -0.15;
  const lado = pose === 'andando' ? ((a.vx ?? 1) >= 0 ? 1 : -1) : 1;
  const fase = a.fase || 0;
  // andando: sobe e desce a cada passo; parado: respira
  const balanco = pose === 'andando' ? Math.abs(Math.sin(fase)) * 2 : 0;
  const respira = 1 + Math.sin(t / 560 + hash(a.nome)) * 0.018;
  const erro = s.situacao === 'erro';
  const camisa = erro && Math.floor(t / 300) % 2 ? '#E5484D' : dados.cor;
  const pele = dados.pele || PELE_PADRAO, calca = dados.calca || '#3A3F55';
  // de costas, o que ele carrega fica na frente do corpo dele, escondido: desenha antes
  if (a.carregando && costas) item(a.carregando, x, y + (base0(sentado) - 14 - balanco) * FS - pulo, a.etiqueta);
  g.save();
  g.translate(x, y); g.scale(FS, FS);
  // sombra macia no chão
  if (!sentado) {
    const sg = g.createRadialGradient(0, 1, 1, 0, 1, 16);
    sg.addColorStop(0, 'rgba(10,6,20,.38)'); sg.addColorStop(1, 'rgba(10,6,20,0)');
    g.fillStyle = sg; g.beginPath(); g.ellipse(0, 1, 16 - balanco, 6, 0, 0, Math.PI * 2); g.fill();
  }
  if (sentado) { // sombra suave do corpo no assento
    const sg = g.createRadialGradient(0, 0, 1, 0, 0, 15);
    sg.addColorStop(0, 'rgba(10,6,20,.32)'); sg.addColorStop(1, 'rgba(10,6,20,0)');
    g.fillStyle = sg; g.beginPath(); g.ellipse(0, 0, 15, 6, 0, 0, Math.PI * 2); g.fill();
  }
  const base = base0(sentado); // de pé, as pernas aparecem
  if (!sentado) {
    // pernas com joelho: a da frente avança enquanto a de trás levanta o pé
    const sw = pose === 'andando' ? Math.sin(fase) : 0;
    const perna = (px, f) => {
      const lev = Math.max(0, -f) * 3.2;
      const kx = px + f * 2.2 * lado, ky = -7 - lev * 0.6;
      const fx = px + f * 3.6 * lado, fy = -lev;
      g.lineCap = 'round'; g.lineJoin = 'round';
      g.strokeStyle = 'rgba(15,10,30,.4)'; g.lineWidth = 6.8; g.beginPath(); g.moveTo(px, base); g.lineTo(kx, ky); g.lineTo(fx, fy - 1.5); g.stroke();
      g.strokeStyle = calca; g.lineWidth = 5.4; g.beginPath(); g.moveTo(px, base); g.lineTo(kx, ky); g.lineTo(fx, fy - 1.5); g.stroke();
      g.fillStyle = '#23202B'; g.beginPath(); g.ellipse(fx + 1.2 * lado, fy - 0.4, 3.6, 2.1, 0, 0, Math.PI * 2); g.fill();
    };
    perna(-4.5, sw); perna(4.5, -sw);
  }
  g.translate(0, -balanco);
  g.rotate(an.inc * lado);
  g.scale(1, respira);
  // tronco arredondado (ombros, cintura) com volume
  const topo = base - 30;
  const tronco = new Path2D();
  // ombros definidos, cintura levemente marcada
  tronco.moveTo(-10.6, base);
  tronco.bezierCurveTo(-11.6, base - 8, -11, base - 14, -12.4, topo + 8);
  tronco.bezierCurveTo(-12.8, topo + 3.5, -10, topo + 1.4, -5, topo + 0.6);
  tronco.quadraticCurveTo(0, topo - 0.4, 5, topo + 0.6);
  tronco.bezierCurveTo(10, topo + 1.4, 12.8, topo + 3.5, 12.4, topo + 8);
  tronco.bezierCurveTo(11, base - 14, 11.6, base - 8, 10.6, base);
  tronco.quadraticCurveTo(0, base + 3, -10.6, base);
  tronco.closePath();
  // braço de trás (do lado oposto ao movimento) fica atrás do corpo quando anda
  const ombroY = topo + 7;
  let maoE, maoD;
  if (costas) { maoE = braco(-1, ombroY, an.oE, an.cE, camisa, pele); maoD = braco(1, ombroY, an.oD, an.cD, camisa, pele); }
  volume(tronco, camisa);
  // luz quente da luminária na borda direita do tronco
  g.save(); g.clip(tronco); g.strokeStyle = 'rgba(255,196,120,.32)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(12, topo + 6); g.bezierCurveTo(11, base - 14, 11.6, base - 6, 10.4, base); g.stroke(); g.restore();
  if (!costas) {
    // gola em V com a camisa mais escura por dentro
    g.fillStyle = tom(camisa, -0.25); g.beginPath(); g.moveTo(-5.2, topo + 0.8); g.lineTo(0, topo + 8.5); g.lineTo(5.2, topo + 0.8); g.closePath(); g.fill();
    // gola com pescoço
    g.fillStyle = pele; g.beginPath(); g.moveTo(-3.6, topo + 0.8); g.quadraticCurveTo(0, topo + 6.5, 3.6, topo + 0.8); g.closePath(); g.fill();
    g.fillStyle = 'rgba(60,30,40,.18)'; g.beginPath(); g.ellipse(0, topo + 1.4, 3.4, 1.4, 0, 0, Math.PI * 2); g.fill(); // sombra do queixo no pescoço
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 1.1; g.lineCap = 'round'; g.beginPath(); g.moveTo(-4.4, topo + 0.6); g.quadraticCurveTo(0, topo + 7.2, 4.4, topo + 0.6); g.stroke();
    // emblema no peito
    const ic = ICONES[dados.extra];
    circ(0, base - 12, 5.6, 'rgba(255,255,255,.94)', 'rgba(25,15,45,.18)', 0.6);
    if (ic) { g.save(); g.translate(-3.9, base - 15.9); g.scale(0.325, 0.325); g.strokeStyle = dados.cor; g.lineWidth = 3.8; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(ic); g.restore(); }
    maoE = braco(-1, ombroY, an.oE, an.cE, camisa, pele); maoD = braco(1, ombroY, an.oD, an.cD, camisa, pele);
  }
  // o que está na mão
  if (pose === 'cafezinho' && maoD) { rr(maoD[0] - 1, maoD[1] - 7, 6.5, 7.5, 2, '#FFFFFF', 'rgba(25,15,45,.3)', 0.7); g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(maoD[0] + 2, maoD[1] - 9); g.quadraticCurveTo(maoD[0] + 4, maoD[1] - 12 - Math.sin(t / 300), maoD[0] + 2, maoD[1] - 14); g.stroke(); }
  if (pose === 'celular' && maoE && maoD) { const cx = (maoE[0] + maoD[0]) / 2, cy = (maoE[1] + maoD[1]) / 2 - 2; rr(cx - 4, cy - 5.5, 8, 11, 2, '#2A2433'); rr(cx - 3, cy - 4.5, 6, 8, 1.2, '#9FD1F2'); }
  // cabeça (inclina na pose, acompanha o olhar)
  const pisca = piscando(a.nome, t);
  const olhar = pose === 'celular' || pose === 'digitando' ? 0 : olharPara(a, x, t);
  const humor = erro ? -1 : pose === 'comemorando' || s.situacao === 'ok' ? 1 : 0.4;
  g.save();
  g.translate(olhar * 0.5, topo - 9.5 + an.cab * 6);
  g.rotate(an.cab * 0.9 + olhar * 0.02);
  cabeca(dados, costas, t, pisca || pose === 'dormindo', olhar, humor);
  if (pose === 'digitando' && !costas) { // a tela do notebook (à esquerda) ilumina o rosto, com um leve tremor
    g.save(); g.beginPath(); g.arc(0, 0, 11.2, 0, Math.PI * 2); g.clip();
    const lt = g.createRadialGradient(-12, 6, 1, -12, 6, 16);
    const forca = 0.32 + Math.sin(t / 130) * 0.05 + Math.sin(t / 47) * 0.03;
    lt.addColorStop(0, `rgba(170,215,255,${forca.toFixed(2)})`); lt.addColorStop(1, 'rgba(170,215,255,0)');
    g.fillStyle = lt; g.fillRect(-12, -12, 24, 24); g.restore();
  }
  if (erro && !costas) { g.fillStyle = '#7CC4F5'; g.beginPath(); g.moveTo(12, -6); g.quadraticCurveTo(16, -1, 12, 1); g.quadraticCurveTo(9, -1, 12, -6); g.fill(); }
  g.restore();
  g.restore();
  if (a.carregando && !costas) item(a.carregando, x, y + (base - 12 - balanco) * FS - pulo, a.etiqueta);
  a.topoTela = y - (sentado ? 58 : 70) * FS - pulo;
  a.xTela = x;
}

// ---------- itens que passam de mão em mão
// com mais de uma story no escritório, cada papel leva a etiqueta (e a cor) da sua story
function etiquetaDaStory(story, x, y) {
  if (!story || Object.keys(fluxos).filter(k => !fluxos[k].fim || k === story).length < 2) return;
  const w = larguraTexto(story, 6) + 8;
  rr(x - w / 2, y, w, 9, 4.5, fluxos[story]?.cor || corDaStory(story));
  escrever(story, x, y + 4.8, '#FFFFFF', 6, 700);
}
function item(tipo, x, y, story = null) {
  etiquetaDaStory(story, x, y + 8);
  switch (tipo) {
    case 'bilhete': rr(x - 5, y - 4, 10, 8, 1.5, '#FFFFFF', '#C9C2D8'); break;
    case 'envelope': rr(x - 7, y - 5, 14, 10, 1.5, '#FFFFFF', '#C9C2D8'); g.strokeStyle = '#C9C2D8'; g.beginPath(); g.moveTo(x - 7, y - 5); g.lineTo(x, y + 1); g.lineTo(x + 7, y - 5); g.stroke(); circ(x, y + 1, 1.6, '#E5484D'); break;
    case 'cartao': rr(x - 5, y - 4, 10, 8, 1.5, '#2F9E6B'); g.fillStyle = '#E8F4E0'; g.fillRect(x - 3, y - 2, 6, 1.2); g.fillRect(x - 3, y + 0.5, 4, 1.2); break;
    case 'caixa': rr(x - 7, y - 6, 14, 12, 1.5, '#C99A5B'); g.fillStyle = '#8B5A2B'; g.fillRect(x - 1, y - 6, 2, 12); break;
    case 'relatorio': rr(x - 6, y - 8, 12, 16, 1.5, '#FFFFFF', '#C9C2D8'); ['#2F9E6B', '#2F9E6B', '#E5484D', '#C9C2D8'].forEach((c, k) => { g.fillStyle = c; g.fillRect(x - 4, y - 5 + k * 3.2, 6 + (k % 2) * 2, 1.2); }); break;
  }
}

// ---------- balões e ícones sobre a cabeça (em tela)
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
  g.save(); g.shadowColor = 'rgba(30,20,50,.12)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
  rr(x, y, w, h, 10, cores[0], cores[1], 1.4); g.restore();
  const cx = Math.max(x + 10, Math.min(x + w - 10, a.xTela));
  g.fillStyle = cores[0]; g.strokeStyle = cores[1]; g.lineWidth = 1.4;
  g.beginPath(); g.moveTo(cx - 5, y + h - 0.5); g.lineTo(cx, y + h + 6); g.lineTo(cx + 5, y + h - 0.5); g.fill(); g.stroke();
  g.fillStyle = cores[0]; g.fillRect(cx - 4, y + h - 2, 8, 2.2);
  let tx = x + 9;
  if (ic) { g.save(); g.translate(tx, y + 4.5); g.scale(0.46, 0.46); g.strokeStyle = cores[1]; g.lineWidth = 2.6; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke(ic); g.restore(); tx += 15; }
  escrever(b.texto, tx, y + h / 2 + 0.5, cores[2], 9.5, 600, 'left');
  if (tempo) { const px = tx + wt + 6; rr(px, y + 4, wTempo, 12, 6, cores[1] + '22'); escrever(tempo, px + wTempo / 2, y + 10.4, cores[2], 7, 700); }
  return true;
}
function icone(a, t) {
  if (a.topoTela == null) return;
  const s = estado[a.nome];
  const x = a.xTela + 12, y = a.topoTela - 4;
  if (a.emote && t < a.emote.ate) { circ(x - 12, y - 6, 8, '#F5C542'); escrever('!', x - 12, y - 5.5, '#5C3D00', 11, 800); return; }
  if (dormindo(a.nome)) { const f = (t / 700) % 3; escrever('z', x, y - f * 3, '#8E86A8', 9, 700); escrever('Z', x + 6, y - 7 - f * 3, '#8E86A8', 12, 700); return; }
  if (a.pose !== 'sentado') return;
  if (s.situacao === 'ok') { circ(x, y, 7, '#2F9E6B'); g.strokeStyle = '#FFFFFF'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(x - 3, y); g.lineTo(x - 1, y + 2.5); g.lineTo(x + 3.5, y - 2.5); g.stroke(); }
  else if (s.situacao === 'erro') { circ(x, y, 7, '#E5484D'); escrever('!', x, y + 0.5, '#FFFFFF', 10, 800); }
}
