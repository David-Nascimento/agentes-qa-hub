// Painel · cenas: cada evento vira uma cena; o Hermes leva as demandas; vida no escritório.
'use strict';

// ================================================================== motor das cenas
let vel = 1;          // acelera quando os eventos chegam mais rápido que as cenas
let pular = false;    // aba escondida: aplica o estado sem animar
let geracao = 0;      // muda quando uma cena é interrompida
const VEL_ANDAR = 140; // unidades por segundo
const voos = [];
let zephyrBrilho = 0;
const dormir = ms => new Promise(r => setTimeout(r, ms));

function teleportar(a, chave) {
  if (!existe(chave)) chave = `mesa:${a.nome}`;
  const p = pontos(chave)[0];
  a.x = p.x; a.y = p.y; a.local = chave; a.caminho = []; a.destino = null; a.piso = pisoDe(chave); a.oculto = false;
  a.pose = chave.startsWith('mesa:') ? 'sentado' : 'em_pe';
  const r = a.chegou; a.chegou = null; if (r) r();
}
function casaTodos() {
  for (const a of Object.values(atores)) { teleportar(a, `mesa:${a.nome}`); a.carregando = null; a.bolha = null; }
  if (seguir) pisoVisivel = 0;
  for (const v of voos.splice(0)) v.fim();
}
function finalizarMovimentos() {
  for (const a of Object.values(atores)) if (a.caminho.length) teleportar(a, a.destino);
  for (const v of voos.splice(0)) v.fim();
}
const maos = a => ({ x: a.x, y: a.y - 16, piso: a.piso });

// câmera: mostra o andar onde a ação está (o usuário pode fixar um andar nos botões)
let pisoVisivel = 0, seguir = true, ultimaTroca = 0, focoPendente = null;
const portaAte = {};
function focar(piso) {
  if (!seguir || piso === pisoVisivel) { if (piso === pisoVisivel) focoPendente = null; return; }
  if (performance.now() - ultimaTroca < 1500) { focoPendente = piso; return; }
  pisoVisivel = piso; ultimaTroca = performance.now(); focoPendente = null;
}

