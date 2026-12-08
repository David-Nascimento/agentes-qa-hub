// Atena · leitura do .feature revisado e campo próprio de critérios (funções puras).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerFeature, anotarFeature, criteriosDoCampo, criteriosDaStory } from '../../src/agentes/atena/index.js';

const REVISADO = `# language: pt
# revisado pelo QA
@PROJ-101
Funcionalidade: Login

  @PROJ-T1 @PROJ-101-CA01
  Cenário: PROJ-T1 Deve acessar a página inicial
    Dado um usuário cadastrado
    Quando informar e-mail e senha válidos
    Então deve acessar a página inicial

  @PROJ-101-CA02 @negativo
  Cenário: Senha errada mostra a mensagem de erro
    Dado um usuário cadastrado
    Quando informar a senha errada
    Então deve ver "E-mail ou senha inválidos"
    # passo incluído pelo QA
    E o campo senha é limpo

  Cenário: Cenário novo do revisor
    Dado algo
    Quando faço
    Então acontece
`;

test('lê cenários, tags, chave existente, tipo e passos incluídos pelo revisor', () => {
  const r = lerFeature(REVISADO, 'PROJ-101');
  assert.equal(r.titulo, 'Login');
  assert.equal(r.storyDaFeature, 'PROJ-101');
  assert.deepEqual(
    r.cenarios.map(c => [c.id, c.chave, c.nome, c.tipo, c.passos.length]),
    [
      ['PROJ-101-CA01', 'PROJ-T1', 'Deve acessar a página inicial', 'positivo', 3],
      ['PROJ-101-CA02', null, 'Senha errada mostra a mensagem de erro', 'negativo', 4],
      ['PROJ-101-RV01', null, 'Cenário novo do revisor', 'positivo', 3],
    ]
  );
});

test('anota só as chaves novas e preserva comentários e passos do revisor', () => {
  const r = lerFeature(REVISADO, 'PROJ-101');
  const novo = anotarFeature(REVISADO, r.cenarios, { 'PROJ-101-CA02': 'PROJ-T7', 'PROJ-101-RV01': 'PROJ-T8' });
  assert.match(novo, /@PROJ-T7 @PROJ-101-CA02 @negativo\n  Cenário: PROJ-T7 Senha errada/);
  assert.match(novo, /  @PROJ-T8 @PROJ-101-RV01\n  Cenário: PROJ-T8 Cenário novo do revisor/);
  assert.match(novo, /# passo incluído pelo QA\n    E o campo senha é limpo/);
  assert.equal((novo.match(/PROJ-T1\b/g) || []).length, 2); // a chave que já existia não é duplicada
  // relido, o arquivo anotado já tem todas as chaves
  assert.deepEqual(lerFeature(novo, 'PROJ-101').cenarios.map(c => c.chave), ['PROJ-T1', 'PROJ-T7', 'PROJ-T8']);
});

test('preserva quebra de linha do Windows', () => {
  const win = REVISADO.replace(/\n/g, '\r\n');
  const r = lerFeature(win, 'PROJ-101');
  assert.ok(anotarFeature(win, r.cenarios, { 'PROJ-101-CA02': 'PROJ-T7' }).includes('\r\n  Cenário: PROJ-T7'));
});

test('cenário sem passos e esquema do cenário viram aviso', () => {
  const r = lerFeature('Funcionalidade: X\n  Cenário: vazio\n  Esquema do Cenário: tabela\n    Dado <a>\n', 'P-1');
  assert.equal(r.cenarios.length, 0);
  assert.equal(r.avisos.length, 2);
});

test('critérios de campo próprio: texto, lista, objeto e ADF', () => {
  assert.deepEqual(criteriosDoCampo('h3. Critérios de aceite\n* Dado a, quando b, então c\n\n- Item 2'), ['Dado a, quando b, então c', 'Item 2']);
  assert.deepEqual(criteriosDoCampo([{ value: 'A' }, 'B']), ['A', 'B']);
  assert.deepEqual(criteriosDoCampo(null), []);
  const adf = { type: 'doc', content: [{ type: 'bulletList', content: [{ type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Dado x, ' }, { type: 'text', text: 'quando y, então z' }] }] }] }] };
  assert.deepEqual(criteriosDoCampo(adf), ['Dado x, quando y, então z']);
});

test('critérios do campo têm prioridade sobre a descrição', () => {
  assert.deepEqual(criteriosDaStory({ descricao: 'Critérios de aceite:\n- da descrição', criterios: ['do campo'] }), ['do campo']);
  assert.deepEqual(criteriosDaStory({ descricao: 'Critérios de aceite:\n- da descrição', criterios: [] }), ['da descrição']);
});
