// ADR 0019: cada story roda o job do seu componente (JENKINS_JOB=auto ou Projetos/{componente}/main),
// com pastas do Jenkins em qualquer profundidade (como na empresa: Projetos/auten/main, Projetos/gacc-gcli/main).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { criarClienteJenkins } from '../../src/integracoes/jenkins.js';
import { criarCliente } from '../../src/core/http.js';

let mock;
let base;
let pasta;
before(async () => {
  mock = criarMock({});
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-componentes-'));
});
after(async () => {
  mock.servidor.close();
  await rm(pasta, { recursive: true, force: true });
});
const env = extra => ({
  JIRA_URL: base, JIRA_TOKEN: 't-123456', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't-654321',
  POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ...extra,
});

test('Jenkins: lista jobs em pastas de qualquer profundidade (pasta → componente → branch)', async () => {
  const jobs = (await criarClienteJenkins(carregarConfig(env())).listarJobs()).map(j => j.job);
  for (const j of ['Projetos/auten/main', 'Projetos/auten/develop', 'Projetos/gacc-gcli/main', 'Projetos/portal/web/e2e/release-1.2']) assert.ok(jobs.includes(j), j);
  assert.ok(!jobs.includes('Projetos/auten'), 'pasta multibranch não é job');
});

test('JENKINS_JOB=auto: a story com Auten e GACC GCLI roda os dois jobs e junta o resultado', async () => {
  mock.reset();
  const r = await executarFluxo(carregarConfig(env({ JENKINS_JOB: 'auto' })), 'PROJ-106', { saida: pasta });
  assert.deepEqual(r.execucoes.map(x => x.camada), ['auten', 'gacc-gcli']);
  assert.deepEqual(mock.estado().builds.map(b => b.job), ['Projetos/auten/main', 'Projetos/gacc-gcli/main']);
  assert.equal(r.plano.origem, 'componentes');
  assert.match(r.plano.escolhidas[0].motivos[0], /componente Auten → Projetos\/auten\/main \(pasta auten, branch main\)/);
  assert.equal(r.totais.pass + r.totais.fail, r.resultados.length); // todos casaram (o mock reprova o da conta bloqueada)
  const resumo = await readFile(join(pasta, 'PROJ-106', 'resumo.md'), 'utf8');
  assert.match(resumo, /\| auten \| sim \| componente Auten/);
});

test('auto com JENKINS_BRANCH=develop e exceção em JENKINS_JOBS_COMPONENTES', async () => {
  mock.reset();
  const r = await executarFluxo(carregarConfig(env({ JENKINS_JOB: 'auto', JENKINS_BRANCH: 'develop', JENKINS_JOBS_COMPONENTES: 'gacc-gcli=Projetos/gacc-gcli/main' })), 'PROJ-106', { saida: pasta });
  assert.deepEqual(mock.estado().builds.map(b => b.job), ['Projetos/auten/develop', 'Projetos/gacc-gcli/main']);
  assert.ok(r.execucoes);
});

test('story sem componente com JENKINS_JOB=auto: para antes de disparar e diz o que fazer', async () => {
  mock.reset();
  await assert.rejects(executarFluxo(carregarConfig(env({ JENKINS_JOB: 'auto' })), 'PROJ-103', { saida: pasta }),
    e => /PROJ-103 não tem componente/.test(e.message) && e.etapa?.n === 4 || /não tem componente/.test(String(e.cause?.message || e.message)));
  assert.equal(mock.estado().builds.length, 0);
});

test('HTML no lugar de JSON (login do SSO): erro de acesso com o que conferir', async () => {
  const sso = createServer((req, res) => { res.writeHead(200, { 'Content-Type': 'text/html' }); res.end('<html><body>Login</body></html>'); });
  await new Promise(ok => sso.listen(0, '127.0.0.1', ok));
  const req = criarCliente('Jira', `http://127.0.0.1:${sso.address().port}`, {}, carregarConfig({}), { tentativas: 1 });
  await assert.rejects(req('/rest/api/2/myself'), e => /respondeu uma página HTML em GET \(HTTP 200\)/.test(e.message) && e.categoria === 'acesso' && /SSO/.test(e.acao));
  sso.close();
});

test('modelo Projetos/{componente}/main: confere no Jenkins e roda o job de cada componente', async () => {
  mock.reset();
  await executarFluxo(carregarConfig(env({ JENKINS_JOB: 'Projetos/{componente}/main' })), 'PROJ-106', { saida: pasta });
  assert.deepEqual(mock.estado().builds.map(b => b.job), ['Projetos/auten/main', 'Projetos/gacc-gcli/main']);
});
