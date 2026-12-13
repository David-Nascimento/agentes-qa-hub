// Cairós: o momento certo (ADR 0032). Vigia o quadro do Jira e, quando uma story cai numa coluna de
// teste, põe na fila do escritório com as tarefas daquela coluna:
//   "Pronto para teste" (Ready for Test, Ready for QA…) → por padrão, gerar os cenários para revisão;
//   "Em teste" / "Teste" (In Test, Testing, QA…)        → por padrão, o fluxo inteiro.
// Reconhece os nomes em português e em inglês, com ou sem acento, e aceita nomes próprios do time.
// Só lê o Jira; escreve apenas na fila local (o Zeus é quem fala com o Jira e o Zephyr, com DRY_RUN).
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { emitir } from '../core/eventos.js';
import { logger } from '../core/log.js';
import { erroCom } from '../core/erros.js';
import { normalizar } from '../core/config.js';
import { criarClienteJira } from '../integracoes/jira-zephyr.js';
import { lerTarefas } from './hestia.js';

export const COLUNAS = ['pronto', 'emTeste'];
// "gravar" é o fluxo inteiro: mostra como a pessoa escreve (tudo)
export const rotuloTarefas = t => t.tarefas.map(x => (x === 'gravar' ? 'tudo' : x)).join(', ');
export const NOME_COLUNA = { pronto: 'pronto para teste', emTeste: 'em teste' };
// nomes comuns, já sem acento e em minúsculas
export const SINONIMOS = {
  pronto: [
    'pronto para teste', 'pronto para testes', 'pronto p/ teste', 'pronto pra teste', 'pronta para teste', 'pronto para qa', 'pronto para homologacao',
    'aguardando teste', 'aguardando testes', 'aguardando qa', 'para testar', 'a testar',
    'ready for test', 'ready for tests', 'ready for testing', 'ready to test', 'ready for qa', 'ready for qa testing', 'to test', 'awaiting test', 'awaiting qa', 'waiting for qa', 'qa ready',
  ],
  emTeste: [
    'em teste', 'em testes', 'teste', 'testes', 'testando', 'em qa', 'qa', 'em homologacao', 'homologacao', 'em validacao',
    'in test', 'in testing', 'testing', 'test', 'tests', 'in qa', 'qa in progress', 'under test', 'under testing', 'in verification',
  ],
};
export const TIPOS_PADRAO = ['story', 'historia', 'estoria', 'user story', 'historia de usuario'];

// Puro: das colunas (status) que o projeto tem, quais são de teste. Nomes do time entram por cima.
export function reconhecerColunas(tiposDoProjeto, { extrasPronto = [], extrasEmTeste = [], tipos = [] } = {}) {
  const querTipos = new Set((tipos.length ? tipos : TIPOS_PADRAO).map(normalizar));
  const tiposAchados = tiposDoProjeto.filter(t => querTipos.has(normalizar(t.name)));
  const status = new Map();
  for (const t of tiposAchados) for (const s of t.statuses || []) status.set(normalizar(s.name), s.name);
  const pronto = new Set([...SINONIMOS.pronto, ...extrasPronto.map(normalizar)]);
  const emTeste = new Set([...SINONIMOS.emTeste, ...extrasEmTeste.map(normalizar)]);
  // nome do time vale mais que o sinônimo: "QA" pode ser "pronto" num time e "em teste" em outro
  for (const x of extrasPronto.map(normalizar)) emTeste.delete(x);
  for (const x of extrasEmTeste.map(normalizar)) pronto.delete(x);
  const r = { pronto: [], emTeste: [], tipos: tiposAchados.map(t => t.name), outras: [] };
  for (const [n, nome] of status) (pronto.has(n) ? r.pronto : emTeste.has(n) ? r.emTeste : r.outras).push(nome);
  return r;
}

export function colunaDoStatus(status, colunas) {
  const n = normalizar(status);
  if (colunas.pronto.some(s => normalizar(s) === n)) return 'pronto';
  if (colunas.emTeste.some(s => normalizar(s) === n)) return 'emTeste';
  return null;
}

