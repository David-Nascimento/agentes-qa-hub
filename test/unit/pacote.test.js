// Pacote da story e dos casos para o QA Automation Kit (funções puras).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avaliarCriterios, chaveSimulada, montarCasosJson, montarStoryJson } from '../../src/agentes/atena/index.js';

test('story.json: critérios com nota e sugestões, sem a descrição inteira', () => {
  const story = { key: 'PROJ-1', titulo: 'Login', descricao: 'texto longo com dados internos', tipo: 'Story' };
  const av = avaliarCriterios(['Dado um usuário, quando informar a senha certa, então entra', 'O login deve ser rápido']);
  const j = montarStoryJson(story, av);
  assert.equal(j.origem, 'agentes-qa-hub');
  assert.equal(j.criterios.length, 2);
  assert.equal(j.criterios[1].nota, 'vago');
  assert.ok(j.criterios[1].problemas.length > 0);
  assert.ok(!JSON.stringify(j).includes('dados internos'));
  assert.equal(j.qualidade.vagos, 1);
});

test('casos.json: tag = chave do caso; chave simulada não vira tag', () => {
  const cenarios = [{ id: 'PROJ-1-CA01', nome: 'Entra', tipo: 'positivo' }, { id: 'PROJ-1-CA02', nome: 'Recusa', tipo: 'negativo' }, { id: 'PROJ-1-CA03', nome: 'Sem caso' }];
  const j = montarCasosJson('PROJ-1', 'C1', cenarios, { 'PROJ-1-CA01': 'PROJ-T7', 'PROJ-1-CA02': 'PROJ-T(simulado-PROJ-1-CA02)' }, { 'PROJ-1-CA01': 'PROJ-T7' });
  assert.deepEqual(j.casos.map(c => c.tag), ['@PROJ-T7', null, null]);
  assert.equal(j.casos[0].novo, true);
  assert.equal(j.simulado, true);
  assert.equal(chaveSimulada('PROJ-T12'), false);
});
