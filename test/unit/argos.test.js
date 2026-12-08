// Argos: regras de análise (funções puras, sem rede).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analisarPipeline, avaliarDuracao, formatarDuracao, instavel, maisLentos, media, registrarCenarios } from '../../src/agentes/argos.js';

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
  assert.deepEqual(r.alertas.map(a => a.tipo), ['pipeline_voltou', 'pipeline_lenta']);
  assert.equal(r.resumo.rodando, 7);
  assert.match(r.alertas[1].msg, /6,7 min/);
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
