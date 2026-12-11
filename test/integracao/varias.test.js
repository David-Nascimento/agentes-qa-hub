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
import { outrasNoJob, relatorioDoDia, resolverIncidente } from '../../src/agentes/temis.js';
import { comStory, emitir } from '../../src/core/eventos.js';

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
  assert.match(r, /1 de 3 precisam de atenção|2 de 3 precisam de atenção/);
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

// ---------------- painel: regras do incidente (funções do index.html, rodadas fora do navegador)
async function regrasDoPainel() {
  const html = await readFile(new URL('../../src/painel/index.html', import.meta.url), 'utf8');
  const script = html.split('<script>')[1].split('</script>')[0];
  const ini = script.indexOf('let incidente = null;');
  const fim = script.indexOf('\n}\n', script.indexOf('function resolverIncidentes(')) + 3;
  const ctx = createContext({ historico: [] });
  new Script(`const hash = s => { let h = 7; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; };
${script.slice(ini, fim)}
this.abrir = abrirIncidente; this.resolver = resolverIncidentes; this.abertos = () => incidentes.map(i => i.story + '@' + i.etapa); this.atual = () => incidente;`).runInContext(ctx);
  return ctx;
}

test('painel: incidente de ambiente fecha quando qualquer story passa da etapa; o de dados, só quando a própria story passa', async () => {
  const p = await regrasDoPainel();
  p.abrir({ story: 'PROJ-105', etapa: 4, agente: 'Hefesto', msg: 'Jenkins 401', ts: 10, categoria: 'acesso', job: 'karate' });
  p.abrir({ story: 'PROJ-107', etapa: 3, agente: 'Hermes', msg: 'Zephyr recusou', ts: 11, categoria: 'dados' });
  p.historico.push({ story: 'PROJ-105', erro: true });
  assert.deepEqual([...p.abertos()], ['PROJ-105@4', 'PROJ-107@3']);
  // outra story chegando na etapa 4 ainda não passou do Jenkins
  assert.equal(p.resolver({ tipo: 'etapa', story: 'PROJ-106', etapa: 4 }, null, 20).length, 0);
  // a PROJ-106 chegou na etapa 5: passou do Jenkins → o 401 (ambiente) fecha; o erro de dados da PROJ-107 não
  const r = p.resolver({ tipo: 'etapa', story: 'PROJ-106', etapa: 5 }, null, 30);
  assert.deepEqual(Array.from(r, i => i.story), ['PROJ-105']);
  assert.match(r[0].via, /PROJ-106 passou da etapa 4/);
  assert.equal(p.historico[0].resolvido, r[0].via);
  assert.deepEqual([...p.abertos()], ['PROJ-107@3']);
  // a PROJ-107 terminando bem fecha o dela
  assert.equal(p.resolver({ tipo: 'fluxo_fim', story: 'PROJ-107', bloqueado: false }, null, 40).length, 1);
  assert.equal(p.atual(), null);
});

test('painel: o Argos ver o job voltar fecha o incidente do Jenkins; temis resolver fecha à mão; "Fechar" só esconde', async () => {
  const p = await regrasDoPainel();
  p.abrir({ story: 'PROJ-105', etapa: 4, agente: 'Hefesto', msg: 'Jenkins 401', ts: 10, categoria: 'acesso', job: 'karate' });
  p.atual().oculto = true; // o botão Fechar do cartão
  assert.deepEqual([...p.abertos()], ['PROJ-105@4'], 'continua aberto');
  assert.equal(p.resolver({ tipo: 'alerta', nivel: 'ok', categoria: 'pipeline_voltou', chave: 'jenkins:outro', msg: 'outro #3 voltou' }, null, 20).length, 0);
  assert.equal(p.resolver({ tipo: 'alerta', nivel: 'ok', categoria: 'pipeline_voltou', chave: 'jenkins:karate', msg: 'karate #13 voltou' }, null, 21).length, 1);
  p.abrir({ story: 'PROJ-200', etapa: 1, agente: 'Hermes', msg: 'story não existe', ts: 30, categoria: 'dados' });
  p.abrir({ story: 'PROJ-201', etapa: 2, agente: 'Atena', msg: 'x', ts: 31, categoria: 'dados' });
  assert.equal(p.resolver({ tipo: 'incidente_resolvido', story: 'PROJ-200', por: 'david' }, null, 40)[0].via, 'resolvido por david');
  assert.deepEqual([...p.abertos()], ['PROJ-201@2']);
  assert.equal(p.resolver({ tipo: 'incidente_resolvido', por: 'david' }, null, 41).length, 1, 'sem story: fecha todos');
  // o mesmo erro de novo na mesma story e etapa não duplica
  p.abrir({ story: 'PROJ-9', etapa: 4, ts: 50, categoria: 'acesso' });
  p.abrir({ story: 'PROJ-9', etapa: 4, ts: 60, categoria: 'acesso' });
  assert.deepEqual([...p.abertos()], ['PROJ-9@4']);
});
