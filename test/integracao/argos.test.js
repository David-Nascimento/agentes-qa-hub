// Argos contra o mock: lê Jenkins, GitHub Actions e Zephyr, avisa só do que mudou e nunca escreve.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { carregarConfig } from '../../src/core/config.js';
import { criarMock } from '../../mock/servidor.js';
import { estadoVazio, rodada, vigiar } from '../../src/agentes/argos.js';

let mock, base, pasta;
before(async () => {
  mock = criarMock({ historico: true });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'argos-'));
});
after(async () => {
  mock.servidor.close();
  await rm(pasta, { recursive: true, force: true });
});

const config = (extra = {}) =>
  carregarConfig({
    JIRA_URL: base, JIRA_TOKEN: 'tok-jira-123', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 'tok-jenkins-456',
    GITHUB_API: base, GITHUB_TOKEN: 'tok-github-789', ARGOS_JENKINS_JOBS: 'karate-api-tests', ARGOS_GITHUB_REPOS: 'org/app',
    ARGOS_CICLOS: 'PROJ-C1', ARGOS_PASTA: pasta, ...extra,
  });
const silencio = { log: () => {} };

test('rodada: pipelines do Jenkins e do GitHub, cenários com tempo e nenhuma escrita', async () => {
  const escritas = mock.estado().escritas;
  const { estado, alertas } = await rodada(config(), estadoVazio(), silencio);
  assert.equal(mock.estado().escritas, escritas, 'o Argos não pode escrever em nada');
  assert.deepEqual(Object.keys(estado.pipelines).sort(), ['github:org/app:CI', 'github:org/app:Gitleaks', 'jenkins:karate-api-tests']);
  const jenkins = estado.pipelines['jenkins:karate-api-tests'];
  assert.equal(jenkins.numero, 6);
  assert.equal(jenkins.resultado, 'FAILURE');
  // primeira rodada: avisa o que está quebrado agora, sem despejar o histórico dos cenários
  assert.deepEqual(alertas.map(a => a.tipo), ['pipeline_falhou']);
  assert.ok(Object.keys(estado.cenarios).some(k => k.startsWith('jenkins:karate-api-tests:PROJ-T903')));
  assert.equal(estado.cenarios['zephyr:PROJ-C1:PROJ-T903'].instavel, true);
  assert.equal(estado.cenarios['zephyr:PROJ-C1:PROJ-T904'].historico.length, 5);

  // segunda rodada sem novidade: nenhum alerta repetido
  const r2 = await rodada(config(), estado, silencio);
  assert.equal(r2.alertas.length, 0);
});

