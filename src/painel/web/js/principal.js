// Painel · principal: laço de desenho, conexão com o servidor (EventSource), demonstração, replay e modo TV.
// Carregado por último: é o único arquivo que começa a rodar coisas.
'use strict';

// os agentes conhecidos (CONHECIDOS) já começam com mesa; outros entram quando aparecerem nos eventos
for (const n of Object.keys(CONHECIDOS)) garantirAgente(n);

// ---------- botões dos andares
const navAndares = $('andares');
let assinaturaAndares = '';
function atualizarAndares() {
  const total = totalAndares();
  if (total <= 1) { navAndares.hidden = true; return; }
  const agoraMs = performance.now();
  const ativos = new Set(Object.values(atores)
    .filter(a => a.caminho.length || (a.bolha && agoraMs < a.bolha.ate) || estado[a.nome].situacao === 'trabalhando')
    .map(a => a.piso));
  const assinatura = `${total}|${pisoVisivel}|${seguir}|${[...ativos].sort()}|${ORDEM.length}`;
  if (assinatura === assinaturaAndares) return;
  assinaturaAndares = assinatura;
  navAndares.hidden = false;
  navAndares.replaceChildren();
  for (let p = 0; p < total; p++) {
    const b = document.createElement('button');
    b.type = 'button';
    const nSubs = Object.values(SUB_MESAS).filter(m => m.piso === p).length;
    b.textContent = `${nomeAndar(p)} (${ORDEM.filter(n => MESAS[n].piso === p).length}${nSubs ? ` + ${nSubs} sub` : ''})`;
    if (p === pisoVisivel) b.className = 'ativo';
    if (ativos.has(p) && p !== pisoVisivel) { const d = document.createElement('span'); d.className = 'ponto'; d.title = 'atividade neste andar'; b.append(d); }
    b.addEventListener('click', () => { seguir = false; pisoVisivel = p; assinaturaAndares = ''; });
    navAndares.append(b);
  }
  const s = document.createElement('button');
  s.type = 'button';
  s.className = 'seguir' + (seguir ? ' ligado' : '');
  s.textContent = seguir ? 'Seguindo a ação' : 'Seguir a ação';
  s.addEventListener('click', () => { seguir = !seguir; assinaturaAndares = ''; });
  navAndares.append(s);
}

// ---------- movimento (lógica: anda pelo caminho e guarda a direção para o desenho)
let anterior = performance.now(), ultimoPainel = 0, dtQuadro = 1 / 60;
function atualizarMovimento(t) {
  const dt = Math.min(0.05, Math.max(0, (t - anterior) / 1000));
  anterior = t; dtQuadro = dt || 1 / 60;
  const vira = 1 - Math.exp(-dt * 10);
  for (const a of Object.values(atores)) {
    if (!a.caminho.length) continue;
    let restante = 0, q = a;
    for (const p of a.caminho) { restante += Math.hypot(p.x - q.x, p.y - q.y); q = p; }
    // acelera na saída e freia na chegada
    const ritmo = Math.min(1, 0.3 + 0.7 * Math.min(1, (a.percorrido || 0) / 16), 0.25 + 0.75 * Math.min(1, restante / 20));
    let passo = VEL_ANDAR * vel * dt * ritmo;
    a.fase = (a.fase || 0) + passo * 0.17;
    a.percorrido = (a.percorrido || 0) + passo;
    while (passo > 0 && a.caminho.length) {
      const alvo = a.caminho[0];
      const dx = alvo.x - a.x, dy = alvo.y - a.y, d = Math.hypot(dx, dy);
      if (d > 0.01) {
        const tvx = (dx - dy) / d, tvy = (dx + dy) / 2 / d; // direção na tela, virando aos poucos
        a.vx = a.vx == null ? tvx : a.vx + (tvx - a.vx) * vira;
        a.vy = a.vy == null ? tvy : a.vy + (tvy - a.vy) * vira;
      }
      if (d <= passo) { a.x = alvo.x; a.y = alvo.y; a.caminho.shift(); passo -= d; } else { a.x += dx / d * passo; a.y += dy / d * passo; passo = 0; }
    }
    a.pose = 'andando';
    if (!a.caminho.length) {
      a.local = a.destino; a.destino = null; a.fase = 0;
      a.pose = a.local.startsWith('mesa:') ? 'sentado' : 'em_pe';
      const r = a.chegou; a.chegou = null; if (r) r();
    }
  }
  for (let i = voos.length - 1; i >= 0; i--) if (t - voos[i].t0 >= voos[i].dur) { const v = voos.splice(i, 1)[0]; v.fim(); }
}