const aspas = s => `"${String(s).replace(/(["\\])/g, '\\$1')}"`;
export function montarJql(projeto, colunas, { jql = '' } = {}) {
  const status = [...colunas.pronto, ...colunas.emTeste];
  return [`project = ${aspas(projeto)}`, `issuetype in (${colunas.tipos.map(aspas).join(', ')})`, `status in (${status.map(aspas).join(', ')})`, ...(jql ? [`(${jql})`] : [])].join(' AND ') + ' ORDER BY updated ASC';
}

// Puro: o que está no quadro agora × o que o Cairós viu antes. Entrou numa coluna de teste (ou mudou de
// uma para a outra) → vai para a fila. Na primeira rodada, por padrão só registra (não enfileira o que já estava lá).
export function decidir(atuais, memoria, { primeira = false, enfileirarNaPrimeira = false } = {}) {
  const enfileirar = [], registrar = [];
  const agora = new Set();
  for (const a of atuais) {
    agora.add(a.story);
    const antes = memoria.get(a.story);
    if (antes && antes.coluna === a.coluna) continue;
    registrar.push(a);
    if (!primeira || enfileirarNaPrimeira) enfileirar.push(a);
  }
  // saiu das colunas de teste: esquece, para entrar de novo quando voltar
  const sairam = [...memoria.keys()].filter(s => !agora.has(s));
  return { enfileirar, registrar, sairam };
}

