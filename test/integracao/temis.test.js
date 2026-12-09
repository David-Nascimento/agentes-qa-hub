// Têmis contra o mock: aprovação humana antes de gravar, nova tentativa segura e escalada do erro.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { aprovar } from '../../src/agentes/temis.js';

let pasta;
before(async () => { pasta = await mkdtemp(join(tmpdir(), 'agentes-temis-')); });
after(async () => { await rm(pasta, { recursive: true, force: true }); });

async function comMock(opcoes, fn) {
  const mock = criarMock({ falhar: '', ...opcoes });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${mock.servidor.address().port}`;
  const cfg = extra => carregarConfig({
    JIRA_URL: base, JIRA_TOKEN: 't-123456', ZEPHYR_CYCLE: 'C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't-654321',
    JENKINS_JOB: 'k', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ...extra,
  });
  try { return await fn({ mock, cfg }); } finally { mock.servidor.close(); }
}

test('aprovação humana: nada é gravado até a pessoa aprovar; cenário mudou, aprova de novo', () =>
  comMock({}, async ({ mock, cfg }) => {
    const c = cfg({ TEMIS_APROVACAO: 'humana' });
    const r1 = await executarFluxo(c, 'PROJ-101', { saida: pasta });
    assert.equal(r1.aguardandoAprovacao, true);
    assert.equal(mock.estado().casos.length + mock.estado().builds.length, 0);
    assert.match(await readFile(join(pasta, 'PROJ-101', 'revisao-temis.md'), 'utf8'), /npm run temis -- aprovar PROJ-101/);

    const registro = await aprovar('PROJ-101', { saida: pasta, por: 'david' });
    assert.equal(registro.por, 'david');
    const r2 = await executarFluxo(c, 'PROJ-101', { saida: pasta });
    assert.equal(r2.bloqueado, undefined);
    assert.equal(mock.estado().casos.length, 4);

    // DRY_RUN não precisa de aprovação: não grava nada de verdade
    const r3 = await executarFluxo(cfg({ TEMIS_APROVACAO: 'humana', DRY_RUN: 'true' }), 'PROJ-103', { saida: pasta });
    assert.equal(r3.aguardandoAprovacao, undefined);
  }));

test('aprovar recusa story com bloqueios', () =>
  comMock({}, async ({ cfg }) => {
    await executarFluxo(cfg({ TEMIS_RIGOR: 'bloquear' }), 'PROJ-104', { saida: pasta });
    await assert.rejects(aprovar('PROJ-104', { saida: pasta }), /tem bloqueios/);
  }));

test('leitura instável: a Têmis tenta de novo e o fluxo segue', () =>
  comMock({ instavel: { 'GET /rest/api/2/issue': 2 } }, async ({ mock, cfg }) => {
    const r = await executarFluxo(cfg(), 'PROJ-103', { saida: pasta });
    assert.equal(r.totais.pass, 4);
    assert.equal(mock.estado()['instavel:GET /rest/api/2/issue'], 2);
  }));

test('escrita instável: não repete (evita caso duplicado), escala e registra o incidente', () =>
  comMock({ instavel: { 'POST /rest/atm/1.0/testcase': 1 } }, async ({ mock, cfg }) => {
    await assert.rejects(executarFluxo(cfg(), 'PROJ-103', { saida: pasta }), e => {
      assert.equal(e.etapa, 3);
      assert.equal(e.escalada.categoria, 'instabilidade');
      return true;
    });
    assert.equal(mock.estado().casos.length, 0);
    assert.equal(mock.estado()['instavel:POST /rest/atm/1.0/testcase'], 1);
    assert.match(await readFile(join(pasta, 'temis', 'incidentes.md'), 'utf8'), /PROJ-103 · Etapa 3\/5 · Hermes · \*\*instabilidade\*\*/);
  }));
