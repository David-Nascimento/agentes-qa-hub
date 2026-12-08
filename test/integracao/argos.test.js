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

test('fonte fora do ar: avisa uma vez, as outras fontes seguem', async () => {
  const cfg = config({ GITHUB_API: 'http://127.0.0.1:9' });
  const r1 = await rodada(cfg, estadoVazio(), silencio);
  assert.ok(r1.alertas.some(a => a.tipo === 'fonte_erro' && a.chave === 'github:org/app'));
  assert.ok(r1.estado.pipelines['jenkins:karate-api-tests']);
  const r2 = await rodada(cfg, r1.estado, silencio);
  assert.ok(!r2.alertas.some(a => a.tipo === 'fonte_erro'));
});

test('vigiar (uma rodada): grava estado, resumo e eventos para o painel, sem tokens', async () => {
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
    /ARGOS_JENKINS_JOBS.*ARGOS_GITHUB_REPOS.*ARGOS_CICLOS/
  );
});
