// ADR 0024: várias stories ao mesmo tempo e incidente aberto até a resolução.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Script, createContext } from 'node:vm';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarVarias, resumoVarias } from '../../src/agentes/zeus.js';
import { criarVigiaDeIncidentes, decidirIncidentes, incidentesEmMemoria, outrasNoJob, relatorioDoDia, resolverIncidente } from '../../src/agentes/temis.js';
import { adicionarDestino, comStory, emitir } from '../../src/core/eventos.js';
import { lerPainel } from '../apoio/painel.js';

let mock, base, pasta;
before(async () => {
  mock = criarMock({});
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-varias-'));
});
after(async () => {
  mock.servidor.close();
  await rm(pasta, { recursive: true, force: true });
});
const env = extra => ({
  JIRA_URL: base, JIRA_TOKEN: 't-123456', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't-654321',
  JENKINS_JOB: 'karate', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ...extra,
});
const lerEventos = async arq => (await readFile(arq, 'utf8')).trim().split('\n').map(l => JSON.parse(l));

test('ZEUS_PARALELO: padrão 1, limite 8', () => {
  assert.equal(carregarConfig(env()).zeus.paralelo, 1);
  assert.equal(carregarConfig(env({ ZEUS_PARALELO: '3' })).zeus.paralelo, 3);
  assert.equal(carregarConfig(env({ ZEUS_PARALELO: '50' })).zeus.paralelo, 8);
});

test('várias stories em paralelo: cada evento e cada log saem com a story certa; uma que falha não para a outra', async () => {
  mock.reset();
  const cfg = carregarConfig(env({ ZEUS_PARALELO: '2' }));
  cfg.eventos.arquivo = join(pasta, 'eventos.jsonl');
  const itens = await executarVarias(cfg, ['PROJ-101', 'PROJ-102', 'PROJ-999'], { saida: pasta });
  assert.deepEqual(itens.map(i => i.story), ['PROJ-101', 'PROJ-102', 'PROJ-999']);
  assert.ok(itens[0].r && itens[1].r, 'as duas existentes rodaram');
  assert.ok(itens[2].erro, 'a que não existe deu erro sem parar as outras');
  const ev = await lerEventos(cfg.eventos.arquivo);
  // as duas primeiras rodaram ao mesmo tempo: os eventos se intercalam
  const ordem = ev.filter(e => e.tipo === 'etapa').map(e => e.story);
  assert.ok(ordem.indexOf('PROJ-102') < ordem.lastIndexOf('PROJ-101'), 'intercaladas');
  // todo evento do fluxo e todo log tem story
  for (const e of ev) assert.ok(e.story, `${e.tipo} sem story: ${e.msg || ''}`);
  const logs101 = ev.filter(e => e.tipo === 'log' && e.story === 'PROJ-101');
  assert.ok(logs101.length > 3);
  assert.ok(logs101.every(e => !/PROJ-102/.test(e.msg)), 'log de uma story não leva a outra');
  // erro traz categoria e etapa: o painel usa para saber quando o incidente foi resolvido
  const erro = ev.find(e => e.tipo === 'erro' && e.story === 'PROJ-999');
  assert.equal(erro.etapa, 1);
  assert.ok(erro.categoria);
  const r = resumoVarias(itens);
  assert.match(r, /Zeus · 3 stories/);
  assert.match(r, /✗ PROJ-999: erro na etapa 1\/5/);
  // no mock as duas stories rodam no mesmo job: o build da PROJ-102 também traz o teste reprovado da PROJ-101
  // e termina UNSTABLE. Build que não termina SUCCESS não é aprovado (execucaoComFalha): as três pedem atenção.
  assert.match(r, /✗ PROJ-102: 2 ok · 0 falha · build UNSTABLE/);
  assert.match(r, /3 de 3 precisam de atenção/);
});

test('Têmis: espera pelo mesmo job de outra story não é atraso', () => {
  const mapa = new Map([['karate', new Set(['PROJ-101', 'PROJ-102'])], ['web', new Set(['PROJ-102'])]]);
  assert.deepEqual(outrasNoJob(mapa, ['karate'], 'PROJ-101'), ['PROJ-102']);
  assert.deepEqual(outrasNoJob(mapa, ['karate', 'web'], 'PROJ-102'), ['PROJ-101']);
  assert.deepEqual(outrasNoJob(mapa, ['outro'], 'PROJ-101'), []);
});

