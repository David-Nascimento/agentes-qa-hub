// Héstia, a guardiã do escritório (ADR 0026): mantém o fogo aceso.
// Com o escritório de pé (npm run escritorio), ela pega os pedidos da fila (npm run pedir), entrega cada um
// ao Zeus com o ponto de controle do pedido e anota como terminou. Se o escritório cair, os pedidos que
// estavam rodando voltam para a fila e o Zeus retoma de onde parou (sem duplicar nada no Zephyr).
// Regras puras: lerTarefas, linhaDoPedido. O resto só coordena (banco, Zeus e eventos).
import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { executarFluxo, linhaDoResultado, TAREFAS } from './zeus.js';
import { emitir } from '../core/eventos.js';
import { erroCom, resumirErro } from '../core/erros.js';
import { logger } from '../core/log.js';

// "--tarefas cenarios,Ares" → até onde o fluxo vai e quais agentes do registro entram.
// Cada tarefa inclui as anteriores; sem tarefa do núcleo, vai até o fim (gravar).
export function lerTarefas(texto, registro = { agentes: [] }) {
  const lista = String(texto || 'tudo').split(/[\s,]+/).map(t => t.trim()).filter(Boolean);
  const nucleo = [], agentes = [], desconhecidas = [];
  for (const t of lista) {
    const n = t.toLowerCase();
    if (n === 'tudo' || TAREFAS.includes(n)) nucleo.push(n === 'tudo' ? 'gravar' : n);
    else if (registro.agentes.some(a => a.nome.toLowerCase() === n)) agentes.push(n);
    else desconhecidas.push(t);
  }
  if (desconhecidas.length) {
    const nomes = registro.agentes.map(a => a.nome);
    throw erroCom(`Tarefa desconhecida: ${desconhecidas.join(', ')}`, 'configuracao', `Use ${TAREFAS.join(', ')} ou tudo${nomes.length ? `, ou o nome de um agente do registro (${nomes.join(', ')})` : ''}.`);
  }
  const ate = nucleo.length ? TAREFAS[Math.max(...nucleo.map(t => TAREFAS.indexOf(t)))] : 'gravar';
  return { ate, agentes: agentes.length ? agentes : null, tarefas: [ate, ...agentes] };
}

const ICONE = { aguardando: '⏳', rodando: '▶', feito: '✓', erro: '✗', cancelado: '⊘' };
export function linhaDoPedido(p) {
  const quando = p.terminado_em || p.iniciado_em || p.criado_em;
  return `${ICONE[p.estado] || '·'} #${p.id} ${p.story} · ${p.tarefas.join(',')} · ${p.estado}${p.tentativas > 1 ? ` (tentativa ${p.tentativas})` : ''}${p.resumo ? ` · ${p.resumo}` : ''}${p.erro ? ` · ${p.erro}` : ''} · ${String(quando).slice(11, 19)}`;
}