// ---------- um quadro (ADR 0035): a cena em pixel art e, por cima, o texto nítido
function quadro(t) {
  if (precisaDimensionar()) dimensionar();
  envelhecer();
  atualizarMovimento(t);
  if (focoPendente !== null && performance.now() - ultimaTroca >= 1500) focar(focoPendente);
  if (pisoVisivel >= totalAndares()) pisoVisivel = 0;
  const piso = pisoVisivel, T = tema(piso);
  // 1. arte: a camada guardada (paredes, piso, tapetes, janelas, estantes) e o que muda na parede e no chão
  prepararCamada(piso);
  comecarQuadroArte();
  etiquetasDeItens.length = 0;
  naParedeAgora(piso, t);
  if (piso === 0) { pisoDoIncidente(t); salaFundo(t); }
  const daqui = ORDEM.filter(n => MESAS[n].piso === piso);
  for (const n of daqui) luzDaSala(n, t);
  const subsDaqui = Object.keys(SUB_MESAS).filter(n => SUB_MESAS[n].piso === piso);
  if (subsDaqui.length) { for (const n of daqui) if (temEquipe(n)) tapeteDaEquipe(n); for (const n of subsDaqui) luzDoSubagente(n, t); }
  const mens = MENSAGEIRO();
  if (mens && atores[mens]?.piso === piso) rastro(atores[mens], t);
  if (agenteAberto && atores[agenteAberto]?.piso === piso) destaque(atores[agenteAberto], t);
  // 2. tudo o que fica no piso, do fundo para a frente
  const objs = [];
  for (const n of daqui) {
    const m = MESAS[n];
    objs.push([m.cx + m.topo + 3, () => cadeiraDe(n)], [m.cx + m.topo + 24, () => mesaDe(n, t)], ...decoracaoDaSala(n, t));
    for (const tr of trechosDivisoria(m)) objs.push([(tr[0] + tr[2]) / 2 + (tr[1] + tr[3]) / 2 + (tr[1] === m.sala.y1 || tr[0] === m.sala.x1 ? 2 : -2), () => divisoria(tr, T)]);
  }
  for (const n of subsDaqui) {
    const m = SUB_MESAS[n];
    objs.push([m.cx + m.sy - 7, () => cadeiraSub(n)], [m.cx + m.sy + 0.5, () => desenharSubagente(n, t)], [m.cx + m.sy + 14, () => mesaSub(n, t)]);
  }
  luminarias(piso).forEach(l => objs.push([l.x + l.y, () => luminaria(l.x, l.y, T, t)]));
  const visiveis = Object.values(atores).filter(a => a.piso === piso && !a.oculto);
  for (const a of visiveis) objs.push([a.x + a.y + 0.5, () => desenharAtor(a, t)]);
  if (piso === 0) {
    objs.push([500 + 76, () => quiosqueJira(t)], [564 + 77, () => arquivoZephyr(t)], [608 + 187, () => rackJenkins(t)],
      [447 + 73, () => bebedouro(t)], [481 + 360, () => sofa()], [597 + 365, () => cafe(t)],
      [316 + 72, () => planta(316, 72, t)], [628 + 140, () => planta(628, 140, t, 1.1)], [24 + 380, () => planta(24, 380, t, 1.2)]);
    objs.push(...salaMoveis(t));
  } else if (piso % 3 === 1) {
    objs.push([458 + 130, () => maquinaLanches(t)], [515 + 242, () => pingPong(t)], [482 + 362, puffs], [597 + 365, () => cafe(t)], [628 + 140, () => planta(628, 140, t)]);
  } else {
    objs.push([515 + 242, () => pingPong(t)], [481 + 360, () => sofa('#2F7A4F')], [597 + 365, () => cafe(t)], [450 + 214, () => planta(450, 214, t, 1.3)], [628 + 300, () => planta(628, 300, t, 1.3)]);
  }
  objs.sort((a, b) => a[0] - b[0]).forEach(o => o[1]());
  // 3. papéis voando entre as mesas (sem mensageiro) e pelo elevador
  for (const v of voos) {
    if (v.piso !== piso || (v.story && !daStory(v.story))) continue;
    const u = Math.min(1, (t - v.t0) / v.dur), p = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
    const arco = Math.min(26, 8 + Math.hypot(v.x1 - v.x0, v.y1 - v.y0) * 0.25);
    item(v.item, ...pa(v.x0 + (v.x1 - v.x0) * p, v.y0 + (v.y1 - v.y0) * p, 28 + Math.sin(Math.PI * p) * arco), v.story);
  }
  // 4. a luz da noite (guardada) e as luzes do quadro (monitor de quem trabalha, forja, giroflex)
  iluminarArte(tintasDoTema(T), luzesDoQuadro(piso, t, daqui));
  // 5. na tela: a arte ampliada sem suavizar e, por cima, o texto nítido
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.imageSmoothingEnabled = false;
  g.clearRect(0, 0, cv.width, cv.height);
  g.drawImage(entregarArte(), 0, 0, ARTE.w * ARTE.escala, ARTE.h * ARTE.escala);
  g.setTransform(S, 0, 0, S, 0, 0);
  etiquetasDoAndar(piso);
  for (const n of daqui) { etiquetaSala(n, MESAS[n], piso); plaquinha(n); if (temEquipe(n)) seloDaEquipe(n); }
  for (const n of subsDaqui) { plaquinhaSub(n); if (!bolha(SUB_MESAS[n], t)) iconeSub(n, t); }
  if (piso === 0) placaDaSala();
  for (const [story, x, y] of etiquetasDeItens) etiquetaDaStory(story, x, y);
  for (const a of visiveis.sort((a, b) => (a.x + a.y) - (b.x + b.y))) {
    // com filtro por story, o balão das outras stories fica apagado
    g.globalAlpha = !a.bolha?.story || daStory(a.bolha.story) ? 1 : 0.22;
    if (!bolha(a, t)) icone(a, t);
    g.globalAlpha = 1;
  }
  if (t - ultimoPainel > 250) { atualizarPainel(); atualizarAndares(); ultimoPainel = t; }
  requestAnimationFrame(quadro);
}
requestAnimationFrame(quadro);