test('relatório do dia com stories intercaladas: cada uma com o seu tempo e a sua situação', () => {
  const ev = (s, tipo, story, extra = {}) => ({ ts: `2026-12-11T10:00:${String(s).padStart(2, '0')}Z`, tipo, story, ...extra });
  const r = relatorioDoDia([
    ev(0, 'fluxo_inicio', 'A'), ev(1, 'fluxo_inicio', 'B'), ev(2, 'etapa', 'A', { etapa: 4 }), ev(3, 'etapa', 'B', { etapa: 4 }),
    ev(5, 'erro', 'B', { etapa: 4 }), ev(12, 'fluxo_fim', 'A', { totais: { pass: 2, fail: 0 } }),
    ev(20, 'incidente_resolvido', 'B', { por: 'david' }),
  ], '2026-12-11', { offsetMin: 0 });
  assert.deepEqual(r.stories.map(s => `${s.story}:${s.status}`), ['A:2 ok', 'B:erro na etapa 4']);
  assert.match(r.texto, /Incidentes resolvidos à mão: B por david/);
});

test('temis resolver: registra quem encerrou o incidente, sem falar com Jira nem Jenkins', async () => {
  const r = await resolverIncidente('PROJ-105', { saida: pasta, por: 'david', nota: 'token renovado', agora: () => Date.parse('2026-12-11T12:00:00Z') });
  assert.deepEqual(r, { story: 'PROJ-105', por: 'david', nota: 'token renovado', em: '2026-12-11T12:00:00.000Z' });
  const linhas = (await readFile(join(pasta, 'temis', 'resolvidos.jsonl'), 'utf8')).trim().split('\n');
  assert.equal(JSON.parse(linhas.at(-1)).por, 'david');
});

test('comStory: evento sem story ganha a do contexto; com story explícita, vale a explícita', async () => {
  const cfg = carregarConfig(env());
  cfg.eventos.arquivo = join(pasta, 'ctx.jsonl');
  await comStory('PROJ-7', async () => { emitir(cfg, { tipo: 'log', msg: 'a' }); emitir(cfg, { tipo: 'log', story: 'PROJ-8', msg: 'b' }); });
  emitir(cfg, { tipo: 'log', msg: 'c' });
  assert.deepEqual((await lerEventos(cfg.eventos.arquivo)).map(e => e.story ?? null), ['PROJ-7', 'PROJ-8', null]);
});

// ---------------- incidentes: a regra mora na Têmis (ADR 0028); o painel só mostra
const ev = (tipo, extra = {}) => ({ tipo, ts: new Date().toISOString(), ...extra });
function vigiar() {
  const loja = incidentesEmMemoria();
  const saidas = [];
  const remover = adicionarDestino(e => saidas.push(e));
  const vigia = criarVigiaDeIncidentes({ eventos: {} }, loja);
  const passar = e => vigia(e);
  return { loja, saidas, passar, abertos: () => loja.abertos().map(i => `${i.story}@${i.etapa}`), fim: remover };
}

test('Têmis: incidente de ambiente fecha quando qualquer story passa da etapa; o de dados, só quando a própria story passa', () => {
  const v = vigiar();
  try {
    v.passar(ev('erro', { story: 'PROJ-105', etapa: 4, agente: 'Hefesto', msg: 'Jenkins 401', categoria: 'acesso', job: 'karate' }));
    v.passar(ev('erro', { story: 'PROJ-107', etapa: 3, agente: 'Hermes', msg: 'Zephyr recusou', categoria: 'dados' }));
    assert.deepEqual(v.abertos(), ['PROJ-105@4', 'PROJ-107@3']);
    const aberto = v.saidas.find(e => e.tipo === 'incidente_aberto');
    assert.equal(aberto.ambiente, true);
    assert.equal(aberto.alvo, 'Hefesto');
    // outra story chegando na etapa 4 ainda não passou do Jenkins
    v.passar(ev('etapa', { story: 'PROJ-106', etapa: 4 }));
    assert.equal(v.loja.abertos().length, 2);
    // a PROJ-106 chegou na etapa 5: passou do Jenkins → o 401 (ambiente) fecha; o de dados da PROJ-107 não
    v.passar(ev('etapa', { story: 'PROJ-106', etapa: 5 }));
    const r = v.saidas.filter(e => e.tipo === 'incidente_resolvido');
    assert.deepEqual(r.map(e => e.story), ['PROJ-105']);
    assert.match(r[0].via, /PROJ-106 passou da etapa 4/);
    assert.deepEqual(v.abertos(), ['PROJ-107@3']);
    // terminar só os cenários não passa da etapa 3; terminar bem, sim
    v.passar(ev('fluxo_fim', { story: 'PROJ-107', parcial: 'cenarios' }));
    assert.deepEqual(v.abertos(), ['PROJ-107@3']);
    v.passar(ev('fluxo_fim', { story: 'PROJ-107' }));
    assert.deepEqual(v.abertos(), []);
  } finally { v.fim(); }
});

