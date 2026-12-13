// Ambiente mínimo dos processos filhos (ADR 0036): o comando do Jano e o executor local do Hefesto
// recebem só o mínimo do sistema e o que foi declarado; as credenciais do projeto nunca passam.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ambienteDoFilho, CREDENCIAIS_DO_PROJETO, ehCredencialDoProjeto, lerNomesDeVariaveis } from '../../src/core/ambiente-filho.js';
import { carregarConfig, ehChaveDeStory, lerCamada } from '../../src/core/config.js';
import { ambienteDoAgente, validarDefinicao } from '../../src/agentes/jano.js';

// valores fictícios
const origem = {
  Path: 'C:\\Windows', SystemRoot: 'C:\\Windows', HOME: '/home/qa', TEMP: '/tmp', HTTPS_PROXY: 'http://proxy:3128',
  JIRA_TOKEN: 't-jira', JIRA_USER: 'qa', JENKINS_TOKEN: 't-jenkins', GITHUB_TOKEN: 't-gh', IA_API_KEY: 't-ia', SMTP_SENHA: 's',
  TEAMS_WEBHOOK_URL: 'https://x', AVISOS_WEBHOOK_URL: 'https://y', ZEPHYR_CYCLE: 'C1', BASE_URL: 'https://app', CYPRESS_USER: 'u', ARES_TOKEN: 't-ares',
};

test('sem extras: só o mínimo do sistema, comparando o nome sem diferenciar maiúsculas (Path do Windows)', () => {
  const env = ambienteDoFilho({ origem });
  assert.deepEqual(Object.keys(env).sort(), ['HOME', 'HTTPS_PROXY', 'Path', 'SystemRoot', 'TEMP']);
});

test('extras exatos e por prefixo passam; credenciais do projeto nunca, nem declaradas', () => {
  const env = ambienteDoFilho({ origem, extras: ['BASE_URL', 'CYPRESS_*', 'JIRA_TOKEN', 'JIRA_*', 'GITHUB_TOKEN'] });
  assert.equal(env.BASE_URL, 'https://app');
  assert.equal(env.CYPRESS_USER, 'u');
  for (const c of CREDENCIAIS_DO_PROJETO) assert.equal(env[c], undefined, c);
  assert.equal(ehCredencialDoProjeto('jira_token'), true);
});

test('lerNomesDeVariaveis: lista separada por vírgula ou espaço, prefixo com *, nome inválido à parte', () => {
  assert.deepEqual(lerNomesDeVariaveis('BASE_URL, CYPRESS_* ;TZ'), { nomes: ['BASE_URL', 'CYPRESS_*', 'TZ'], invalidos: [] });
  assert.deepEqual(lerNomesDeVariaveis('A-B *').invalidos, ['A-B', '*']);
  assert.deepEqual(lerNomesDeVariaveis('').nomes, []);
});

test('EXECUTOR_LOCAL_VARIAVEIS: vira lista; credencial do projeto ou nome inválido para na configuração', () => {
  assert.deepEqual(carregarConfig({ EXECUTOR_LOCAL_VARIAVEIS: 'BASE_URL,CYPRESS_*' }).executor.local.variaveis, ['BASE_URL', 'CYPRESS_*']);
  assert.deepEqual(carregarConfig({}).executor.local.variaveis, []);
  assert.throws(() => carregarConfig({ EXECUTOR_LOCAL_VARIAVEIS: 'BASE_URL,JIRA_TOKEN' }), e => /JIRA_TOKEN é credencial do projeto/.test(e.message) && e.categoria === 'configuracao');
  assert.throws(() => carregarConfig({ EXECUTOR_LOCAL_VARIAVEIS: 'a-b' }), /nome inválido: a-b/);
  // camada: a própria lista, ou a geral
  assert.deepEqual(lerCamada({ EXECUTOR_WEB: 'local', EXECUTOR_WEB_LOCAL_VARIAVEIS: 'CYPRESS_*' }, 'web').local.variaveis, ['CYPRESS_*']);
  assert.deepEqual(lerCamada({ EXECUTOR_WEB: 'local', EXECUTOR_LOCAL_VARIAVEIS: 'BASE_URL' }, 'web').local.variaveis, ['BASE_URL']);
});

test('Jano: o comando recebe o tokenEnv dele; tokenEnv com credencial do projeto é recusado', () => {
  const { def } = validarDefinicao({ nome: 'Ares', ponto: 'fim', comando: 'x', tokenEnv: 'ARES_TOKEN' });
  const env = ambienteDoAgente(def, origem);
  assert.equal(env.ARES_TOKEN, 't-ares');
  assert.equal(env.JIRA_TOKEN, undefined);
  assert.equal(ambienteDoAgente({ tokenEnv: null }, origem).ARES_TOKEN, undefined);
  const r = validarDefinicao({ nome: 'Ares', ponto: 'fim', url: 'https://a', tokenEnv: 'JIRA_TOKEN' });
  assert.match(r.erros[0], /não pode ser JIRA_TOKEN.*ARES_TOKEN/);
});

test('chave de story: só o formato do Jira (vira pasta em saida/)', () => {
  for (const k of ['PROJ-101', 'A1_B-2']) assert.equal(ehChaveDeStory(k), true, k);
  for (const k of ['../PROJ-1', 'PROJ-1/../x', 'proj-1', 'PROJ-', 'PROJ-1 ', '', null, 'C:\\x-1']) assert.equal(ehChaveDeStory(k), false, String(k));
});

test('ZEPHYR_URL: sem ele, o Zephyr usa o endereço e as credenciais do Jira; com ele, as próprias', () => {
  const junto = carregarConfig({ JIRA_URL: 'https://jira.exemplo.com', JIRA_AUTH: 'basic', JIRA_USER: 'qa', JIRA_TOKEN: 'fict-jira' }).zephyr;
  assert.deepEqual([junto.separado, junto.url, junto.auth, junto.user, junto.token], [false, 'https://jira.exemplo.com', 'basic', 'qa', 'fict-jira']);
  const cfg = carregarConfig({ JIRA_URL: 'https://exemplo.atlassian.net', JIRA_AUTH: 'basic', JIRA_USER: 'qa@x.com', JIRA_TOKEN: 'fict-jira', ZEPHYR_URL: 'http://localhost:8089/', ZEPHYR_TOKEN: 'fict-zephyr' });
  assert.deepEqual([cfg.zephyr.separado, cfg.zephyr.url, cfg.zephyr.auth, cfg.zephyr.user, cfg.zephyr.token], [true, 'http://localhost:8089', 'bearer', '', 'fict-zephyr']);
  assert.throws(() => carregarConfig({ ZEPHYR_URL: 'http://zephyr.exemplo.com', ZEPHYR_TOKEN: 'x' }), /ZEPHYR_URL precisa ser https/);
  assert.equal(ehCredencialDoProjeto('ZEPHYR_TOKEN'), true);
});