// ---------- clicar num agente abre o cartão dele (só leitura: vem dos eventos já recebidos)
function agenteNoPonto(px, py) {
  let melhor = null, dist = 24;
  for (const a of Object.values(atores)) {
    if (a.piso !== pisoVisivel || a.oculto || a.xTela == null) continue;
    const d = Math.hypot(px - a.xTela, (py - (a.centroTela ?? a.topoTela + 24)) * 0.7);
    if (d < dist) { dist = d; melhor = a.nome; }
  }
  for (const [n, m] of Object.entries(SUB_MESAS)) {
    if (m.piso !== pisoVisivel || m.xTela == null) continue;
    const d = Math.hypot(px - m.xTela, (py - m.centroTela) * 0.7);
    if (d < dist) { dist = d; melhor = n; }
  }
  return melhor;
}
function pontoDoCanvas(ev) {
  const r = cv.getBoundingClientRect();
  return [(ev.clientX - r.left) * LW / r.width, (ev.clientY - r.top) * LH / r.height];
}
cv.addEventListener('click', ev => { const n = agenteNoPonto(...pontoDoCanvas(ev)); if (n) abrirCartao(n); else fecharCartao(); });
cv.addEventListener('mousemove', ev => { cv.style.cursor = agenteNoPonto(...pontoDoCanvas(ev)) ? 'pointer' : ''; });
document.addEventListener('keydown', ev => { if (ev.key === 'Escape') fecharCartao(); });

// ================================================================== dados: ao vivo ou demonstração
const statusEl = $('status');
const setStatus = (texto, classe) => { statusEl.textContent = texto; statusEl.className = classe || ''; };

const parametros = new URLSearchParams(location.search);
// só na demonstração: ?demo=1&agentes=14 cria agentes de exemplo para mostrar os andares
const EXEMPLOS = ['Apolo', 'Ártemis', 'Dionísio', 'Hera', 'Poseidon', 'Deméter', 'Prometeu', 'Afrodite', 'Héstia', 'Perséfone', 'Atlas', 'Nice', 'Éolo', 'Selene', 'Hélio', 'Eos', 'Orfeu', 'Nêmesis', 'Tique', 'Morfeu', 'Hebe', 'Cronos', 'Reia', 'Gaia', 'Urano', 'Pã'];
if (parametros.has('demo')) {
  setStatus('demonstração', 'demo');
  const quantos = Math.max(4, Math.min(MAX_AGENTES, Number(parametros.get('agentes')) || 4));
  EXEMPLOS.slice(0, Math.max(0, quantos - ORDEM.length)).forEach(garantirAgente);
  demo();
} else {
  const fonteEventos = new EventSource('/eventos');
  let jaConectou = false;
  fonteEventos.addEventListener('historico', m => {
    // o servidor reiniciou (escritório fechado e aberto de novo) e o navegador reconectou sozinho:
    // o histórico chega inteiro outra vez, então a visão recomeça do zero em vez de somar em dobro
    if (jaConectou) recomecarVisao();
    jaConectou = true;
    for (const e of JSON.parse(m.data)) { guardar(e); aplicar(e, false); }   // o passado entra sem animação
    setStatus(document.body.classList.contains('tv') ? 'ao vivo · modo TV' : 'ao vivo');
  });
  // os incidentes abertos no banco, decididos pela Têmis (ADR 0028)
  fonteEventos.addEventListener('incidentes', m => { incidentesAbertos(JSON.parse(m.data)); atualizarIncidente(); });
  fonteEventos.onmessage = m => {
    const e = guardar(JSON.parse(m.data));
    if (replay) aoVivoEmEspera.push(e); else receber(e);
  };
  fonteEventos.onerror = () => setStatus('sem conexão · tentando de novo', 'off');
  fonteEventos.onopen = () => setStatus('ao vivo');
}

// ================================================================== replay de uma story (só muda a visão)
const aoVivoEmEspera = [];
function guardar(e) { todos.push(e); if (todos.length > 5000) todos.splice(0, todos.length - 5000); return e; }
const dormirReal = ms => new Promise(r => setTimeout(r, ms));