export function criarHestia(cfg, { banco, paralelo = cfg.zeus?.paralelo || 1, intervaloMs = 1000, executar = executarFluxo, dono = `${hostname()}:${process.pid}` } = {}) {
  const log = logger('Héstia', cfg);
  // o que já vira evento "pedido"/"escritorio" (e aparece no painel) sai só no terminal, sem repetir no feed
  const dizer = msg => console.log('[Héstia]', msg);
  const ativos = new Map(); // id → promessa
  let relogio = null, parando = false;

  const avisar = (p, estado, extra = {}) => emitir(cfg, { agente: 'Héstia', tipo: 'pedido', story: p.story, pedido: p.id, estado, tarefas: p.tarefas, ...extra });

  async function rodarPedido(p) {
    const opcoes = p.opcoes || {};
    dizer(`pedido #${p.id}: ${p.story} (${p.tarefas.map(x => (x === 'gravar' ? 'tudo' : x)).join(', ')})${p.tentativas > 1 ? ` · retomando, tentativa ${p.tentativas}` : ''}`);
    avisar(p, 'rodando', { tentativa: p.tentativas });
    try {
      const r = await executar(cfg, p.story, {
        ...opcoes,
        ate: opcoes.ate || 'gravar',
        agentes: opcoes.agentes || null,
        retomada: banco.pontos.doPedido(p.id),
        retomando: p.tentativas > 1, // caiu antes: o Hermes confere no Zephyr o que já existe
        varias: paralelo > 1,
      });
      const linha = linhaDoResultado(p.story, r);
      banco.fila.concluir(p.id, linha.replace(/^\S+\s\S+:\s/, ''));
      dizer(linha);
      avisar(p, 'feito', { resumo: linha });
    } catch (e) {
      const motivo = resumirErro(e);
      banco.fila.falhar(p.id, motivo);
      dizer(`✗ pedido #${p.id} ${p.story}: ${motivo} (retome com: npm run pedir -- retomar ${p.id})`);
      avisar(p, 'erro', { msg: motivo });
    }
  }

  // uma volta: renova o sinal de vida e pega pedidos até encher as vagas.
  // Um erro do banco (arquivo ocupado, disco cheio) não derruba o escritório: avisa e tenta na próxima volta.
  let falhasSeguidas = 0, ultimaLimpeza = Date.now();
  function rodada() {
    try {
      if (!banco.trava.pegar(dono)) { log('outro escritório assumiu este banco: parando'); parar(); return; }
      while (!parando && ativos.size < paralelo) {
        const p = banco.fila.pegar(dono);
        if (!p) break;
        const promessa = rodarPedido(p).finally(() => ativos.delete(p.id));
        ativos.set(p.id, promessa);
      }
      // escritório de pé por semanas: os eventos antigos saem do banco uma vez por dia, não só ao abrir
      if (Date.now() - ultimaLimpeza > 86400000) { ultimaLimpeza = Date.now(); banco.eventos.limparAntigos(cfg.escritorio?.diasEventos || 30); }
      if (falhasSeguidas) log(`banco voltou a responder depois de ${falhasSeguidas} tentativa(s)`);
      falhasSeguidas = 0;
    } catch (e) {
      falhasSeguidas++;
      if (falhasSeguidas === 1 || falhasSeguidas % 60 === 0) log(`não consegui falar com o banco (${e.message}); tento de novo a cada ${Math.round(intervaloMs / 1000)} s`);
    }
  }
  // a trava ficou com um escritório desta máquina que caiu (o processo não existe mais): assume na hora,
  // sem esperar os 30 s do sinal de vida
  function donoMorto(s) {
    const [host, pid] = String(s.dono || '').split(':');
    if (host !== hostname() || !/^\d+$/.test(pid || '') || +pid === process.pid) return false;
    try { process.kill(+pid, 0); } catch (e) { return e.code === 'ESRCH'; }
    // Linux: processo morto que o sistema ainda não recolheu (zumbi) conta como morto
    try { return /^\d+ \(.*\) Z/.test(readFileSync(`/proc/${pid}/stat`, 'utf8')); } catch { return false; }
  }

  function iniciar() {
    if (!banco.trava.pegar(dono)) {
      const s = banco.trava.situacao();
      if (donoMorto(s) && banco.trava.assumir(dono, s.dono)) {
        dizer(`o escritório anterior desta máquina (${s.dono}) caiu sem fechar: assumo o banco`);
      } else {
        throw erroCom(`Já há um escritório aberto neste banco (${s.dono}, último sinal ${s.ultimoSinal})`, 'configuracao', 'Use o escritório que já está de pé (npm run pedir -- <STORY>) ou feche o outro com Ctrl+C. Se ele caiu em outra máquina, espere 30 s e abra de novo.');
      }
    }
    // pedidos que ficaram "rodando" quando o escritório caiu voltam para a fila e retomam do ponto de controle;
    // um que já derrubou o escritório 3 vezes vira erro, para não entrar num laço de quedas
    const { orfaos, desistidos } = banco.fila.recuperarOrfaos();
    for (const o of desistidos) {
      dizer(`✗ pedido #${o.id} (${o.story}) parou no meio ${o.tentativas} vezes: não retomo sozinho (npm run pedir -- retomar ${o.id})`);
      emitir(cfg, { agente: 'Héstia', tipo: 'pedido', story: o.story, pedido: o.id, estado: 'erro', msg: `parou no meio ${o.tentativas} vezes` });
    }
    for (const o of orfaos) {
      dizer(`pedido #${o.id} (${o.story}) estava rodando quando o escritório parou: volta para a fila e retoma do último ponto`);
      emitir(cfg, { agente: 'Héstia', tipo: 'pedido', story: o.story, pedido: o.id, estado: 'aguardando', retomado: true });
    }
    const apagados = banco.eventos.limparAntigos(cfg.escritorio?.diasEventos || 30);
    if (apagados) log(`${apagados} evento(s) com mais de ${cfg.escritorio?.diasEventos || 30} dias apagados do banco`);
    emitir(cfg, { agente: 'Héstia', tipo: 'escritorio', estado: 'aberto', paralelo, msg: `Escritório aberto: até ${paralelo} story(s) ao mesmo tempo` });
    dizer(`escritório aberto · até ${paralelo} story(s) ao mesmo tempo · ${banco.arquivo}`);
    rodada();
    relogio = setInterval(rodada, intervaloMs);
  }

  // para de pegar pedidos; espera os que estão rodando (até `esperarMs`) e solta a trava
  async function parar({ esperarMs = 0 } = {}) {
    if (parando) return;
    parando = true;
    clearInterval(relogio);
    if (esperarMs && ativos.size) await Promise.race([Promise.allSettled([...ativos.values()]), new Promise(r => setTimeout(r, esperarMs))]);
    banco.trava.soltar(dono); // pedido que ficou rodando volta para a fila no próximo início e retoma do ponto de controle
    emitir(cfg, { agente: 'Héstia', tipo: 'escritorio', estado: 'fechado', msg: 'Escritório fechado' });
  }

  return { iniciar, parar, rodada, ativos: () => [...ativos.keys()], ocioso: () => !ativos.size };
}
