// Argos: regras de análise (funções puras, sem rede).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analisarPipeline, avaliarDuracao, formatarDuracao, instavel, maisLentos, media, nomeCompleto, registrarCenarios } from '../../src/agentes/argos.js';
import { linhaDeErroDoLog } from '../../src/integracoes/jenkins.js';

const build = (numero, resultado, duracaoS, rodando = false) => ({ numero, resultado, duracaoS, rodando, url: '' });

test('media e formatarDuracao', () => {
  assert.equal(media([]), 0);
  assert.equal(media([1, 2, 3]), 2);
  assert.equal(formatarDuracao(4.25), '4,3 s');
  assert.equal(formatarDuracao(150), '2,5 min');
});

test('avaliarDuracao: lento só acima de média × fator e com diferença mínima', () => {
  assert.equal(avaliarDuracao([2, 2, 2], 3.5, 1.5).lento, true);
  assert.equal(avaliarDuracao([2, 2, 2], 2.9, 1.5).lento, false);       // abaixo do fator
  assert.equal(avaliarDuracao([0.2, 0.2], 0.5, 1.5, 1).lento, false);  // 2,5x, mas só 0,3 s a mais
  assert.equal(avaliarDuracao([2], 9, 1.5).lento, false);              // histórico curto demais
});

test('instavel: alterna entre passar e falhar na janela', () => {
  assert.equal(instavel(['pass', 'fail', 'pass']), true);
  assert.equal(instavel(['Pass', 'Pass', 'Fail', 'Fail']), false);    // uma troca só: quebrou, não é instável
  assert.equal(instavel(['pass', 'fail', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass']), false); // fora da janela
});

test('analisarPipeline: falhou, voltou, lenta e sem repetir alerta do mesmo build', () => {
  const historico = [build(4, 'SUCCESS', 100), build(3, 'SUCCESS', 110), build(2, 'SUCCESS', 105)];
  let r = analisarPipeline('j', 'Jenkins x', [build(5, 'UNSTABLE', 120), ...historico], undefined, 1.5);
  assert.deepEqual(r.alertas.map(a => a.tipo), ['pipeline_falhou']);
  assert.equal(r.resumo.sucesso, 75);
  // mesmo build na rodada seguinte: nada novo
  assert.equal(analisarPipeline('j', 'Jenkins x', [build(5, 'UNSTABLE', 120), ...historico], r.resumo, 1.5).alertas.length, 0);
  // voltou a passar, mas demorou demais
  r = analisarPipeline('j', 'Jenkins x', [build(7, null, 0, true), build(6, 'SUCCESS', 400), build(5, 'UNSTABLE', 120), ...historico], r.resumo, 1.5);
  assert.deepEqual(r.alertas.map(a => a.tipo), ['pipeline_comecou', 'pipeline_voltou', 'pipeline_lenta']);
  assert.equal(r.resumo.rodando, 7);
  assert.match(r.alertas[0].msg, /#7 começou/);
  assert.match(r.alertas[2].msg, /6,7 min/);
  // o mesmo #7 ainda rodando na rodada seguinte: não repete o "começou"
  assert.equal(analisarPipeline('j', 'Jenkins x', [build(7, null, 0, true), build(6, 'SUCCESS', 400), build(5, 'UNSTABLE', 120), ...historico], r.resumo, 1.5).alertas.length, 0);
});

test('analisarPipeline: acompanha a execução — começou, depois terminou, sem repetir', () => {
  const b = (n, r, d = 100, rodando = false) => ({ numero: n, resultado: r, duracaoS: d, rodando });
  let r = analisarPipeline('j', 'Jenkins minha-pipe', [b(3, null, 0, true), b(2, 'SUCCESS', 60)], { numero: 2, resultado: 'SUCCESS' }, 1.5);
  assert.deepEqual(r.alertas.map(a => a.tipo), ['pipeline_comecou']);
  assert.match(r.alertas[0].msg, /^Jenkins minha-pipe #3 começou/);
  r = analisarPipeline('j', 'Jenkins minha-pipe', [b(3, 'SUCCESS', 62), b(2, 'SUCCESS', 60)], r.resumo, 1.5);
  assert.deepEqual(r.alertas.map(a => [a.tipo, a.nivel]), [['pipeline_terminou', 'ok']]);
  assert.match(r.alertas[0].msg, /#3 terminou SUCCESS em 62,0 s/);
  // job novo cujo #1 estava rodando na primeira vez: quando termina, também avisa
  r = analisarPipeline('n', 'Jenkins nova', [b(1, null, 0, true)], undefined, 1.5);
  assert.deepEqual(r.alertas.map(a => a.tipo), ['pipeline_comecou']);
  r = analisarPipeline('n', 'Jenkins nova', [b(1, 'SUCCESS', 20)], r.resumo, 1.5);
  assert.deepEqual(r.alertas.map(a => a.tipo), ['pipeline_terminou']);
});

test('registrarCenarios: histórico, lento, instável avisado uma vez e primeira rodada silenciosa', () => {
  const cenarios = {};
  const exec = (ref, status, duracaoS) => ({ chave: 'c1', nome: 'Login', origem: 'Jenkins x', ref, status, duracaoS });
  assert.equal(registrarCenarios(cenarios, [exec('#1', 'pass', 1), exec('#2', 'pass', 1.1), exec('#3', 'fail', 1)], 1.5, false).length, 0);
  let a = registrarCenarios(cenarios, [exec('#4', 'pass', 3)], 1.5);
  assert.deepEqual(a.map(x => x.tipo).sort(), ['cenario_instavel', 'cenario_lento']);
  a = registrarCenarios(cenarios, [exec('#4', 'pass', 3), exec('#5', 'fail', 1)], 1.5); // #4 repetido é ignorado
  assert.equal(a.length, 0);                                                            // continua instável: não repete
  assert.equal(cenarios.c1.historico.length, 5);
  assert.deepEqual(maisLentos(cenarios)[0], { nome: 'Login', origem: 'Jenkins x', duracaoS: 1, mediaS: 1.4, instavel: true });
});

test('analisarPipeline: vê todas as execuções desde a última rodada, não só a mais nova', () => {
  const b = (n, r, d = 100) => ({ numero: n, resultado: r, duracaoS: d });
  const antes = { numero: 10, resultado: 'SUCCESS' };
  // #11 falhou e #12 passou entre as rodadas: a falha não pode sumir
  let r = analisarPipeline('j', 'Jenkins x', [b(12, 'SUCCESS'), b(11, 'FAILURE'), b(10, 'SUCCESS')], antes, 1.5);
  assert.deepEqual(r.alertas.map(a => a.tipo), ['pipeline_falhou', 'pipeline_voltou']);
  assert.match(r.alertas[0].msg, /#11 terminou FAILURE/);
  assert.deepEqual(r.novas.map(x => x.numero), [11, 12]);
  // várias falhas viram um alerta só
  r = analisarPipeline('j', 'Jenkins x', [b(13, 'FAILURE'), b(12, 'UNSTABLE'), b(11, 'SUCCESS')], { numero: 11, resultado: 'SUCCESS' }, 1.5);
  assert.equal(r.alertas.length, 1);
  assert.match(r.alertas[0].msg, /2 execuções falharam desde a última rodada \(#12, #13\)/);
});

test('analisarPipeline: cancelado não é falha nem entra no % de sucesso; média só dos que passaram', () => {
  const b = (n, r, d) => ({ numero: n, resultado: r, duracaoS: d });
  const r = analisarPipeline('g', 'GitHub ci', [b(4, 'cancelled', 5), b(3, 'success', 100), b(2, 'failure', 10), b(1, 'success', 100)], { numero: 3, resultado: 'success' }, 1.5);
  assert.deepEqual(r.alertas.map(a => [a.tipo, a.nivel]), [['pipeline_terminou', 'info']]); // avisa que terminou, mas não é falha
  assert.match(r.alertas[0].msg, /#4 terminou cancelled/);
  assert.equal(r.resumo.sucesso, 67);
  assert.equal(r.resumo.mediaS, 100);
});

test('analisarPipeline: execução travada avisa uma vez', () => {
  const agora = Date.parse('2026-12-09T12:00:00Z');
  const lista = [{ numero: 9, rodando: true, inicio: '2026-12-09T10:00:00Z' }, ...[8, 7, 6].map(n => ({ numero: n, resultado: 'SUCCESS', duracaoS: 300 }))];
  const r = analisarPipeline('j', 'Jenkins x', lista, { numero: 8, resultado: 'SUCCESS' }, 1.5, { agora });
  assert.equal(r.alertas[0].tipo, 'pipeline_travada');
  assert.match(r.alertas[0].msg, /#9 rodando há 2,0 min|#9 rodando há 120,0 min/);
  assert.equal(analisarPipeline('j', 'Jenkins x', lista, r.resumo, 1.5, { agora }).alertas.length, 0);
});

test('nomeCompleto: chave do Zephyr ganha o título que o Jenkins conhece', () => {
  const nome = nomeCompleto({ a: { nome: 'PROJ-T903 Conta bloqueada' }, b: { nome: 'PROJ-T903' } });
  assert.equal(nome('PROJ-T903'), 'PROJ-T903 Conta bloqueada');
  assert.equal(nome('PROJ-T1'), 'PROJ-T1');
});

test('linhaDeErroDoLog: a linha que explica a falha, sem o rodapé do Maven nem o Finished', () => {
  assert.equal(linhaDeErroDoLog('[INFO] x\n[ERROR] Tests run: 4, Failures: 1\n[ERROR] status code was: 500, expected: 200\n[Pipeline] }\nFinished: UNSTABLE'), '[ERROR] status code was: 500, expected: 200');
  assert.equal(linhaDeErroDoLog('\x1b[31m12:00:01 ERROR: Could not resolve host github.com\x1b[0m\nFinished: FAILURE'), 'ERROR: Could not resolve host github.com');
  assert.equal(linhaDeErroDoLog('ok\nFinished: SUCCESS'), '');
});
