// Camadas: a mesma story em API (Jenkins), web (GitHub Actions) e app (JUnit do Appium), juntas.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { conferirConfiguracao } from '../../src/agentes/temis.js';

let mock;
let base;
let pasta;
let appXml;
before(async () => {
  mock = criarMock({ falhar: 'bloque' });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-camadas-'));
  // o "app": JUnit no formato do WebdriverIO + Appium, com 2 dos 4 cenários (pelo nome)
  appXml = join(pasta, 'app.xml');
  await writeFile(appXml, `<testsuites><testsuite name="Login no app">
<testcase classname="Android.13.emulator-5554.Login" name="App Deve acessar a página inicial" time="14.8"/>
<testcase classname="Android.13.emulator-5554.Login" name="App A conta deve ficar bloqueada por 15 minutos" time="21.3"><failure message="Error: Expected element &lt;~tela-bloqueio&gt; to be displayed"/></testcase>
<testcase classname="Android.13.emulator-5554.Login" name="App Tela de boas-vindas aparece" time="3.1"/>
</testsuite></testsuites>`);
});
after(async () => {
  mock.servidor.close();
  await rm(pasta, { recursive: true, force: true });
});

const env = extra => ({
  JIRA_URL: base, JIRA_TOKEN: 't-123456', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't-654321',
  GITHUB_API: base, GITHUB_TOKEN: 'gh-teste-123', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ARGOS_PASTA: join(pasta, 'argos'),
  CAMADAS: 'api,web,app',
  EXECUTOR_API: 'jenkins', EXECUTOR_API_JENKINS_JOB: 'karate-api-tests',
  EXECUTOR_WEB: 'github', EXECUTOR_WEB_GITHUB_REPO: 'org/web-e2e', EXECUTOR_WEB_GITHUB_WORKFLOW: 'e2e.yml',
  EXECUTOR_APP: 'junit', EXECUTOR_APP_JUNIT: appXml,
  ...extra,
});

