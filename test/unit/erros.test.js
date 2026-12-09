// Erro resumido por etapa (funções puras).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ErroEtapa, resumirErro } from '../../src/core/erros.js';

const http = (status, msg) => Object.assign(new Error(msg), { status });

test('resumirErro: HTTP vira dica curta com o detalhe do servidor, sem o caminho', () => {
  const r = resumirErro(http(404, 'Jira: HTTP 404 em GET /rest/api/2/issue/PROJ-999?fields=summary {"errorMessages":["Issue PROJ-999 não existe"]}'));
  assert.equal(r, 'Jira: não encontrado: confira a chave, o job ou a URL (HTTP 404) · Issue PROJ-999 não existe');
  assert.match(resumirErro(http(401, 'Jenkins: HTTP 401 em POST /job/x/build')), /^Jenkins: login recusado.*\(HTTP 401\)$/);
  assert.match(resumirErro(http(503, 'Jira: HTTP 503 em GET /x')), /servidor respondeu com erro: tente de novo em instantes \(HTTP 503\)/);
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