test('rodada: falha explicada, PR de fora, builds entre rodadas e log quando não há relatório', async () => {
  mock.reset();
  const r1 = await rodada(config(), estadoVazio(), silencio);
  // a falha do Jenkins já vem com o cenário e o motivo
  assert.match(r1.alertas[0].msg, /#6 terminou FAILURE · 1 cenário\(s\) falharam \(1 nova\): "PROJ-T902 Senha inválida" \(status code was: 500/);
  // o PR com falha na branch de feature não entra; a pipeline acompanhada é a branch padrão
  assert.equal(r1.estado.pipelines['github:org/app:CI'].numero, 47);
  assert.match(r1.estado.pipelines['github:org/app:CI'].nome, /\(main\)/);

  // dois builds entre as rodadas: #7 falha sem relatório JUnit (só o log explica), #8 passa
  const e = mock.estado();
  const agora = Date.now();
  e.builds.push(
    { job: 'karate-api-tests', numero: 7, casos: [], resultado: 'FAILURE', semRelatorio: true, log: ['ERROR: Could not resolve host: github.com'], leituras: 9, duracao: 20000, timestamp: agora - 120000 },
    { job: 'karate-api-tests', numero: 8, casos: [], resultado: 'SUCCESS', leituras: 9, duracao: 190000, timestamp: agora - 60000 },
  );
  // e uma execução nova com falha no GitHub (main)
  e.github.unshift({ id: 99999, name: 'CI', run_number: 49, head_branch: 'main', event: 'push', status: 'completed', conclusion: 'failure', run_started_at: new Date(agora - 200000).toISOString(), created_at: new Date(agora - 200000).toISOString(), updated_at: new Date(agora - 100000).toISOString() });
  const escritas = e.escritas;
  const r2 = await rodada(config(), r1.estado, silencio);
  const msgs = r2.alertas.map(a => a.msg);
  assert.ok(msgs.some(m => /Jenkins karate-api-tests #7 terminou FAILURE · log: ERROR: Could not resolve host: github\.com/.test(m)), msgs.join('\n'));
  assert.ok(msgs.some(m => /#8 voltou a passar/.test(m)));
  assert.ok(msgs.some(m => /CI \(main\) #49 terminou failure · job "test" falhou no passo "npm test"/.test(m)), msgs.join('\n'));
  assert.equal(mock.estado().escritas, escritas, 'continua só leitura');
});

test('fonte fora do ar: avisa uma vez, as outras fontes seguem', async () => {
  const cfg = config({ GITHUB_API: 'http://127.0.0.1:9' });
  const r1 = await rodada(cfg, estadoVazio(), silencio);
  const fora = r1.alertas.find(a => a.tipo === 'fonte_erro' && a.chave === 'github:org/app');
  assert.ok(fora);
  assert.match(fora.acao, /mock/); // o que fazer, uma vez só no resumo
  assert.ok(r1.estado.pipelines['jenkins:karate-api-tests']);
  const r2 = await rodada(cfg, r1.estado, silencio);
  assert.ok(!r2.alertas.some(a => a.tipo === 'fonte_erro'));
});

test('vigiar (uma rodada): grava estado, resumo e eventos para o painel, sem tokens', async () => {
  mock.reset();
  const eventos = join(pasta, 'eventos.jsonl');
  await vigiar(config({ EVENTOS_ARQUIVO: eventos }), { uma: true, clientes: silencio });
  const resumo = await readFile(join(pasta, 'resumo.md'), 'utf8');
  assert.match(resumo, /\| Jenkins karate-api-tests \| #6 \| FAILURE \|/);
  assert.match(resumo, /PROJ-T903/);
  const linhas = (await readFile(eventos, 'utf8')).trim().split('\n').map(l => JSON.parse(l));
  assert.deepEqual([...new Set(linhas.map(e => e.tipo))], ['monitor_inicio', 'alerta', 'monitor']);
  const monitor = linhas.find(e => e.tipo === 'monitor');
  assert.equal(monitor.agente, 'Argos');
  assert.equal(monitor.pipelines.length, 3);
  const texto = JSON.stringify(linhas) + resumo;
  for (const t of ['tok-jira-123', 'tok-jenkins-456', 'tok-github-789']) assert.ok(!texto.includes(t));
});

test('vigiar sem nada configurado explica o que falta', async () => {
  await assert.rejects(
    vigiar(carregarConfig({ ARGOS_PASTA: pasta }), { uma: true, clientes: silencio }),
    e => /nada para vigiar/.test(e.message) && /ARGOS_JENKINS_JOBS.*ARGOS_GITHUB_REPOS.*ARGOS_CICLOS/.test(e.acao)
  );
});

test('sem ARGOS_JENKINS_JOBS, o Argos vigia todos os jobs do Jenkins (pastas inclusive) e avisa job novo', async () => {
  const cfg = carregarConfig({ JIRA_URL: base, JIRA_TOKEN: 'tok-jira-123', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 'tok-jenkins-456', JENKINS_JOB: 'karate-api-tests', ARGOS_PASTA: pasta });
  assert.deepEqual(cfg.argos.jobs, ['*']);
  const escritas = mock.estado().escritas;
  const r1 = await rodada(cfg, estadoVazio(), silencio);
  assert.equal(mock.estado().escritas, escritas);
  assert.deepEqual(r1.estado.jobs.slice(0, 3), ['karate-api-framework', 'karate-api-tests', 'qa/ruby-e2e']);
  assert.ok(r1.estado.jobs.includes('Projetos/portal/web/e2e/main')); // pasta funda: 5 níveis
  assert.ok(r1.estado.pipelines['jenkins:qa/ruby-e2e']);
  assert.ok(!r1.alertas.some(a => a.tipo === 'job_novo')); // a primeira rodada só conhece os jobs
  // na rodada seguinte, um job criado depois aparece sozinho
  r1.estado.jobs = r1.estado.jobs.filter(j => j !== 'qa/ruby-e2e');
  const r2 = await rodada(cfg, r1.estado, silencio);
  assert.deepEqual(r2.alertas.filter(a => a.tipo === 'job_novo').map(a => a.msg), ['Jenkins qa/ruby-e2e: job novo, passo a vigiar']);
});
