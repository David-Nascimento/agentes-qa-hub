// Cairós (ADR 0032): colunas de teste em português e inglês, JQL e o que entra na fila. Funções puras.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { colunaDoStatus, decidir, montarJql, reconhecerColunas } from '../../src/agentes/cairos.js';

const projeto = (tipo, ...status) => ({ name: tipo, statuses: status.map(name => ({ name })) });

test('reconhece as colunas de teste em português e inglês, com ou sem acento e caixa', () => {
  const pt = reconhecerColunas([projeto('História', 'A Fazer', 'Em Desenvolvimento', 'Pronto para Teste', 'Em Teste', 'Concluído')]);
  assert.deepEqual([pt.pronto, pt.emTeste, pt.tipos], [['Pronto para Teste'], ['Em Teste'], ['História']]);
  const en = reconhecerColunas([projeto('Story', 'To Do', 'In Progress', 'Ready for QA', 'Testing', 'Done'), projeto('Bug', 'Ready for Test', 'In Test')]);
  assert.deepEqual([en.pronto, en.emTeste], [['Ready for QA'], ['Testing']], 'só os status das stories, não dos bugs');
  const misto = reconhecerColunas([projeto('Story', 'Ready to Test', 'TESTE', 'Homologação')]);
  assert.deepEqual([misto.pronto, misto.emTeste], [['Ready to Test'], ['TESTE', 'Homologação']]);
  assert.deepEqual(misto.outras, []);
});

test('nomes do time vencem os sinônimos; QUADRO_TIPOS escolhe os tipos', () => {
  const c = reconhecerColunas([projeto('Feature', 'QA', 'Validação do PO', 'Done')], { extrasPronto: ['QA'], extrasEmTeste: ['Validação do PO'], tipos: ['Feature'] });
  assert.deepEqual([c.pronto, c.emTeste, c.tipos], [['QA'], ['Validação do PO'], ['Feature']]);
  assert.equal(reconhecerColunas([projeto('Feature', 'QA')]).tipos.length, 0, 'Feature não é tipo de story por padrão');
  assert.equal(colunaDoStatus('em teste', { pronto: [], emTeste: ['Em Teste'] }), 'emTeste');
  assert.equal(colunaDoStatus('Done', { pronto: ['QA'], emTeste: [] }), null);
});

test('JQL com aspas nos nomes e o filtro do time', () => {
  const jql = montarJql('PROJ', { pronto: ['Pronto para "QA"'], emTeste: ['In Test'], tipos: ['Story', 'História'] }, { jql: 'sprint in openSprints()' });
  assert.equal(jql, 'project = "PROJ" AND issuetype in ("Story", "História") AND status in ("Pronto para \\"QA\\"", "In Test") AND (sprint in openSprints()) ORDER BY updated ASC');
});

test('entra na fila quando cai na coluna (ou muda de uma para a outra); na primeira olhada só registra', () => {
  const memoria = new Map([['P-1', { coluna: 'pronto' }], ['P-2', { coluna: 'emTeste' }], ['P-9', { coluna: 'emTeste' }]]);
  const atuais = [{ story: 'P-1', coluna: 'emTeste' }, { story: 'P-2', coluna: 'emTeste' }, { story: 'P-3', coluna: 'pronto' }];
  const d = decidir(atuais, memoria);
  assert.deepEqual(d.enfileirar.map(a => `${a.story}:${a.coluna}`), ['P-1:emTeste', 'P-3:pronto']);
  assert.deepEqual(d.sairam, ['P-9'], 'saiu das colunas de teste: esquece, para entrar de novo depois');
  const p = decidir(atuais, new Map(), { primeira: true });
  assert.deepEqual([p.enfileirar.length, p.registrar.length], [0, 3]);
  assert.equal(decidir(atuais, new Map(), { primeira: true, enfileirarNaPrimeira: true }).enfileirar.length, 3);
});