function limparVisao() {
  geracao++; fila.length = 0; casaTodos();
  fluxo = null; incidente = null; incidentes.length = 0; for (const k of Object.keys(fluxos)) delete fluxos[k]; feed.length = 0; for (const k of Object.keys(cadernos)) delete cadernos[k];
  for (const n of ORDEM) { estado[n].situacao = 'ocioso'; estado[n].badgeAte = 0; estado[n].ultimo = agora(); }
  assinaturaListas = '';
}
// tudo o que veio do servidor sai da visão (reconexão): o histórico que chega em seguida remonta o estado
function recomecarVisao() {
  replay = null;
  $('replay').hidden = true;
  aoVivoEmEspera.length = 0;
  limparVisao();
  historico.length = 0; monitor = null; todos.length = 0; pedidos.clear();
}
function iniciarReplay(ref) {
  const fim = todos.indexOf(ref);
  if (fim < 0) return;
  let ini = fim;
  while (ini > 0 && !(todos[ini].tipo === 'fluxo_inicio' && todos[ini].story === (ref.story || fluxoDoErro(fim)))) ini--;
  const alvo = ref.story || fluxoDoErro(fim);
  const eventos = todos.slice(ini, fim + 1).filter(e => !e.story || e.story === alvo); // com várias stories, só a dela
  limparVisao();
  replay = { eventos, i: 0, pausado: false, vel: 1, story: eventos[0]?.story || ref.story };
  $('replay').hidden = false;
  $('replay-barra').max = String(eventos.length);
  texto($('replay-titulo'), `Replay · ${replay.story}`);
  atualizarBarra();
  rodarReplay(replay);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function fluxoDoErro(idx) {
  for (let i = idx; i >= 0; i--) if (todos[i].tipo === 'fluxo_inicio') return todos[i].story;
  return null;
}
async function rodarReplay(meu) {
  while (replay === meu && meu.i < meu.eventos.length) {
    if (meu.pausado) { await dormirReal(200); continue; }
    while ((fila.length || processando) && replay === meu) await dormirReal(100);
    if (replay !== meu || meu.pausado) continue;
    receber(meu.eventos[meu.i++]);
    atualizarBarra();
    await dormirReal(150 / meu.vel);
  }
  atualizarBarra();
}
function irPara(k) {
  if (!replay) return;
  const meu = replay;
  limparVisao();
  replay = meu;
  for (let j = 0; j < k; j++) aplicar(meu.eventos[j], false);
  meu.i = k;
  atualizarBarra();
}
function sairDoReplay() {
  replay = null;
  limparVisao();
  historico.length = 0; monitor = null;
  for (const e of todos) aplicar(e, false);      // volta ao estado ao vivo
  $('replay').hidden = true;
  for (const e of aoVivoEmEspera.splice(0)) receber(e);
}
function atualizarBarra() {
  if (!replay) return;
  $('replay-barra').value = String(replay.i);
  texto($('replay-contador'), `${replay.i}/${replay.eventos.length}${replay.i >= replay.eventos.length && !fila.length ? ' · fim' : ''}`);
  texto($('replay-pausa'), replay.pausado ? 'Continuar' : 'Pausar');
}
$('replay-pausa').addEventListener('click', () => { if (replay) { replay.pausado = !replay.pausado; atualizarBarra(); } });
$('replay-sair').addEventListener('click', sairDoReplay);
$('replay-barra').addEventListener('input', ev => irPara(Number(ev.target.value)));
for (const b of document.querySelectorAll('#replay [data-vel]')) {
  b.addEventListener('click', () => {
    if (!replay) return;
    replay.vel = Number(b.dataset.vel);
    for (const o of document.querySelectorAll('#replay [data-vel]')) o.classList.toggle('ativo', o === b);
  });
}

// ================================================================== modo TV (?tv=1): telão do time, só a visão muda
if (parametros.has('tv')) {
  document.body.classList.add('tv');
  $('tela-cheia').addEventListener('click', () => document.documentElement.requestFullscreen?.().catch(() => {}));
  // sem nada acontecendo, alterna os andares sozinho
  setInterval(() => {
    if (!seguir || totalAndares() < 2 || processando || fila.length) return;
    if (performance.now() - ultimaTroca < 12000) return;
    pisoVisivel = (pisoVisivel + 1) % totalAndares();
    ultimaTroca = performance.now();
  }, 1000);
}

async function demo() {
  const pipesDemo = (ci, karate) => [
    { fonte: 'jenkins', nome: 'Jenkins karate-api-tests', numero: karate.numero, resultado: karate.resultado, duracaoS: karate.duracaoS, mediaS: 186, sucesso: karate.sucesso },
    { fonte: 'github', nome: 'GitHub David-Nascimento/agentes-qa-hub · CI', numero: ci.numero, resultado: ci.resultado, duracaoS: 104, mediaS: 98, sucesso: ci.sucesso },
    { fonte: 'github', nome: 'GitHub David-Nascimento/agentes-qa-hub · Gitleaks', numero: 26, resultado: 'success', duracaoS: 30, mediaS: 30, sucesso: 100 },
  ];
  const lentosDemo = [
    { nome: 'PROJ-T3 A conta deve ficar bloqueada', origem: 'Jenkins karate-api-tests', duracaoS: 4.2, mediaS: 1.8, instavel: true },
    { nome: 'PROJ-T2 Senha inválida', origem: 'Zephyr PROJ-C1', duracaoS: 1.4, mediaS: 1.3, instavel: false },
  ];
  const roteiroDemo = [
    [600, { agente: 'Argos', tipo: 'monitor_inicio' }],
    [900, { agente: 'Argos', tipo: 'monitor', rodada: 1, pipelines: pipesDemo({ numero: 47, resultado: 'success', sucesso: 88 }, { numero: 11, resultado: 'SUCCESS', duracaoS: 190, sucesso: 83 }), lentos: lentosDemo.slice(1), fora: [], alertas: 0 }],
    [300, { agente: 'Cairós', tipo: 'quadro', story: 'PROJ-101', coluna: 'emTeste', status: 'Em teste', pedido: 1, novo: true, msg: 'PROJ-101 caiu em "Em teste" → pedido #1 (gravar)' }],
    [500, { agente: 'Héstia', tipo: 'pedido', story: 'PROJ-101', pedido: 1, estado: 'aguardando', tarefas: ['gravar'] }],
    [300, { agente: 'Héstia', tipo: 'pedido', story: 'PROJ-102', pedido: 2, estado: 'aguardando', tarefas: ['gravar'] }],
    [300, { agente: 'Héstia', tipo: 'pedido', story: 'PROJ-101', pedido: 1, estado: 'rodando', tarefas: ['gravar'], tentativa: 1 }],
    [300, { agente: 'Zeus', tipo: 'fluxo_inicio', story: 'PROJ-101', job: 'karate-api-tests' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 1, ativo: 'Hermes', story: 'PROJ-101' }],
    [0, { agente: 'Zeus', tipo: 'log', msg: '1/5 Lendo a story PROJ-101' }],
    [900, { agente: 'Hermes', subagente: 'Pã', tipo: 'log', msg: 'Story PROJ-101: Login com e-mail e senha' }],
    [0, { agente: 'Hermes', tipo: 'story', titulo: 'Login com e-mail e senha', story: 'PROJ-101' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 2, ativo: 'Atena' }],
    [0, { agente: 'Zeus', tipo: 'log', msg: '2/5 Atena avaliando os critérios e gerando cenários' }],
    [900, { agente: 'Atena', tipo: 'avaliacao', pontos: 88, vagos: 0, total: 4 }],
    [0, { agente: 'Atena', subagente: 'Métis', tipo: 'log', msg: 'Critérios: 88/100 · 3 ok · 1 atenção · 0 vago(s)' }],
    [900, { agente: 'Atena', subagente: 'Nice', tipo: 'log', msg: '4 cenário(s) escritos por regras' }],
    [0, { agente: 'Atena', tipo: 'cenarios', total: 4, origem: 'regras' }],
    [0, { agente: 'Têmis', tipo: 'revisao', story: 'PROJ-101', aprovado: true, avisos: 0, novos: 4 }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 3, ativo: 'Hermes' }],
    [0, { agente: 'Zeus', tipo: 'log', msg: '3/5 Hermes criando os casos no Zephyr (4 novo(s), 0 reaproveitado(s))' }],
    [300, { agente: 'Hermes', subagente: 'Autólico', tipo: 'log', msg: 'Caso PROJ-T1 criado: Deve acessar a página inicial' }],
    [300, { agente: 'Hermes', subagente: 'Autólico', tipo: 'log', msg: 'Caso PROJ-T2 criado: Deve ver a mensagem "E-mail ou senha inválidos"' }],
    [300, { agente: 'Hermes', subagente: 'Autólico', tipo: 'log', msg: 'Caso PROJ-T3 criado: A conta deve ficar bloqueada por 15 minutos' }],
    [300, { agente: 'Hermes', subagente: 'Autólico', tipo: 'log', msg: 'Caso PROJ-T4 criado: O botão Entrar fica desabilitado' }],
    [0, { agente: 'Hermes', tipo: 'casos', novos: 4, reaproveitados: 0 }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 4, ativo: 'Hefesto' }],
    [0, { agente: 'Zeus', tipo: 'log', msg: '4/5 Hefesto executando karate-api-tests' }],
    [800, { agente: 'Hefesto', tipo: 'log', msg: 'Build de karate-api-tests na fila' }],
    [1500, { agente: 'Hefesto', tipo: 'log', msg: 'Acompanhando karate-api-tests #12' }],
    [1200, { agente: 'Têmis', tipo: 'prazo', story: 'PROJ-101', etapa: 4, alvo: 'Hefesto', prazo: 1200, msg: 'Etapa 4/5 (build no Jenkins) passou do prazo de 20,0 min: Hefesto ainda trabalhando' }],
    [4500, { agente: 'Hefesto', tipo: 'log', msg: 'karate-api-tests #12 terminou: UNSTABLE' }],
    [0, { agente: 'Hefesto', tipo: 'build', job: 'karate-api-tests', numero: 12, resultado: 'UNSTABLE', pass: 3, fail: 1, duracaoMs: 184000 }],
    [600, { agente: 'Talos', tipo: 'comparacao', story: 'PROJ-101', job: 'karate-api-tests', de: '#11', para: '#12', veredito: 'regressao', totais: { base: 4, atual: 4, regressoes: 1, pulados: 0, sumiram: 0, corrigidos: 0, novos: 0, maisLentos: 1 }, regressoes: ['PROJ-T3 A conta deve ficar bloqueada'], msg: '✗ #11 → #12: 1 regressão(ões) · 1 mais lento(s) (4 → 4 testes)' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 5, ativo: 'Hermes' }],
    [0, { agente: 'Zeus', tipo: 'log', msg: '5/5 Hermes gravando os resultados no ciclo' }],
    [300, { agente: 'Hermes', subagente: 'Eudoro', tipo: 'log', msg: 'PROJ-T1 → Pass no ciclo PROJ-C1' }],
    [300, { agente: 'Hermes', subagente: 'Eudoro', tipo: 'log', msg: 'PROJ-T2 → Pass no ciclo PROJ-C1' }],
    [300, { agente: 'Hermes', subagente: 'Eudoro', tipo: 'log', msg: 'PROJ-T3 → Fail no ciclo PROJ-C1' }],
    [300, { agente: 'Hermes', subagente: 'Eudoro', tipo: 'log', msg: 'PROJ-T4 → Pass no ciclo PROJ-C1' }],
    [0, { agente: 'Mnemósine', tipo: 'triagem', story: 'PROJ-101', contagem: { nova: 1, recorrente: 0, conhecida: 0, instavel: 0, voltou: 0 }, itens: [{ chave: 'PROJ-T3', nome: 'Conta bloqueada após 3 tentativas', tipo: 'nova', motivo: 'passava na execução anterior', bug: null, provavel: 'PROJ-88', jaVisto: 2 }] }],
    [0, { agente: 'Zeus', tipo: 'log', msg: 'Pronto: 3 ok, 1 falha (1 nova), 0 sem resultado → saida/PROJ-101' }],
    [0, { agente: 'Zeus', tipo: 'fluxo_fim', story: 'PROJ-101', titulo: 'Login com e-mail e senha', totais: { pass: 3, fail: 1, skip: 0 }, triagem: { nova: 1, recorrente: 0, conhecida: 0, instavel: 0, voltou: 0 }, pontos: 88, build: 'karate-api-tests #12' }],
    [2500, { agente: 'Argos', tipo: 'monitor_inicio' }],
    [600, { agente: 'Argos', tipo: 'alerta', nivel: 'erro', categoria: 'pipeline_falhou', msg: 'Jenkins karate-api-tests #12 terminou UNSTABLE' }],
    [0, { agente: 'Argos', tipo: 'alerta', nivel: 'aviso', categoria: 'cenario_instavel', msg: 'Cenário "PROJ-T3 A conta deve ficar bloqueada" está instável' }],
    [0, { agente: 'Argos', tipo: 'monitor', rodada: 2, pipelines: pipesDemo({ numero: 48, resultado: 'success', sucesso: 88 }, { numero: 12, resultado: 'UNSTABLE', duracaoS: 4.2, sucesso: 71 }), lentos: lentosDemo, fora: [], alertas: 2 }],
    [300, { agente: 'Héstia', tipo: 'pedido', story: 'PROJ-101', pedido: 1, estado: 'feito', tarefas: ['gravar'], resumo: '✗ PROJ-101: 3 ok · 1 falha' }],
    [4000, { agente: 'Héstia', tipo: 'pedido', story: 'PROJ-102', pedido: 2, estado: 'rodando', tarefas: ['gravar'], tentativa: 1 }],
    [700, { agente: 'Zeus', tipo: 'fluxo_inicio', story: 'PROJ-102', job: 'karate-api-tests' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 1, ativo: 'Hermes', story: 'PROJ-102' }],
    [300, { agente: 'Têmis', tipo: 'tentativa', sistema: 'Jira', n: 2, de: 3, motivo: 'HTTP 503', msg: 'Jira respondeu HTTP 503 em GET; nova tentativa 2/3 em 0,5 s' }],
    [600, { agente: 'Hermes', tipo: 'story', titulo: 'Recuperar senha', story: 'PROJ-102' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 2, ativo: 'Atena' }],
    [600, { agente: 'Atena', tipo: 'avaliacao', pontos: 95, vagos: 0, total: 3 }],
    [600, { agente: 'Atena', tipo: 'cenarios', total: 3, origem: 'regras' }],
    [0, { agente: 'Têmis', tipo: 'revisao', story: 'PROJ-102', aprovado: true, avisos: 1, novos: 2 }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 3, ativo: 'Hermes' }],
    [300, { agente: 'Hermes', subagente: 'Autólico', tipo: 'log', msg: 'Caso PROJ-T5 criado: Deve receber o e-mail de recuperação' }],
    [300, { agente: 'Hermes', subagente: 'Autólico', tipo: 'log', msg: 'Caso PROJ-T6 criado: O link expira em 30 minutos' }],
    [0, { agente: 'Hermes', tipo: 'casos', novos: 2, reaproveitados: 1 }],
    [0, { agente: 'Íris', tipo: 'plano', story: 'PROJ-102', origem: 'sinais', escolhidas: [{ nome: 'api', motivo: 'label api' }, { nome: 'web', motivo: 'componente Portal Web' }, { nome: 'app', motivo: 'tag @app' }], puladas: [] }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 4, ativo: 'Hefesto' }],
    [4000, { agente: 'Hefesto', tipo: 'build', camada: 'api', job: 'karate-api-tests', numero: 13, resultado: 'SUCCESS', pass: 3, fail: 0 }],
    [0, { agente: 'Hefesto', tipo: 'build', camada: 'web', job: 'playwright · e2e.yml', numero: 8, resultado: 'SUCCESS', pass: 3, fail: 0 }],
    [0, { agente: 'Hefesto', tipo: 'build', camada: 'app', job: 'appium · android', numero: null, resultado: 'SUCCESS', pass: 2, fail: 0 }],
    [0, { agente: 'Íris', tipo: 'cobertura', story: 'PROJ-102', cobertos: 3, total: 3, faltando: 1, camadas: [{ nome: 'api', pass: 3, fail: 0, semCenario: 0 }, { nome: 'web', pass: 3, fail: 0, semCenario: 0 }, { nome: 'app', pass: 2, fail: 0, semCenario: 1 }] }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 5, ativo: 'Hermes' }],
    [300, { agente: 'Hermes', subagente: 'Eudoro', tipo: 'log', msg: 'PROJ-T5 → Pass no ciclo PROJ-C1' }],
    [0, { agente: 'Zeus', tipo: 'fluxo_fim', story: 'PROJ-102', titulo: 'Recuperar senha', totais: { pass: 3, fail: 0, skip: 0 }, pontos: 95, build: 'karate-api-tests #13' }],
    [300, { agente: 'Héstia', tipo: 'pedido', story: 'PROJ-102', pedido: 2, estado: 'feito', tarefas: ['gravar'], resumo: '✓ PROJ-102: 3 ok · 0 falha' }],
    [5000, { agente: 'Zeus', tipo: 'fluxo_inicio', story: 'PROJ-105', job: 'karate-api-tests' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 1, ativo: 'Hermes', story: 'PROJ-105' }],
    [600, { agente: 'Hermes', tipo: 'story', titulo: 'Atualizar endereço de entrega', story: 'PROJ-105' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 2, ativo: 'Atena' }],
    [600, { agente: 'Atena', tipo: 'avaliacao', pontos: 90, vagos: 0, total: 3 }],
    [600, { agente: 'Atena', tipo: 'cenarios', total: 3, origem: 'regras' }],
    [0, { agente: 'Têmis', tipo: 'revisao', story: 'PROJ-105', aprovado: true, avisos: 0, novos: 3 }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 3, ativo: 'Hermes' }],
    [0, { agente: 'Hermes', tipo: 'casos', novos: 3, reaproveitados: 0 }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 4, ativo: 'Hefesto' }],
    [2500, { agente: 'Hefesto', tipo: 'erro', etapa: 4, msg: 'Etapa 4/5 · executar o job karate-api-tests no Jenkins: Jenkins: login recusado: confira o usuário e o token no .env (HTTP 401)' }],
    [0, { agente: 'Têmis', tipo: 'incidente_aberto', incidente: 1, story: 'PROJ-105', etapa: 4, alvo: 'Hefesto', categoria: '', ambiente: true, job: 'karate-api-tests', erro: 'Etapa 4/5 · executar o job karate-api-tests no Jenkins: Jenkins: login recusado: confira o usuário e o token no .env (HTTP 401)' }],
    [0, { agente: 'Têmis', tipo: 'escalada', story: 'PROJ-105', etapa: 4, alvo: 'Hefesto', categoria: 'acesso', ambiente: true, acao: 'Confira ou renove o token no .env (ou peça a permissão a quem administra o sistema).' }],
    [0, { agente: 'Eco', tipo: 'aviso', story: 'PROJ-105', aviso: 'escalada', canais: ['teams'], msg: 'Avisei (teams): PROJ-105: Hefesto parou na etapa 4/5' }],
    [0, { agente: 'Têmis', tipo: 'incidente_orientado', incidente: 1, story: 'PROJ-105', categoria: 'acesso', ambiente: true, acao: 'Confira ou renove o token no .env (ou peça a permissão a quem administra o sistema).' }],
    [9000, { agente: 'Zeus', tipo: 'fluxo_inicio', story: 'PROJ-104', job: 'karate-api-tests' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 1, ativo: 'Hermes', story: 'PROJ-104' }],
    [600, { agente: 'Hermes', tipo: 'story', titulo: 'Cadastro de produtos', story: 'PROJ-104' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 2, ativo: 'Atena' }],
    [600, { agente: 'Atena', tipo: 'avaliacao', pontos: 25, vagos: 3, total: 4 }],
    [600, { agente: 'Atena', tipo: 'cenarios', total: 4, origem: 'regras' }],
    [0, { agente: 'Têmis', tipo: 'revisao', story: 'PROJ-104', aprovado: false, bloqueios: 4, msg: 'Critérios com 25/100 (mínimo 40): ajuste a story' }],
    [0, { agente: 'Zeus', tipo: 'fluxo_fim', story: 'PROJ-104', titulo: 'Cadastro de produtos', bloqueado: true, motivo: 'revisao', totais: { pass: 0, fail: 0, skip: 0 }, pontos: 25 }],
    [7000, { agente: 'Zeus', tipo: 'fluxo_inicio', story: 'PROJ-106', job: 'karate-api-tests' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 1, ativo: 'Hermes', story: 'PROJ-106' }],
    [600, { agente: 'Hermes', tipo: 'story', titulo: 'Cupom de desconto no carrinho', story: 'PROJ-106' }],
    [0, { agente: 'Zeus', tipo: 'etapa', etapa: 2, ativo: 'Atena' }],
    [600, { agente: 'Atena', tipo: 'avaliacao', pontos: 92, vagos: 0, total: 3 }],
    [600, { agente: 'Atena', tipo: 'cenarios', total: 3, origem: 'regras' }],
    [0, { agente: 'Têmis', tipo: 'aguardando_aprovacao', story: 'PROJ-106', novos: 3, msg: 'Aguardando aprovação: npm run temis -- aprovar PROJ-106' }],
    [0, { agente: 'Eco', tipo: 'aviso', story: 'PROJ-106', aviso: 'aprovacao', canais: ['teams', 'email'], msg: 'Avisei (teams, email): PROJ-106 espera a sua aprovação' }],
    [0, { agente: 'Zeus', tipo: 'fluxo_fim', story: 'PROJ-106', titulo: 'Cupom de desconto no carrinho', bloqueado: true, motivo: 'aprovacao', totais: { pass: 0, fail: 0, skip: 0 }, pontos: 92 }],
    [5000, { agente: 'Têmis', tipo: 'aprovacao', story: 'PROJ-106', por: 'david', novos: 3, msg: 'Aprovado por david' }],
    [9000, null],
  ];
  // com agentes de fora (Jano) no andar de cima, uma story passa por eles (descem de elevador). Os agentes
  // do projeto que moram lá (Cairós, Eco, Talos) têm papel próprio e não fazem o trabalho do Hermes ou do Hefesto.
  const deFora = ORDEM.slice(10).filter(n => !CONHECIDOS[n]);
  const [A, B] = [deFora[0], deFora[1] || deFora[0]];
  if (A) {
    const fim101 = roteiroDemo.findIndex(([, e]) => e && e.tipo === 'fluxo_fim' && e.story === 'PROJ-101');
    roteiroDemo.splice(fim101 + 1, 0,
      [5000, { agente: 'Zeus', tipo: 'fluxo_inicio', story: 'PROJ-201', job: 'karate-api-tests' }],
      [0, { agente: 'Zeus', tipo: 'etapa', etapa: 1, ativo: A, story: 'PROJ-201' }],
      [600, { agente: A, tipo: 'story', titulo: 'Carrinho de compras', story: 'PROJ-201' }],
      [0, { agente: 'Zeus', tipo: 'etapa', etapa: 2, ativo: 'Atena' }],
      [600, { agente: 'Atena', tipo: 'avaliacao', pontos: 82, vagos: 0, total: 3 }],
      [600, { agente: 'Atena', tipo: 'cenarios', total: 3, origem: 'regras' }],
      [0, { agente: 'Zeus', tipo: 'etapa', etapa: 3, ativo: 'Hermes' }],
      [300, { agente: 'Hermes', subagente: 'Autólico', tipo: 'log', msg: 'Caso PROJ-T7 criado: Deve somar os itens do carrinho' }],
      [0, { agente: 'Hermes', tipo: 'casos', novos: 3, reaproveitados: 0 }],
      [0, { agente: 'Zeus', tipo: 'etapa', etapa: 4, ativo: B }],
      [3500, { agente: B, tipo: 'build', job: 'karate-api-tests', numero: 14, resultado: 'SUCCESS', pass: 3, fail: 0 }],
      [0, { agente: 'Zeus', tipo: 'etapa', etapa: 5, ativo: 'Hermes' }],
      [300, { agente: 'Hermes', subagente: 'Eudoro', tipo: 'log', msg: 'PROJ-T7 → Pass no ciclo PROJ-C1' }],
      [0, { agente: 'Zeus', tipo: 'fluxo_fim', story: 'PROJ-201', titulo: 'Carrinho de compras', totais: { pass: 3, fail: 0, skip: 0 }, pontos: 82, build: 'karate-api-tests #14' }],
    );
  }
  for (let i = 0; ; i = (i + 1) % roteiroDemo.length) {
    const [espera, ev] = roteiroDemo[i];
    await dormir(espera);
    while (fila.length || processando) await dormir(150);   // na demonstração, cada cena termina antes da próxima
    if (ev) { const e = guardar({ ...ev, ts: new Date().toISOString() }); if (replay) aoVivoEmEspera.push(e); else receber(e); }
    while (replay) await dormir(300);
  }
}