test('Têmis: o Argos ver o job voltar fecha o do Jenkins; temis resolver fecha à mão; escalada reclassifica; mesmo erro não duplica', () => {
  const v = vigiar();
  try {
    v.passar(ev('erro', { story: 'PROJ-105', etapa: 4, agente: 'Hefesto', msg: 'Jenkins 401', categoria: 'acesso', job: 'karate' }));
    v.passar(ev('alerta', { nivel: 'ok', categoria: 'pipeline_voltou', chave: 'jenkins:outro', msg: 'outro #3 voltou' }));
    assert.equal(v.loja.abertos().length, 1);
    v.passar(ev('alerta', { nivel: 'ok', categoria: 'pipeline_voltou', chave: 'jenkins:karate', msg: 'karate #13 voltou' }));
    assert.equal(v.loja.abertos().length, 0);
    // sem categoria no erro conta como ambiente; a escalada diz que é de dados: passa a ser só da story
    v.passar(ev('erro', { story: 'PROJ-200', etapa: 1, agente: 'Hermes', msg: 'story não existe' }));
    v.passar(ev('escalada', { story: 'PROJ-200', categoria: 'dados', acao: 'Confira a chave da story' }));
    assert.equal(v.loja.abertos()[0].ambiente, false);
    assert.ok(v.saidas.some(e => e.tipo === 'incidente_orientado' && e.acao === 'Confira a chave da story'));
    v.passar(ev('etapa', { story: 'PROJ-300', etapa: 3 }));
    assert.equal(v.loja.abertos().length, 1, 'outra story não fecha erro de dados');
    v.passar(ev('erro', { story: 'PROJ-201', etapa: 2, agente: 'Atena', msg: 'x', categoria: 'dados' }));
    v.passar(ev('incidente_resolvido', { story: 'PROJ-200', por: 'david', via: 'manual' }));
    assert.deepEqual(v.abertos(), ['PROJ-201@2']);
    assert.equal(v.saidas.filter(e => e.tipo === 'incidente_resolvido').at(-1).via, 'resolvido por david');
    v.passar(ev('incidente_resolvido', { por: 'david' }));
    assert.deepEqual(v.abertos(), [], 'sem story: fecha todos');
    v.passar(ev('erro', { story: 'PROJ-9', etapa: 4, categoria: 'acesso' }));
    v.passar(ev('erro', { story: 'PROJ-9', etapa: 4, categoria: 'acesso' }));
    assert.deepEqual(v.abertos(), ['PROJ-9@4']);
    // a decisão da própria Têmis (com `incidente`) não vira outra decisão
    assert.deepEqual(decidirIncidentes(v.loja.abertos(), { tipo: 'incidente_resolvido', incidente: 99 }), {});
  } finally { v.fim(); }
});

test('painel: não decide incidente (ADR 0028): abre e fecha só pelos eventos da Têmis', async () => {
  const { script } = await lerPainel();
  for (const regra of ['passouDaEtapa', 'DE_AMBIENTE', 'pipeline_voltou']) assert.ok(!script.includes(regra), `regra no front: ${regra}`);
  assert.match(script, /case 'incidente_aberto':/);
  assert.match(script, /addEventListener\('incidentes'/);
  const ini = script.indexOf('function abrirIncidente(');
  const fim = script.indexOf('\n}\n', script.indexOf('function resolverIncidentes(')) + 3;
  const ctx = createContext({ historico: [{ story: 'PROJ-105', erro: true }], estado: { Hefesto: {} }, agora: () => 1 });
  new Script(`let incidente = null; const incidentes = [];\n${script.slice(ini, fim)}\nthis.abrir = abrirIncidente; this.resolver = resolverIncidentes; this.retrato = incidentesAbertos; this.lista = () => incidentes;`).runInContext(ctx);
  ctx.abrir({ incidente: 7, story: 'PROJ-105', etapa: 4, alvo: 'Hefesto', erro: '401', ambiente: true }, 10);
  ctx.lista()[0].oculto = true; // "Fechar" só esconde
  ctx.retrato([{ incidente: 7, story: 'PROJ-105', etapa: 4, alvo: 'Hefesto', erro: '401', ambiente: true }]);
  assert.equal(ctx.lista().length, 1);
  assert.equal(ctx.lista()[0].oculto, true, 'o retrato do servidor mantém o que a pessoa escondeu');
  assert.equal(ctx.resolver({ tipo: 'incidente_resolvido', incidente: 8 }).length, 0);
  const r = ctx.resolver({ tipo: 'incidente_resolvido', incidente: 7, via: 'PROJ-106 passou da etapa 4' });
  assert.equal(r[0].via, 'PROJ-106 passou da etapa 4');
  assert.equal(ctx.historico[0].resolvido, 'PROJ-106 passou da etapa 4');
});