test('API + web + app: resultado combinado, cobertura por camada e triagem dizendo a camada', async () => {
  mock.reset();
  const r = await executarFluxo(carregarConfig(env()), 'PROJ-101', { saida: pasta });
  assert.deepEqual(r.execucoes.map(x => [x.camada, x.resultado]), [['api', 'UNSTABLE'], ['web', 'UNSTABLE'], ['app', 'UNSTABLE']]);
  const bloq = r.resultados.find(x => /bloqueada/.test(x.nome));
  assert.equal(bloq.status, 'fail');
  assert.deepEqual(Object.keys(bloq.camadas), ['api', 'web', 'app']);
  assert.match(bloq.erro, /^\[api\] Esperava a conta bloqueada.* · \[web\] expect\(received\).* · \[app\] Error: Expected element <~tela-bloqueio>/);
  assert.equal(bloq.triagem.tipo, 'nova');
  const inicial = r.resultados.find(x => /página inicial/.test(x.nome));
  assert.deepEqual(Object.keys(inicial.camadas), ['api', 'web', 'app']);
  // o app cobre 2 dos 4 cenários e tem 1 teste que não é de nenhum cenário
  const app = r.cobertura.camadas.find(c => c.nome === 'app');
  assert.deepEqual([app.pass, app.fail, app.semCenario], [1, 1, 1]);
  assert.equal(r.cobertura.cobertos, 4);
  const resumo = await readFile(join(pasta, 'PROJ-101', 'resumo.md'), 'utf8');
  assert.match(resumo, /## Cobertura por camada[\s\S]*\| app \| JUnit · app\.xml \(UNSTABLE\) \| 1 \| 1 \| 1 \(App Tela de boas-vindas aparece\) \|/);
  assert.match(resumo, /\| Caso \| Cenário \| api \| web \| app \|/);
  // o Zephyr recebe um resultado por caso, com o que cada camada disse
  const gravado = mock.estado().resultados.find(x => x.testCaseKey === bloq.chave);
  assert.equal(gravado.status, 'Fail');
  assert.match(gravado.comment, /^api: karate-api-tests #\d+ · web: org\/web-e2e · e2e\.yml #1 · app: JUnit · app\.xml — \[falha nova\] \[api\]/);
});

test('uma camada fora não derruba as outras: o relatório diz que ela não rodou e o que fazer', async () => {
  mock.reset();
  const r = await executarFluxo(carregarConfig(env({ EXECUTOR_WEB_GITHUB_WORKFLOW: 'nao-existe.yml' })), 'PROJ-101', { saida: pasta });
  const web = r.cobertura.camadas.find(c => c.nome === 'web');
  assert.match(web.erro, /GitHub: não encontrado \(HTTP 404\).* → O workflow "nao-existe\.yml" não existe em org\/web-e2e .*confira EXECUTOR_WEB_GITHUB_REPO e EXECUTOR_WEB_GITHUB_WORKFLOW/);
  assert.deepEqual(r.execucoes.map(x => x.camada), ['api', 'web', 'app']);
  assert.equal(r.totais.pass + r.totais.fail, 4);
});

test('Têmis confere o .env de cada camada antes de começar', () => {
  const faltas = conferirConfiguracao(carregarConfig(env({ EXECUTOR_WEB_GITHUB_REPO: '', EXECUTOR_APP: 'local', EXECUTOR_APP_JUNIT: '', EXECUTOR_API_JENKINS_JOB: '' })));
  assert.deepEqual(faltas.map(f => f.split(' (')[0]), [
    '[api] EXECUTOR_API_JENKINS_JOB',
    '[web] EXECUTOR_WEB_GITHUB_REPO vazio ou inválido',
    '[app] EXECUTOR_APP_LOCAL_COMANDO vazio',
    '[app] EXECUTOR_APP_JUNIT vazio',
  ]);
});

// ---------------------------------------------------------------- a Íris escolhe as camadas (ADR 0018)
test('a story diz onde roda: componente "Portal Web" e label "api" rodam web e api; o app fica fora', async () => {
  mock.reset();
  const eventos = join(pasta, 'plano.jsonl');
  const r = await executarFluxo(carregarConfig(env({ EVENTOS_ARQUIVO: eventos })), 'PROJ-102', { saida: pasta });
  assert.deepEqual(r.execucoes.map(x => x.camada), ['api', 'web']);
  assert.equal(r.plano.origem, 'sinais');
  assert.deepEqual(r.plano.escolhidas.map(c => [c.nome, c.motivos]), [['api', ['label api']], ['web', ['componente Portal Web']]]);
  assert.deepEqual(r.plano.puladas.map(c => c.nome), ['app']);
  const resumo = await readFile(join(pasta, 'PROJ-102', 'resumo.md'), 'utf8');
  assert.match(resumo, /## Plano das camadas \(Íris\)[\s\S]*\| web \| sim \| componente Portal Web \|[\s\S]*\| app \| não \| nenhum sinal da story/);
  const plano = (await readFile(eventos, 'utf8')).split('\n').filter(Boolean).map(l => JSON.parse(l)).find(e => e.tipo === 'plano');
  assert.deepEqual([plano.agente, plano.escolhidas.map(c => c.nome), plano.puladas], ['Íris', ['api', 'web'], ['app']]);
});

test('--camadas manda sobre os sinais; nome que não existe para antes de executar', async () => {
  mock.reset();
  const r = await executarFluxo(carregarConfig(env()), 'PROJ-102', { saida: pasta, camadas: ['app'] });
  assert.deepEqual([r.plano.origem, r.execucoes.map(x => x.camada)], ['pedido', ['app']]);
  mock.reset();
  await assert.rejects(executarFluxo(carregarConfig(env()), 'PROJ-102', { saida: pasta, camadas: ['desktop'] }),
    e => e.etapa === 3 || /desktop/.test(e.message));
  assert.equal(mock.estado().builds?.length || 0, 0);
});

test('sem CAMADAS: EXECUTOR_API/WEB/APP já declaram as camadas; IRIS_PARALELO roda juntas na mesma ordem', async () => {
  mock.reset();
  const r = await executarFluxo(carregarConfig(env({ CAMADAS: '', IRIS_PARALELO: 'true' })), 'PROJ-101', { saida: pasta });
  assert.deepEqual(r.execucoes.map(x => x.camada), ['api', 'web', 'app']);
  assert.equal(r.plano.origem, 'todas'); // PROJ-101 só tem a label "login": nenhum sinal de camada
  assert.equal(r.cobertura.cobertos, 4);
});

test('IRIS_SEM_SINAL=nenhuma: story sem sinal para com o que fazer, sem disparar nada', async () => {
  mock.reset();
  await assert.rejects(executarFluxo(carregarConfig(env({ IRIS_SEM_SINAL: 'nenhuma' })), 'PROJ-101', { saida: pasta }),
    e => /não diz em qual camada roda/.test(e.message) && /componente ou label/.test(e.orientacao || e.cause?.acao || ''));
});

test('a Têmis só barra a camada que a story vai usar: app sem config não impede a PROJ-102 (api e web)', async () => {
  mock.reset();
  const cfg = carregarConfig(env({ EXECUTOR_APP: 'local', EXECUTOR_APP_JUNIT: '' }));
  const r = await executarFluxo(cfg, 'PROJ-102', { saida: pasta });
  assert.deepEqual(r.execucoes.map(x => [x.camada, !!x.erro]), [['api', false], ['web', false]]);
  // se a story pede o app, a camada aparece como "não rodou" com o que falta, e as outras seguem
  mock.reset();
  const r2 = await executarFluxo(cfg, 'PROJ-102', { saida: pasta, camadas: 'todas' });
  assert.match(r2.execucoes.find(x => x.camada === 'app').erro, /^falta configurar EXECUTOR_APP_LOCAL_COMANDO vazio.*EXECUTOR_APP_JUNIT vazio/);
  assert.equal(r2.execucoes.filter(x => !x.erro).length, 2);
  // pedido explícito de uma camada sem config: a Têmis barra antes de começar
  mock.reset();
  await assert.rejects(executarFluxo(cfg, 'PROJ-102', { saida: pasta, camadas: ['app'] }), e => /\[app\] EXECUTOR_APP_JUNIT/.test(e.message));
});
