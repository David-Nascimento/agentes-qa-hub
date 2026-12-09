// Erro resumido por etapa (funções puras).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ErroEtapa, orientar, resumirErro } from '../../src/core/erros.js';

const http = (status, msg) => Object.assign(new Error(msg), { status });

test('resumirErro: HTTP vira dica curta com o detalhe do servidor, sem o caminho', () => {
  const r = resumirErro(http(404, 'Jira: HTTP 404 em GET /rest/api/2/issue/PROJ-999?fields=summary {"errorMessages":["Issue PROJ-999 não existe"]}'));
  assert.equal(r, 'Jira: não encontrado (HTTP 404) · Issue PROJ-999 não existe');
  assert.match(resumirErro(http(401, 'Jenkins: HTTP 401 em POST /job/x/build')), /^Jenkins: login recusado \(HTTP 401\)$/);
  assert.match(resumirErro(http(503, 'Jira: HTTP 503 em GET /x')), /servidor respondeu com erro \(HTTP 503\)/);
});

test('resumirErro: mensagem sem HTTP fica como está, numa linha só e curta', () => {
  assert.equal(resumirErro(new Error('Jira: sem conexão com http://localhost:8089 (ECONNREFUSED).\nstack...')), 'Jira: sem conexão com http://localhost:8089 (ECONNREFUSED).');
  assert.ok(resumirErro(new Error('x'.repeat(500))).length <= 240);
});

test('ErroEtapa: diz a etapa, o agente e a ação em duas linhas', () => {
  const e = new ErroEtapa({ n: 4, agente: 'Hefesto', acao: 'executar o job karate-api-tests no Jenkins' }, http(404, 'Jenkins: HTTP 404 em POST /job/karate/build'));
  assert.equal(e.texto.split('\n')[0], '✗ Etapa 4/5 · Hefesto · executar o job karate-api-tests no Jenkins');
  assert.match(e.texto.split('\n')[1], /^ {2}Jenkins: não encontrado/);
  const sem = new ErroEtapa({ n: 0, agente: 'Atena', acao: 'avaliar os critérios da PROJ-103' }, new Error('falhou'));
  assert.equal(sem.texto, '✗ Atena · avaliar os critérios da PROJ-103\n  falhou');
});

test('orientar: linha 3 diz o que fazer, pela etapa, pelo sistema e pela configuração', () => {
  const cfg = { jenkins: { job: 'karate-api-tests' }, zephyr: { cycle: 'C9' } };
  assert.match(orientar(http(401, 'Jenkins: HTTP 401 em POST /job/x/build')).acao, /Renove o JENKINS_USER e o JENKINS_TOKEN/);
  assert.match(orientar(http(404, 'Jenkins: HTTP 404 em POST /job/x/build'), { etapa: 4, cfg }).acao, /job "karate-api-tests" não existe: rode npm run hefesto -- jobs/);
  assert.match(orientar(http(404, 'Jira: HTTP 404 em POST /x'), { etapa: 5, cfg }).acao, /ciclo "C9" não existe/);
  assert.match(orientar(http(403, 'GitHub: HTTP 403 em GET /x {"message":"API rate limit exceeded"}')).acao, /GITHUB_TOKEN/);
  const escrita = orientar(http(503, 'Jira: HTTP 503 em POST /rest/atm/1.0/testcase'));
  assert.equal(escrita.categoria, 'instabilidade');
  assert.match(escrita.acao, /não foi repetida para não duplicar/);
  assert.match(orientar(Object.assign(http(503, 'Jira: HTTP 503 em GET /x'), { tentativas: 3 })).acao, /tentei 3 vezes/);
  assert.match(orientar(new Error('Jenkins: sem conexão com https://ci.empresa.com (ETIMEDOUT)')).acao, /JENKINS_URL no \.env, a VPN e o proxy/);
  // ErroEtapa: lê o erro original
  const e = new ErroEtapa({ n: 3, agente: 'Hermes', acao: 'criar os casos' }, http(503, 'Jira: HTTP 503 em POST /rest/atm/1.0/testcase'));
  assert.match(orientar(e, { etapa: 3 }).acao, /não foi repetida/);
  e.orientacao = 'faça X';
  assert.equal(e.texto.split('\n')[2], '  → faça X');
});