// curva nas quinas (ADR 0023): cada canto do caminho vira uma curva curta (raio até 8), sem sair do corredor livre
function suavizar(ini, cam) {
  const pts = [ini, ...cam];
  if (pts.length < 3) return cam;
  const out = [];
  for (let k = 1; k < pts.length - 1; k++) {
    const A = pts[k - 1], Q = pts[k], B = pts[k + 1];
    const la = Math.hypot(A.x - Q.x, A.y - Q.y), lb = Math.hypot(B.x - Q.x, B.y - Q.y);
    const raio = Math.min(8, la / 2, lb / 2);
    if (raio < 1) { out.push(Q); continue; }
    const p1 = { x: Q.x + (A.x - Q.x) / la * raio, y: Q.y + (A.y - Q.y) / la * raio };
    const p2 = { x: Q.x + (B.x - Q.x) / lb * raio, y: Q.y + (B.y - Q.y) / lb * raio };
    for (let i = 0; i <= 4; i++) { const u = i / 4, v = 1 - u; out.push({ x: v * v * p1.x + 2 * u * v * Q.x + u * u * p2.x, y: v * v * p1.y + 2 * u * v * Q.y + u * u * p2.y }); }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
// no meio de um trajeto, o novo caminho sai de onde a pessoa está (sem teletransporte)
function rotaDoPonto(a, para) {
  const B = pontos(para)[0], de = { x: a.x, y: a.y };
  let melhor = null;
  for (const chega of ladosDe(para)) {
    const cam = [...caminhoNaGrade(pisoDe(para), de, chega), ...(para.startsWith('mesa:') ? [B] : [])];
    const c = comprimento(de, cam);
    if (!melhor || c < melhor.c) melhor = { c, cam };
  }
  return melhor.cam;
}
function caminhar(a, chave) {
  if (!a.caminho.length && a.local === chave) return Promise.resolve();
  if (pular) { teleportar(a, chave); return Promise.resolve(); }
  focar(a.piso);
  const antes = a.chegou; a.chegou = null; if (antes) antes(); // a cena que esperava o trajeto antigo já foi trocada
  const bruto = a.caminho.length ? rotaDoPonto(a, chave) : rota(a.local, chave);
  return new Promise(res => { a.caminho = suavizar({ x: a.x, y: a.y }, bruto); a.destino = chave; a.chegou = res; a.percorrido = 0; });
}
async function andar(nome, chave) {
  const a = atores[nome];
  if (!a || !existe(chave)) return;
  if (a.caminho.length && pisoDe(a.destino) !== a.piso) teleportar(a, a.destino); // no meio da troca de andar: termina a troca
  if (!a.caminho.length && a.local === chave) return;
  if (pular) { teleportar(a, chave); return; }
  const g = geracao;
  const destino = pisoDe(chave);
  if (destino !== a.piso) {
    // outro andar: vai até o elevador, some, aparece no elevador do andar de destino
    await caminhar(a, `elevador:${a.piso}`);
    if (g !== geracao) return;
    portaAte[a.piso] = performance.now() + 1100 / vel;
    await dormir(300 / vel);
    if (g !== geracao) return;
    a.oculto = true;
    await dormir(pular ? 0 : 1000 / vel);
    if (g !== geracao) return;
    teleportar(a, `elevador:${destino}`);
    portaAte[destino] = performance.now() + 1000 / vel;
    focar(destino);
    await dormir(pular ? 0 : 250 / vel);
    if (g !== geracao) return;
  }
  await caminhar(a, chave);
}
function lancar(de, para, item, ms = 700) {
  if (pular) return Promise.resolve();
  if (de.piso !== para.piso) {
    // entre andares o papel vai pelo elevador
    const porta = piso => ({ x: ELEVADOR.x, y: 52, piso });
    return lancar(de, porta(de.piso), item, ms * 0.7)
      .then(() => { portaAte[de.piso] = performance.now() + 600 / vel; return dormir(500 / vel); })
      .then(() => { portaAte[para.piso] = performance.now() + 900 / vel; focar(para.piso); return dormir(200 / vel); })
      .then(() => lancar(porta(para.piso), para, item, ms * 0.8));
  }
  return new Promise(res => voos.push({ item, story: storyDaCena, piso: de.piso, x0: de.x, y0: de.y, x1: para.x, y1: para.y, t0: performance.now(), dur: ms / vel, fim: res }));
}
function falar(nome, frase, tipo = 'fala', ms = 1600) {
  const a = atores[nome] || SUB_MESAS[nome]; // subagente (ADR 0039) fala da mesa menor dele
  if (!a) return Promise.resolve();
  if (estado[nome]) estado[nome].ultimo = Math.max(estado[nome].ultimo, agora()); // quem fala (ou é chamado) acorda
  focar(a.piso);
  a.bolha = { texto: curto(frase, 40), tipo, ate: performance.now() + ms / vel, assunto: assuntoDaCena, story: storyDaCena };
  return pular ? Promise.resolve() : dormir(ms / vel);
}

// cada cena recebe um "roteiro": se a cena for interrompida, os passos seguintes viram nada
function roteiro() {
  const g = geracao;
  const ok = () => g === geracao;
  const nada = Promise.resolve();
  return {
    andar: (n, k) => ok() ? andar(n, k) : nada,
    falar: (n, f, tipo, ms) => ok() ? falar(n, f, tipo, ms) : nada,
    esperar: ms => ok() && !pular ? dormir(ms / vel) : nada,
    entregar: (de, para, item, ms) => ok() && atores[de] && atores[para] ? lancar(maos(atores[de]), maos(atores[para]), item, ms) : nada,
    lancarPara: (de, ponto, item, ms) => {
      const s = SUB_MESAS[de], a = atores[de] || (s && { x: s.cx, y: s.sy, piso: s.piso }); // da mesa do subagente também
      return ok() && a ? lancar(maos(a), ponto, item, ms) : nada;
    },
    pegar: (n, item) => { if (ok() && atores[n]) atores[n].carregando = item; },
    emote: (n, tipo, ms) => { if (ok() && atores[n]) atores[n].emote = { tipo, ate: performance.now() + ms / vel }; },
    comemorar: (nomes, ms) => { if (ok()) for (const n of nomes) if (atores[n]) atores[n].pulaAte = performance.now() + ms / vel; },
    // o mensageiro (Hermes) vai até quem entrega, pega o item, leva até quem recebe e entrega na mão.
    // Sem Hermes, o papel voa de mesa em mesa como antes.
    levar: async (de, para, item, o = {}) => {
      if (!ok() || !atores[de] || !atores[para] || de === para) return;
      const m = MENSAGEIRO();
      if (!m) { await lancar(maos(atores[de]), maos(atores[para]), item); if (ok() && o.resposta) await falar(para, o.resposta, 'fala', 1000); return; }
      if (de !== m) {
        await andar(m, `visita:${de}`);
        if (!ok()) return;
        if (o.pede) await falar(de, o.pede, o.tipoPede || 'fala', 1100);
        if (!ok()) return;
        await lancar(maos(atores[de]), maos(atores[m]), item, 380);
      }
      if (!ok()) return;
      atores[m].carregando = item; atores[m].etiqueta = storyDaCena;
      if (para === m) return;
      await andar(m, `visita:${para}`);
      if (!ok()) return;
      if (o.fala) await falar(m, o.fala, o.tipo || 'fala', 1100);
      if (!ok()) return;
      atores[m].carregando = null;
      await lancar(maos(atores[m]), maos(atores[para]), item, 380);
      if (ok() && o.resposta) await falar(para, o.resposta, 'fala', 1000);
    },
    vivo: ok,
  };
}
// Só uma pessoa anda pelo escritório (ADR 0023): o Hermes, mensageiro dos deuses, leva as demandas de mesa em mesa.
const MENSAGEIRO = () => (atores.Hermes ? 'Hermes' : null);

const ORDENS = {
  1: e => [`${e.ativo}, busca a ${e.story || fluxo?.story || 'story'} no Jira`, 'Indo pro Jira!'],
  2: e => [`${e.ativo}, avalia os critérios`, 'Deixa comigo!'],
  3: e => [`${e.ativo}, cadastra os casos`, 'Pro Zephyr!'],
  4: e => [`${e.ativo}, roda o ${fluxo?.job || 'job'}`, 'Acendendo a forja!'],
  5: e => [`${e.ativo}, grava os resultados`, 'Gravando no ciclo!'],
};
const ESTACAO_DA_ETAPA = { 1: 'jira', 3: 'zephyr', 4: 'jenkins', 5: 'zephyr' };
const tem = n => !!atores[n];

async function cena(e, r) {
  const quem = tem(e.agente) ? e.agente : 'Zeus';
  const M = MENSAGEIRO();
  switch (e.tipo) {
    case 'fluxo_inicio': {
      // quem estava na sala de incidente volta para a mesa
      for (const n of ORDEM) if (n !== M && atores[n].local !== `mesa:${n}`) r.andar(n, `mesa:${n}`);
      for (const n of ORDEM) r.emote(n, '!', 1000);
      await r.esperar(400);
      await r.falar('Zeus', `Nova story: ${e.story}!`, 'fala', 1700);
      if (e.dryRun) await r.falar('Zeus', 'Modo simulado (DRY_RUN)', 'alerta', 1300);
      if (e.feature) await r.falar('Zeus', 'Usando a .feature revisada', 'fala', 1300);
      break;
    }
    case 'etapa': {
      // o Zeus dá a ordem da mesa dele; só o mensageiro sai para o Jira ou o Zephyr
      const alvo = e.ativo;
      if (!tem(alvo)) break;
      if (alvo !== 'Zeus') {
        const [ordem, resposta] = ORDENS[e.etapa] ? ORDENS[e.etapa](e) : [`${alvo}, sua vez`, 'Deixa comigo!'];
        await r.falar('Zeus', ordem, 'fala', 1500);
        await r.falar(alvo, resposta, 'fala', 1000);
      }
      if (alvo === M && ESTACAO_DA_ETAPA[e.etapa] && ESTACAO_DA_ETAPA[e.etapa] !== 'jenkins') await r.andar(M, ESTACAO_DA_ETAPA[e.etapa]);
      break;
    }
    case 'story': {
      const destino = tem('Atena') ? 'Atena' : 'Zeus';
      await r.falar(quem, `${e.story}: ${e.titulo || ''}`, 'fala', 1800);
      await r.levar(quem, destino, 'envelope', { fala: 'Story nova pra você!', resposta: 'Vou ler os critérios' });
      break;
    }
    case 'avaliacao': {
      const p = e.pontos;
      const tipo = p == null ? 'alerta' : p >= 70 ? 'ok' : p >= 40 ? 'alerta' : 'erro';
      await r.falar(quem, p == null || !e.total ? 'Story sem critérios de aceite' : `Critérios: ${p}/100`, tipo, 1800);
      if (e.vagos > 0 && tem('Zeus') && quem !== 'Zeus') {
        await r.falar(quem, `Zeus, ${e.vagos} critério(s) vago(s)!`, 'erro', 1600);
        await r.falar('Zeus', 'Precisa revisar a story', 'alerta', 1300);
      }
      break;
    }
    case 'cenarios': {
      const como = /^ia/.test(e.origem || '') ? 'pela IA' : e.origem === 'revisado' ? 'revisados' : 'prontos';
      await r.falar(quem, `${e.total} cenário(s) ${como}`, 'ok', 1500);
      if (M) {
        await r.levar(quem, M, 'cartao', { pede: 'Leva pro Zephyr?' });
        await r.falar(M, 'Recebi! Vou cadastrar', 'fala', 1100);
      } else {
        const cartas = [];
        for (let i = 0; i < Math.min(5, Math.max(1, e.total || 1)); i++) { cartas.push(r.entregar(quem, 'Zeus', 'cartao', 850)); await r.esperar(170); }
        await Promise.all(cartas);
      }
      break;
    }
    case 'casos': {
      const prox = tem('Hefesto') ? 'Hefesto' : 'Zeus';
      await r.falar(quem, `${e.novos} caso(s) novo(s)${e.reaproveitados ? ` · ${e.reaproveitados} reuso` : ''}`, 'ok', 1500);
      await r.levar(quem, prox, 'caixa', { fala: 'Casos prontos, pode rodar!', resposta: 'Forja acesa!' });
      break;
    }
    case 'plano': {
      // a Íris decide as camadas; o mensageiro leva o plano para o Hefesto
      if (!tem('Íris')) break;
      const para = tem('Hefesto') ? 'Hefesto' : 'Zeus';
      const nomes = (e.escolhidas || []).map(c => c.nome);
      await r.falar('Íris', `Esta roda em ${nomes.join(', ')}`, 'fala', 1400);
      for (const c of (e.escolhidas || []).slice(0, 3)) await r.falar('Íris', `${c.nome}: ${c.motivo}`.slice(0, 48), 'fala', 1000);
      if ((e.puladas || []).length) await r.falar('Íris', `Fora: ${e.puladas.join(', ')}`, 'alerta', 1000);
      await r.levar('Íris', para, 'bilhete', { fala: `Plano da Íris: ${nomes.join(', ')}`, resposta: 'Fechado!' });
      break;
    }
    case 'build': {
      const falhou = e.fail > 0 || e.resultado === 'FAILURE';
      const simulado = e.resultado === 'SIMULADO';
      await r.falar(quem, simulado ? 'Build simulado (DRY_RUN)' : `${e.camada ? `${e.camada}: ` : ''}${e.job}${e.numero != null ? ` #${e.numero}` : ''}: ${e.resultado}`, simulado ? 'alerta' : falhou ? 'erro' : 'ok', 1800);
      // build longo (2 min ou mais): quem esperou estica os braços
      if (!simulado && (e.duracaoMs || 0) >= 120000) for (const n of [quem, 'Zeus']) if (atores[n] && atores[n].pose === 'sentado') atores[n].alongarAte = performance.now() + 2600 / vel;
      const para = M || 'Zeus';
      await r.levar(quem, para, 'relatorio', { pede: `${e.pass} ok · ${e.fail} falha`, tipoPede: falhou ? 'erro' : 'ok', resposta: 'Vou gravar no ciclo' });
      if (para === M) await r.falar(M, 'Vou gravar no ciclo', 'fala', 1000);
      break;
    }
    case 'quadro': {
      // ADR 0032: o Cairós vê a story cair na coluna de teste; o pedido segue para a Héstia
      if (!tem('Cairós')) break;
      await r.falar('Cairós', `${e.story} em "${e.status}"!`, 'fala', 1500);
      break;
    }
    case 'comparacao': {
      // ADR 0037: o Talos faz a ronda entre a base e a execução de agora
      if (!tem('Talos')) break;
      const t = e.totais || {};
      const fala = e.veredito === 'regressao' ? `${t.regressoes} regressão(ões)!` : e.veredito === 'atencao' ? `${(t.pulados || 0) + (t.sumiram || 0)} teste(s) a menos` : 'Nada quebrou desde a base';
      await r.falar('Talos', `${e.de} → ${e.para}: ${fala}`, e.veredito === 'regressao' ? 'erro' : e.veredito === 'atencao' ? 'alerta' : 'ok', 1800);
      break;
    }
    case 'aviso': {
      // ADR 0031: o Eco repete fora do terminal (Teams, e-mail) o que precisa da pessoa
      if (!tem('Eco')) break;
      await r.falar('Eco', (e.canais || []).length ? `Avisei no ${e.canais.join(' e ')}` : 'Não consegui avisar!', (e.canais || []).length ? 'ok' : 'erro', 1500);
      break;
    }
    case 'bug': {
      // ADR 0030: o Hermes leva o bug ao quiosque do Jira, como leva os casos ao Zephyr
      const M2 = MENSAGEIRO();
      await r.falar('Mnemósine', e.jaExistia ? `Já tem bug: ${e.bug}` : `Bug para ${e.caso}!`, e.jaExistia ? 'fala' : 'alerta', 1500);
      if (!e.jaExistia && M2) await r.levar('Mnemósine', M2, 'relatorio', { fala: `Abre o ${e.bug} no Jira` });
      break;
    }
    case 'triagem': {
      // a Mnemósine lembra: separa o que olhar primeiro do que já se sabe (falando da mesa dela)
      const itens = e.itens || [];
      if (!itens.length) break;
      const nova = itens.find(i => i.tipo === 'nova');
      const conhecida = itens.find(i => i.tipo === 'conhecida');
      const instavel = itens.find(i => i.tipo === 'instavel');
      const recorrente = itens.find(i => i.tipo === 'recorrente');
      if (nova) await r.falar(quem, `Falha nova: ${nova.chave || nova.nome}!`, 'erro', 1700);
      if (recorrente) await r.falar(quem, `${recorrente.chave || recorrente.nome} de novo, sem bug`, 'alerta', 1600);
      if (conhecida) await r.falar(quem, `${conhecida.chave || conhecida.nome}: bug ${conhecida.bug}`, 'fala', 1500);
      const provavel = itens.find(i => i.provavel && i.tipo !== 'conhecida');
      if (provavel) await r.falar(quem, `Parece o bug ${provavel.provavel}`, 'alerta', 1500);
      const visto = itens.find(i => i.jaVisto && i.tipo !== 'conhecida');
      if (visto) await r.falar(quem, `Esse erro já vi ${visto.jaVisto}x`, 'fala', 1300);
      if (instavel) await r.falar(quem, `${instavel.chave || instavel.nome} instável de novo`, 'alerta', 1500);
      await r.levar(quem, 'Zeus', 'bilhete', { fala: 'Triagem da Mnemósine' });
      await r.falar('Zeus', nova ? 'Prioridade: a falha nova' : recorrente ? 'Abre um bug para ela' : 'Nada novo: segue', nova ? 'alerta' : 'fala', 1500);
      break;
    }
    case 'fluxo_fim': {
      const tot = e.totais || {};
      if (M && !e.bloqueado) await r.levar(M, 'Zeus', 'relatorio', { fala: 'Resultados gravados!', tipo: 'ok' });
      const fala = e.parcial === 'cenarios' ? `${e.story}: cenários prontos` : e.parcial === 'casos' ? `${e.story}: casos criados` : e.parcial === 'executar' ? `${e.story}: ${tot.pass ?? 0} ok · ${tot.fail ?? 0} falha (sem gravar)` : e.motivo === 'aprovacao' ? `${e.story}: esperando aprovação` : e.motivo === 'revisao' ? `${e.story} barrada pela Têmis` : e.bloqueado ? `${e.story} bloqueada: revisar critérios` : `${e.story}: ${tot.pass ?? 0} ok · ${tot.fail ?? 0} falha`;
      await r.falar('Zeus', fala, e.bloqueado ? 'alerta' : tot.fail ? 'erro' : 'ok', 2400);
      if (!e.bloqueado && !tot.fail) { r.comemorar(ORDEM, 2200); await r.esperar(2200); }
      else if (!e.bloqueado && tem('Hefesto')) await r.falar('Hefesto', 'Vou olhar a falha', 'alerta', 1500);
      else if (e.bloqueado && e.motivo !== 'aprovacao' && tem('Atena')) await r.falar('Atena', 'Mando os pontos vagos pro PO', 'alerta', 1500);
      if (M) await r.andar(M, `mesa:${M}`);
      break;
    }
    case 'erro': {
      // a etapa falhou: quem falhou, o Zeus e a Mnemósine se reúnem na sala de incidente;
      // o Hermes busca o relato na mesa de quem falhou e leva até a mesa de reunião
      const motivo = (e.msg || 'Erro').replace(/^Etapa \d+\/5 · [^:]+: /, '');
      await r.falar(quem, motivo, 'erro', 2200);
      if (M) await r.levar(quem, M, 'relatorio', { pede: 'Leva pra sala de incidente!', tipoPede: 'erro' });
      // com outra story rodando, o time segue nas mesas (a outra precisa deles) e só o relato vai para a sala
      const reunir = !algumaRodando(e.story);
      const reuniao = [reunir && quem !== M ? r.andar(quem, 'incidente1') : null];
      if (reunir && quem !== 'Zeus' && 'Zeus' !== M) reuniao.push(r.andar('Zeus', 'incidente2'));
      const memoria = tem('Mnemósine') && quem !== 'Mnemósine';
      if (reunir && memoria) reuniao.push(r.andar('Mnemósine', 'incidente4'));
      if (M) reuniao.push(r.andar(M, 'incidente3'));
      await Promise.all(reuniao);
      if (M) { r.pegar(M, null); await r.lancarPara(M, { ...ESTACOES.incidente2.visita, piso: 0 }, 'relatorio', 450); }
      await r.falar('Zeus', 'Sala de incidente: o que houve?', 'alerta', 1500);
      if (quem !== 'Zeus') await r.falar(quem, motivo, 'erro', 2400);
      if (memoria) await r.falar('Mnemósine', 'Vou ver se já vimos esse erro', 'fala', 1600);
      if (M) await r.andar(M, `mesa:${M}`);
      break;
    }
    case 'cobertura': {
      if (!tem('Íris')) break;
      for (const c of (e.camadas || []).slice(0, 3)) {
        await r.falar('Íris', c.erro ? `${c.nome}: não rodou` : `${c.nome}: ${c.pass} ok · ${c.fail} falha`, c.erro ? 'erro' : c.fail ? 'alerta' : 'ok', 1200);
      }
      await r.falar('Íris', e.faltando ? `${e.cobertos}/${e.total} cobertos · ${e.faltando} faltando` : `${e.cobertos}/${e.total} cenários cobertos`, e.faltando || e.cobertos < e.total ? 'alerta' : 'ok', 1600);
      break;
    }
    case 'revisao': {
      if (!tem('Têmis')) break;
      if (e.aprovado) {
        await r.falar('Têmis', e.avisos ? `Revisado: ${e.avisos} aviso(s), pode gravar` : 'Revisado: pode gravar ✓', 'ok', 1400);
        if (M) await r.falar(M, 'Valeu, Têmis!', 'fala', 800);
      } else {
        await r.falar('Têmis', 'Barrado antes do Zephyr!', 'erro', 1400);
        await r.falar('Têmis', e.msg || 'Revisão reprovada', 'erro', 2400);
        await r.falar('Zeus', 'Ninguém grava nada então', 'alerta', 1300);
      }
      break;
    }
    case 'aguardando_aprovacao': {
      if (!tem('Têmis')) break;
      await r.falar('Têmis', 'Pausa: preciso de um humano', 'alerta', 1600);
      await r.falar('Têmis', `npm run temis -- aprovar ${e.story}`, 'alerta', 2200);
      break;
    }
    case 'aprovacao': {
      if (!tem('Têmis')) break;
      await r.falar('Têmis', `${e.story} aprovada por ${e.por || 'QA'} ✓`, 'ok', 1800);
      if (tem('Zeus')) await r.falar('Zeus', 'Pode rodar de novo!', 'fala', 1100);
      break;
    }
    case 'tentativa':
      if (tem('Têmis')) await r.falar('Têmis', `${e.sistema} ${e.motivo}: tento de novo (${e.n}/${e.de})`, 'alerta', 1500);
      break;
    case 'prazo':
    case 'lenta': {
      if (!tem('Têmis')) break;
      const alvo = tem(e.alvo) ? e.alvo : 'Zeus';
      r.emote('Têmis', '!', 900);
      await r.falar('Têmis', e.tipo === 'prazo' ? `${alvo}, passou do prazo!` : `${alvo}, bem mais lento que o normal`, 'alerta', 1500);
      await r.falar(alvo, e.tipo === 'prazo' ? 'Quase lá, o build tá pesado' : 'Vou ver o que pesou', 'fala', 1300);
      break;
    }
    case 'escalada': {
      if (!tem('Têmis')) break;
      await r.andar('Têmis', 'incidente3');
      await r.falar('Têmis', `Escalado: ${e.categoria}`, 'alerta', 1400);
      await r.falar('Têmis', e.acao || 'Precisa de uma pessoa', 'alerta', 2600);
      break;
    }
    case 'pedido': {
      // fila do escritório (ADR 0026): a Héstia recebe o pedido; quando ele começa, o Hermes leva ao Zeus
      if (!tem('Héstia')) break;
      if (e.estado === 'aguardando') await r.falar('Héstia', e.retomado ? `#${e.pedido} ${e.story} volta: retoma de onde parou` : `Pedido #${e.pedido}: ${e.story}`, 'fala', 1300);
      else if (e.estado === 'rodando') await r.levar('Héstia', 'Zeus', 'envelope', { pede: e.tentativa > 1 ? `Retomando a ${e.story}` : `${e.story}${e.tarefas?.length && e.tarefas[0] !== 'gravar' ? ` · ${e.tarefas.join(', ')}` : ''}`, resposta: 'Recebido!' });
      else if (e.estado === 'erro') await r.falar('Héstia', `#${e.pedido} parou: dá para retomar`, 'alerta', 1500);
      else if (e.estado === 'feito') await r.falar('Héstia', `#${e.pedido} ${e.story} feito ✓`, 'ok', 1100);
      break;
    }
    case 'escritorio':
      if (tem('Héstia')) await r.falar('Héstia', e.estado === 'aberto' ? 'Escritório aberto!' : 'Fechando o escritório', 'ok', 1400);
      break;
    case 'trabalho_inicio': {
      // agente registrado (ADR 0025): o Jano chama, o Hermes leva a demanda de quem acabou de trabalhar
      if (!tem(e.para)) break;
      if (tem('Jano')) await r.falar('Jano', `${e.para}, sua vez: ${curto(e.papel || 'agente registrado', 26)}`, 'fala', 1500);
      await r.levar(tem(e.de) ? e.de : 'Zeus', e.para, 'bilhete', { fala: `Demanda da ${e.story || 'story'}`, resposta: 'Deixa comigo!' });
      break;
    }
    case 'trabalho': {
      if (!tem(e.agente)) break;
      await r.falar(e.agente, curto(e.resumo || e.status, 44), e.status === 'falha' ? 'erro' : e.status === 'alerta' ? 'alerta' : 'ok', 1800);
      await r.levar(e.agente, 'Zeus', 'relatorio', { fala: `Parecer do ${e.agente}`, tipo: e.status === 'falha' ? 'erro' : 'fala' });
      break;
    }
    case 'monitor_inicio':
      await r.falar('Argos', 'Conferindo pipelines…', 'fala', 900);
      break;
    case 'monitor': {
      const pipes = e.pipelines || [];
      const ruins = pipes.filter(p => /FAILURE|UNSTABLE|failure|timed_out/.test(p.resultado || '')).length;
      await r.falar('Argos', `${pipes.length - ruins}/${pipes.length} pipelines ok${(e.lentos || []).some(c => c.instavel) ? ' · cenário instável' : ''}`, ruins ? 'erro' : 'ok', 1400);
      break;
    }
    case 'alerta': {
      const tipoFala = e.nivel === 'erro' ? 'erro' : e.nivel === 'ok' ? 'ok' : e.nivel === 'info' ? 'fala' : 'alerta';
      if (e.nivel === 'ok' || e.nivel === 'info' || !tem('Argos')) { await r.falar('Argos', e.msg, tipoFala, 1500); break; }
      // quem precisa saber: build do Jenkins → Hefesto; cenário → Atena; GitHub e fontes → Zeus. O mensageiro leva o aviso.
      const para = /^Jenkins/.test(e.msg || '') && tem('Hefesto') ? 'Hefesto' : /^cenario/.test(e.categoria || '') && tem('Atena') ? 'Atena' : 'Zeus';
      const resposta = { Hefesto: 'Vou investigar o build', Atena: 'Vou revisar esse cenário', Zeus: 'Anotado, aviso o time' }[para];
      await r.falar('Argos', e.msg, tipoFala, 1500);
      const aviso = e.categoria === 'cenario_instavel' ? 'Aviso do Argos: cenário instável' : e.categoria?.endsWith('lenta') || e.categoria?.endsWith('lento') ? 'Aviso do Argos: ficou lento' : 'Aviso do Argos';
      await r.levar('Argos', para, 'bilhete', { fala: aviso, tipo: tipoFala, resposta });
      break;
    }
    case 'log': {
      const m = e.msg || '';
      if (!tem(e.agente)) break;
      if (quem === 'Zeus' && /^\d\/5 |^Pronto/.test(m)) break;           // a cena da etapa já mostra
      if (/^Critérios: |cenário\(s\) (por|do arquivo|escritos por)|^Story [A-Z]/.test(m)) break;
      const fala = e.subagente && SUB_MESAS[e.subagente] && SUBAGENTES[e.subagente].titular === e.agente ? e.subagente : quem; // quem fez a parte
      const caso = m.match(/^Caso (\S+) criado/);
      if (caso) {
        r.falar(fala, `${caso[1]} criado`, 'ok', 900);
        await r.lancarPara(fala, { x: 533, y: 64, piso: 0 }, 'cartao', 600);
        zephyrBrilho = performance.now() + 500;
        await r.esperar(250);
        break;
      }
      const resultado = m.match(/^(\S+) → (\w+)/);
      if (resultado) {
        await r.falar(fala, `${resultado[1]}: ${resultado[2]}`, /fail/i.test(resultado[2]) ? 'erro' : /pass/i.test(resultado[2]) ? 'ok' : 'fala', 900);
        break;
      }
      await r.falar(fala, m, /falh|erro|FAILURE/i.test(m) ? 'erro' : 'fala', 1100);
      break;
    }
  }
}

const fila = [];
let processando = false;
let ambienteAtivo = false;
let storyDaCena = null; // etiqueta do que o mensageiro leva quando há várias stories
// assunto da cena: vira o ícone do balão de fala (story, cenário, caso, build, bug…)
let assuntoDaCena = null;
const ASSUNTO = { story: 'story', avaliacao: 'story', cenarios: 'cenario', casos: 'caso', plano: 'caso', build: 'build', triagem: 'bug', bug: 'bug',
  erro: 'alerta', escalada: 'alerta', incidente_aberto: 'alerta', alerta: 'alerta', revisao: 'revisao', aguardando_aprovacao: 'revisao', aprovacao: 'revisao',
  fluxo_fim: 'fim', pedido: 'pedido', quadro: 'pedido', aviso: 'aviso', monitor: 'monitor', fluxo_inicio: 'story' };
function assuntoDe(e) {
  if (e.tipo === 'etapa') return ['story', 'cenario', 'caso', 'build', 'caso'][(e.etapa || 1) - 1];
  if (e.tipo === 'log' && /Caso .* criado|→ (Pass|Fail)/.test(e.msg || '')) return 'caso';
  return ASSUNTO[e.tipo] || null;
}
async function cenaResolvida(r, lista) {
  for (const i of lista.slice(0, 3)) await r.falar('Zeus', `Incidente ${i.story ? `da ${i.story} ` : ''}resolvido ✓`, 'ok', 1600);
  if (lista[0]) await r.falar('Têmis', curto(lista[0].via, 40), 'fala', 1300);
  if (incidentes.length) return; // ainda há incidente aberto: a sala continua em uso
  const na = ORDEM.filter(n => atores[n].local.startsWith('incidente'));
  r.comemorar(na, 1400);
  await r.esperar(900);
  await Promise.all(na.map(n => r.andar(n, `mesa:${n}`)));
}
async function rodarCena(e) {
  const r = roteiro();
  storyDaCena = e.story || null;
  assuntoDaCena = assuntoDe(e);
  if (e._resolveu?.length) await cenaResolvida(r, e._resolveu).catch(err => console.warn('resolvida', err));
  let timer;
  await Promise.race([
    cena(e, r).catch(err => console.warn('cena', err)),
    new Promise(res => { timer = setTimeout(() => { geracao++; casaTodos(); res(); }, 45000); }),
  ]);
  clearTimeout(timer);
}
async function processar() {
  if (processando) return;
  processando = true;
  while (fila.length) {
    const e = fila.shift();
    vel = Math.min(8, Math.min(4, 1 + fila.length * 0.4) * (replay?.vel || 1));
    aplicar(e, true);
    if (!pular) await rodarCena(e);
  }
  vel = 1;
  processando = false;
  setTimeout(voltaDoMensageiro, 2500);
}
// sem nada para entregar, o Hermes volta para a mesa dele (de onde estiver, sem teletransporte)
function voltaDoMensageiro() {
  const m = MENSAGEIRO();
  if (!m || processando || fila.length || ambienteAtivo || pular) return;
  const a = atores[m];
  if ((a.local !== `mesa:${m}` && !a.caminho.length) || (a.caminho.length && a.destino !== `mesa:${m}`)) andar(m, `mesa:${m}`);
}
function receber(e) {
  // evento novo interrompe o passeio do mensageiro: ele segue de onde está para a próxima entrega
  if (ambienteAtivo) { geracao++; ambienteAtivo = false; voltarParaMesa(vidaAtores.filter(n => n !== MENSAGEIRO())); vidaAtores = []; }
  fila.push(e);
  if (fila.length > 120) for (const velho of fila.splice(0, fila.length - 30)) aplicar(velho, true);
  processar();
}
document.addEventListener('visibilitychange', () => { pular = document.hidden; if (pular) finalizarMovimentos(); });

// vida no escritório (ADR 0023): no trabalho, todos ficam nas mesas e só o Hermes leva as demandas.
// Saídas da mesa: a pausa do café (sem fluxo rodando) e a sala de incidente quando a etapa falha.
// Sem fluxo, o Hermes também passa no bebedouro, no quadro ou na mesa de um colega.
const CONVERSAS = [
  ['Critério bem escrito é outra vida', 'Nem me fale'],
  ['Viu o build de hoje?', 'Verdinho!'],
  ['Bora revisar a .feature depois?', 'Bora!'],
  ['Dia tranquilo no Jira', 'Por enquanto…'],
  ['Pausa rápida e volto', 'Traz um pra mim'],
  ['Aquele teste instável voltou?', 'Tô de olho'],
  ['Quem quebrou o ambiente?', 'Não fui eu!'],
  ['Cobertura da web subiu', 'Boa!'],
];
let vidaAtores = [];
let proximaVida = agora() + 6000;
const sorteio = lista => lista[Math.floor(Math.random() * lista.length)];
// colegas livres para o café: na mesa, parados, sem trabalho e sem falar
function livres(piso) {
  const t = performance.now();
  return ORDEM.filter(n => n !== MENSAGEIRO() && MESAS[n].piso === piso && atores[n].local === `mesa:${n}` && !atores[n].caminho.length
    && estado[n].situacao !== 'trabalhando' && !(atores[n].bolha && t < atores[n].bolha.ate)).sort(() => Math.random() - 0.5);
}
function voltarParaMesa(nomes) { for (const n of nomes) if (atores[n] && atores[n].local !== `mesa:${n}`) andar(n, `mesa:${n}`); }
setInterval(() => {
  if (pular || processando || fila.length || ambienteAtivo || replay) return;
  if (algumaRodando()) return;
  if (incidente) return; // com incidente aberto, ninguém sai para o café
  if (agora() < proximaVida) return;
  proximaVida = agora() + 8000 + Math.random() * 10000;
  vidaNoEscritorio(sorteio(['cafe', 'cafe', 'cafe', 'visita', 'agua', 'quadro']));
}, 1000);
async function vidaNoEscritorio(tipo) {
  const m = MENSAGEIRO();
  const piso = m ? atores[m].piso : 0;
  const r = roteiro();
  ambienteAtivo = true;
  if (tipo === 'cafe') {
    // um colega (às vezes dois, com conversa) sai para o café e volta para a mesa
    const [a, b] = livres(Math.floor(Math.random() * totalAndares()));
    if (!a) { ambienteAtivo = false; return; }
    const dupla = b && Math.random() < 0.5;
    const p = MESAS[a].piso;
    vidaAtores = dupla ? [a, b] : [a];
    const [fala, resposta] = sorteio(CONVERSAS);
    await Promise.all([r.andar(a, `pausa:${p}`), dupla ? r.andar(b, `pausa2:${p}`) : null]);
    await r.falar(a, dupla ? fala : 'Hora do café', 'fala', 1900);
    if (dupla) await r.falar(b, resposta, 'fala', 1500);
    await r.esperar(1200);
    await Promise.all(vidaAtores.map(n => r.andar(n, `mesa:${n}`)));
  } else if (m && !atores[m].caminho.length) {
    if (piso !== 0 && (tipo === 'agua' || tipo === 'quadro')) tipo = 'visita';
    vidaAtores = [m];
    if (tipo === 'visita') {
      const b = sorteio(ORDEM.filter(n => n !== m && MESAS[n].piso === piso && atores[n].local === `mesa:${n}`));
      if (b) {
        const [fala, resposta] = sorteio(CONVERSAS);
        await r.andar(m, `visita:${b}`);
        await r.falar(m, fala, 'fala', 1900);
        await r.falar(b, resposta, 'fala', 1500);
      }
    } else if (tipo === 'agua') {
      await r.andar(m, 'agua');
      await r.falar(m, 'Hidratado entrega melhor', 'fala', 1500);
    } else if (tipo === 'quadro') {
      await r.andar(m, 'quadro');
      const f = fluxo;
      await r.falar(m, f?.story ? `Última: ${f.story}${f.totais ? ` · ${f.totais.pass} ok` : ''}` : 'Quadro limpo, bora testar', 'fala', 1900);
    }
    await r.andar(m, `mesa:${m}`);
  }
  if (r.vivo()) { ambienteAtivo = false; vidaAtores = []; }
}
