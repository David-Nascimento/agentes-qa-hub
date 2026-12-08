import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairCriterios, criterioParaPassos, gerarCenarios, montarFeature } from '../../src/agentes/atena/index.js';

const desc = `Como cliente quero entrar.

h3. Critérios de aceite
* Dado um usuário cadastrado, quando informar e-mail e senha válidos, então deve acessar a página inicial
* Exibir mensagem de erro
  quando a senha estiver errada

h3. Fora do escopo
Login social.`;

test('extrai só os itens da seção de critérios, juntando continuação de linha', () => {
  assert.deepEqual(extrairCriterios(desc), [
    'Dado um usuário cadastrado, quando informar e-mail e senha válidos, então deve acessar a página inicial',
    'Exibir mensagem de erro quando a senha estiver errada',
  ]);
});

test('sem seção de critérios, não inventa cenário', () => {
  assert.deepEqual(extrairCriterios('Só uma descrição.'), []);
});

test('Dado/quando/então vira passos Gherkin, com "e" virando passo E', () => {
  const r = criterioParaPassos('Dado X, quando Y, então a conta deve ficar bloqueada e deve receber um e-mail');
  assert.equal(r.formatado, true);
  assert.deepEqual(r.passos, ['Dado X', 'Quando Y', 'Então a conta deve ficar bloqueada', 'E deve receber um e-mail']);
});

test('critério livre é marcado para revisão', () => {
  const { cenarios } = gerarCenarios({ key: 'PROJ-1', titulo: 'T', descricao: desc });
  assert.equal(cenarios.length, 2);
  assert.equal(cenarios[0].revisar, false);
  assert.equal(cenarios[1].revisar, true);
  assert.equal(cenarios[1].id, 'PROJ-1-CA02');
});

test('feature recebe a chave do Zephyr na tag e no nome', () => {
  const g = gerarCenarios({ key: 'PROJ-1', titulo: 'Login', descricao: desc });
  const f = montarFeature(g, { 'PROJ-1-CA01': 'PROJ-T7' });
  assert.match(f, /# language: pt/);
  assert.match(f, /@PROJ-T7 @PROJ-1-CA01\n  Cenário: PROJ-T7 Deve acessar a página inicial/);
  assert.match(f, /# REVISAR/);
});