export function criarCairos(cfg, { banco, jira = criarClienteJira(cfg), saida = 'saida', registro = { agentes: [] } } = {}) {
  const log = logger('Cairós', cfg);
  const q = cfg.quadro || {};
  if (!banco) throw erroCom('Cairós: sem banco', 'configuracao', 'O Cairós põe as stories na fila do escritório: não use BANCO=off.');
  let colunas = null;
  // as tarefas de cada coluna, validadas uma vez (nome errado para logo, com a lista do que vale)
  const tarefas = { pronto: lerTarefas(q.tarefasPronto || 'cenarios', registro), emTeste: lerTarefas(q.tarefasEmTeste || 'tudo', registro) };

  async function lerColunas(forcar = false) {
    if (colunas && !forcar) return colunas;
    if (!cfg.jira.project) throw erroCom('Cairós: sem projeto', 'configuracao', 'Defina JIRA_PROJECT no .env (a chave do projeto, ex.: PROJ).');
    const tipos = await jira.statusDoProjeto(cfg.jira.project);
    colunas = reconhecerColunas(Array.isArray(tipos) ? tipos : [], { extrasPronto: q.colunasPronto, extrasEmTeste: q.colunasEmTeste, tipos: q.tipos });
    if (!colunas.tipos.length) throw erroCom(`Cairós: nenhum tipo de story no projeto ${cfg.jira.project}`, 'configuracao', `Diga os tipos em QUADRO_TIPOS (os do projeto: ${(tipos || []).map(t => t.name).join(', ') || 'nenhum'}).`);
    if (!colunas.pronto.length && !colunas.emTeste.length) throw erroCom('Cairós: nenhuma coluna de teste reconhecida', 'configuracao', `Diga os nomes em QUADRO_COLUNAS_PRONTO e QUADRO_COLUNAS_EM_TESTE (colunas do projeto: ${colunas.outras.join(', ')}).`);
    return colunas;
  }

  async function rodada() {
    const c = await lerColunas();
    const jql = montarJql(cfg.jira.project, c, { jql: q.jql });
    const atuais = [];
    let pagina = null;
    for (let volta = 0; volta < 10; volta++) { // até 1.000 stories por rodada
      const d = await jira.buscarIssues(`${jql}`, ['summary', 'status', 'issuetype'], 100, pagina);
      for (const i of d.issues || []) {
        const status = i.fields?.status?.name || '';
        const coluna = colunaDoStatus(status, c);
        if (coluna) atuais.push({ story: i.key, status, coluna, titulo: i.fields?.summary || '' });
      }
      pagina = d.proxima ?? null;
      if (pagina == null) break;
    }
    const primeira = !banco.quadro.iniciado();
    const d = decidir(atuais, banco.quadro.memoria(), { primeira, enfileirarNaPrimeira: q.primeira === 'enfileirar' });
    const novos = [];
    for (const a of d.enfileirar) {
      const t = tarefas[a.coluna];
      // depois do "pronto para teste" o QA revisa o .feature: no "em teste" o Zeus usa o revisado
      const feature = join(saida, a.story, `${a.story}.feature`);
      const opcoes = { ate: t.ate, agentes: t.agentes, ...(a.coluna === 'emTeste' && existsSync(feature) ? { feature } : {}) };
      const { pedido, novo } = banco.fila.enfileirar({ story: a.story, tarefas: t.tarefas, opcoes, por: 'Cairós' });
      emitir(cfg, { agente: 'Cairós', tipo: 'quadro', story: a.story, coluna: a.coluna, status: a.status, pedido: pedido.id, novo, msg: `${a.story} caiu em "${a.status}" → ${novo ? `pedido #${pedido.id} (${rotuloTarefas(t)})` : `já estava na fila (#${pedido.id})`}` });
      if (novo) emitir(cfg, { agente: 'Héstia', tipo: 'pedido', story: a.story, pedido: pedido.id, estado: 'aguardando', tarefas: pedido.tarefas });
      log(`${a.story} caiu em "${a.status}": ${novo ? `pedido #${pedido.id} (${rotuloTarefas(t)}${opcoes.feature ? ', com o .feature revisado' : ''})` : `já estava na fila (#${pedido.id})`}`);
      novos.push({ ...a, pedido: pedido.id, novo });
    }
    for (const a of d.registrar) banco.quadro.gravar(a.story, a.coluna, a.status);
    for (const s of d.sairam) banco.quadro.tirar(s);
    if (primeira) {
      banco.quadro.marcarIniciado();
      if (d.registrar.length && q.primeira !== 'enfileirar') log(`Primeira olhada: ${d.registrar.length} story(ies) já estavam nas colunas de teste (${d.registrar.map(a => a.story).slice(0, 5).join(', ')}${d.registrar.length > 5 ? '…' : ''}); não enfileirei (QUADRO_PRIMEIRA=enfileirar para incluir)`);
    }
    emitir(cfg, { agente: 'Cairós', tipo: 'quadro_rodada', vistas: atuais.length, novas: novos.filter(n => n.novo).length, primeira });
    return { colunas: c, atuais, ...d, novos, primeira };
  }

  // laço: olha o quadro a cada QUADRO_INTERVALO_S; uma falha de rede não para o escritório
  // O Jira fora do ar na hora de abrir o escritório não para o Cairós: ele tenta de novo a cada volta.
  // As colunas são relidas a cada hora (o time pode criar ou renomear uma coluna sem reiniciar nada).
  async function vigiar({ parar = () => false, intervaloMs = (q.intervaloS || 60) * 1000, releituraMs = 3600000 } = {}) {
    let anunciado = false, lidasEm = 0, falhas = 0;
    while (!parar()) {
      try {
        if (Date.now() - lidasEm > releituraMs) { await lerColunas(true); lidasEm = Date.now(); }
        if (!anunciado) {
          log(`Vigiando o quadro do ${cfg.jira.project} a cada ${Math.round(intervaloMs / 1000)} s · pronto para teste: ${colunas.pronto.join(', ') || '—'} → ${rotuloTarefas(tarefas.pronto)} · em teste: ${colunas.emTeste.join(', ') || '—'} → ${rotuloTarefas(tarefas.emTeste)} (só leitura)`);
          anunciado = true;
        }
        await rodada();
        if (falhas) log(`o quadro voltou a responder depois de ${falhas} tentativa(s)`);
        falhas = 0;
      } catch (e) {
        falhas++;
        if (falhas === 1 || falhas % 30 === 0) log(`não consegui ler o quadro agora (${e.message}); tento de novo a cada ${Math.round(intervaloMs / 1000)} s`);
      }
      const fim = Date.now() + intervaloMs;
      while (Date.now() < fim && !parar()) await new Promise(r => setTimeout(r, Math.min(500, fim - Date.now())));
    }
  }

  return { lerColunas, rodada, vigiar, tarefas };
}
