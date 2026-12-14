// Talos (ADR 0037) contra o mock: compara builds do Jenkins (só leitura), dois JUnit e entra no fluxo do Zeus.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { criarTalos } from '../../src/agentes/talos.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { adicionarDestino } from '../../src/core/eventos.js';

let mock, base, pasta;
const env = extra => ({
  JIRA_URL: base, JIRA_TOKEN: 'fict-jira-123', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1',
  JENKINS_URL: base, JENKINS_USER: 'admin', JENKINS_TOKEN: 'fict-jenkins-456', JENKINS_JOB: 'karate-api-tests', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ...extra,
});
const cfg = extra => carregarConfig(env(extra));

before(async () => {
  mock = criarMock({ historico: true }); // 6 builds do karate-api-tests: o 6º com uma regressão
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-talos-'));
});
after(async () => {
  mock.servidor.close();
  await rm(pasta, { recursive: true, force: true });
});

test('builds: o último contra o anterior; regressão, corrigido e mais lento; relatório e evento', async () => {
  const eventos = [];
  const sair = adicionarDestino(e => eventos.push(e));
  try {
    const r = await criarTalos(cfg(), { saida: pasta }).compararBuilds('karate-api-tests');
    assert.deepEqual([r.de, r.para, r.motivo], ['#5', '#6', 'build anterior']);
    assert.deepEqual(r.regressoes.map(i => i.nome), ['PROJ-T902 Senha inválida']);
    assert.match(r.regressoes[0].erro, /status code was: 500/);
    assert.deepEqual(r.corrigidos.map(i => i.nome), ['PROJ-T903 Conta bloqueada']);
    assert.deepEqual(r.maisLentos.map(i => i.nome), ['PROJ-T904 Recuperar senha']);
    assert.equal(r.veredito, 'regressao');
    const md = await readFile(join(pasta, 'talos', 'karate-api-tests-5-6.md'), 'utf8');
    assert.match(md, /## Regressões \(1\)/);
    const ev = eventos.find(e => e.tipo === 'comparacao');
    assert.equal(ev.agente, 'Talos');
    assert.deepEqual(ev.regressoes, ['PROJ-T902 Senha inválida']);
    assert.ok(!JSON.stringify(eventos).includes('fict-jenkins-456'));
  } finally { sair(); }
});

test('linha de base: marcada, as comparações seguintes usam ela; build inexistente é recusado', async () => {
  const talos = criarTalos(cfg(), { saida: pasta });
  const b = await talos.marcarBase('karate-api-tests', 2);
  assert.equal(b.numero, 2);
  assert.equal((await talos.lerBases())['karate-api-tests'].numero, 2);
  const r = await talos.compararBuilds('karate-api-tests');
  assert.deepEqual([r.de, r.para, r.motivo], ['#2', '#6', 'linha de base']);
  await assert.rejects(talos.marcarBase('karate-api-tests', 99), /#99 não está/);
  const pedido = await talos.compararBuilds('karate-api-tests', { de: 3, para: 4 });
  assert.equal(pedido.motivo, 'pedido');
  assert.deepEqual(pedido.corrigidos.map(i => i.nome), ['PROJ-T903 Conta bloqueada']);
});

test('dois JUnit de qualquer executor', async () => {
  const a = join(pasta, 'base.xml'), b = join(pasta, 'atual.xml');
  await writeFile(a, '<testsuite name="web"><testcase name="login" time="1"/><testcase name="busca" time="1"/></testsuite>');
  await writeFile(b, '<testsuite name="web"><testcase name="login" time="1"><failure message="timeout"/></testcase><testcase name="novo"/></testsuite>');
  const r = await criarTalos(cfg(), { saida: pasta }).compararArquivos(a, b, { emitirEvento: false });
  assert.deepEqual([r.totais.regressoes, r.totais.sumiram, r.totais.novos], [1, 1, 1]);
  assert.match(await readFile(join(pasta, 'talos', 'junit-base-xml-atual-xml.md'), 'utf8'), /`busca` \(web\)/);
});

test('CLI: npm run talos -- comparar sai com 1 quando há regressão', async () => {
  // fora do hub e sem .env, o CLI usaria o infra/env/.env do hub (o da máquina): um .env vazio na pasta
  // isola o teste, e os eventos ficam desligados para não ir para a saida/ do hub
  await mkdir(join(pasta, 'infra', 'env'), { recursive: true });
  await writeFile(join(pasta, 'infra', 'env', '.env'), '');
  // spawn assíncrono: o mock roda neste mesmo processo e precisa do laço de eventos livre
  const filho = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', join(process.cwd(), 'src/cli/index.js'), 'talos', 'comparar', 'karate-api-tests', '5', '6'], {
    cwd: pasta, env: { PATH: process.env.PATH, ...env({ BANCO: 'off', EVENTOS: 'off' }) },
  });
  let stdout = '', stderr = '';
  filho.stdout.on('data', d => { stdout += d; });
  filho.stderr.on('data', d => { stderr += d; });
  const status = await new Promise(ok => filho.on('close', ok));
  assert.equal(status, 1, stderr);
  assert.match(stdout, /✗ #5 → #6: 1 regressão\(ões\)/);
  assert.match(stdout, /PROJ-T902 Senha inválida: status code was: 500/);
});

test('Zeus: o build da story é comparado com o anterior e o resumo ganha a seção do Talos', async () => {
  mock.reset();
  const saida = await mkdtemp(join(tmpdir(), 'agentes-talos-zeus-'));
  try {
    const r1 = await executarFluxo(cfg({ JENKINS_JOB: 'qa/karate-api-framework' }), 'PROJ-101', { saida });
    assert.equal(r1.talos, undefined, 'primeiro build: nada para comparar, o fluxo segue');
    const r2 = await executarFluxo(cfg({ JENKINS_JOB: 'qa/karate-api-framework' }), 'PROJ-101', { saida });
    assert.equal(r2.talos.length, 1);
    assert.equal(r2.talos[0].motivo, 'build anterior');
    assert.equal(r2.talos[0].veredito, 'ok');
    assert.match(await readFile(join(saida, 'PROJ-101', 'resumo.md'), 'utf8'), /## Regressões · Talos\n\n✓ #\d+ → #\d+: nada mudou/);
    const r3 = await executarFluxo(cfg({ JENKINS_JOB: 'qa/karate-api-framework', TALOS_NO_FLUXO: 'false' }), 'PROJ-101', { saida });
    assert.equal(r3.talos, undefined);
  } finally {
    await rm(saida, { recursive: true, force: true });
  }
});
