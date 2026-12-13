// Atena · leitura do .feature revisado e campo próprio de critérios (funções puras).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerFeature, anotarFeature, criteriosDoCampo, criteriosDaStory } from '../../src/agentes/atena/index.js';
import { scriptDoCenario } from '../../src/agentes/atena/feature.js';
import { casarResultados } from '../../src/agentes/zeus.js';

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

// ---------------- Esquema do Cenário (ADR 0029)
const ESQUEMA_TXT = `@PROJ-110
Funcionalidade: Login por perfil

  @PROJ-110-CA01 @api
  Esquema do Cenário: Login como <perfil>
    Dado um usuário <perfil> com senha <senha>
    Quando faz login
    Então vê o painel de <perfil>

    Exemplos:
      | perfil | senha |
      | admin  | 123   |
      | leitor | 456   |

    Exemplos:
      | perfil | senha |
      | gestor | 789   |

  Cenário: Logout
    Dado logado
    Quando sai
    Então volta ao login
`;

test('esquema do cenário: um caso com a tabela de exemplos (vários blocos se juntam)', () => {
  const r = lerFeature(ESQUEMA_TXT, 'PROJ-110');
  assert.deepEqual(r.avisos, []);
  const [e, s] = r.cenarios;
  assert.equal(e.esquema, true);
  assert.deepEqual(e.exemplos, { cabecalho: ['perfil', 'senha'], linhas: [['admin', '123'], ['leitor', '456'], ['gestor', '789']] });
  assert.deepEqual(e.camadas, ['api']);
  assert.ok(!s.esquema);
  assert.match(scriptDoCenario(e), /Exemplos:\n {2}\| perfil \| senha \|\n {2}\| admin {2}\| 123 {3}\|/);
  assert.equal(scriptDoCenario(s), s.passos.join('\n'));
  // a chave vai no próprio esquema, como num cenário
  const anotado = anotarFeature(ESQUEMA_TXT, r.cenarios, { 'PROJ-110-CA01': 'PROJ-T9' });
  assert.match(anotado, /@PROJ-T9 @PROJ-110-CA01 @api\n {2}Esquema do Cenário: PROJ-T9 Login como <perfil>/);
  assert.equal(lerFeature(anotado, 'PROJ-110').cenarios[0].chave, 'PROJ-T9');
});

test('esquema do cenário: avisos de tabela vazia, coluna faltando e linha torta', () => {
  const r = lerFeature(`Funcionalidade: X
  Esquema do Cenário: A <x>
    Dado <x> e <y>
    Quando b
    Exemplos:
      | x |
      | 1 |
      | 2 | 3 |
  Esquema do Cenário: B
    Dado a
    Quando b
`, 'P-1');
  assert.equal(r.cenarios.length, 1);
  assert.ok(r.avisos.some(a => /<y> sem coluna/.test(a)));
  assert.ok(r.avisos.some(a => /2 coluna\(s\), esperado 1/.test(a)));
  assert.ok(r.avisos.some(a => /"B" sem linhas de Exemplos/.test(a)));
});

test('esquema do cenário: cada linha do relatório conta para o mesmo caso; passa só se todas passarem', () => {
  const r = lerFeature(ESQUEMA_TXT, 'PROJ-110');
  const chaves = { 'PROJ-110-CA01': 'PROJ-T9', 'PROJ-110-RV01': 'PROJ-T10' };
  const casos = [
    { nome: 'Login como admin', status: 'pass', duracao: 1 },
    { nome: 'Login como leitor', status: 'fail', erro: 'esperado 200', duracao: 2 },
    { nome: 'Login como gestor', status: 'pass', duracao: 1 },
    { nome: 'Logout', status: 'pass', duracao: 1 },
  ];
  const [e, s] = casarResultados(r.cenarios, chaves, casos);
  assert.equal(e.status, 'fail');
  assert.equal(e.duracao, 4);
  assert.match(e.erro, /1 de 3 exemplo\(s\) falharam: esperado 200/);
  assert.deepEqual(e.testes, ['Login como admin', 'Login como leitor', 'Login como gestor']);
  assert.equal(s.status, 'pass');
  assert.equal(s.teste, 'Logout');
  // Karate repete o nome com <coluna> e o índice; faltar linha bloqueia a aprovação e fica registrado
  const k = casarResultados(r.cenarios.slice(0, 1), {}, [{ nome: '[1.1:5] Login como <perfil> [1]', status: 'pass' }, { nome: 'Login como <perfil> [2]', status: 'pass' }]);
  assert.equal(k[0].status, 'blocked');
  assert.equal(k[0].exemplos.faltam, 1);
  assert.match(k[0].erro, /1 de 3 exemplo\(s\) esperados não apareceram/);
  // pela chave no nome, qualquer formato
  assert.equal(casarResultados(r.cenarios.slice(0, 1), chaves, [{ nome: 'PROJ-T9 [admin]', status: 'pass' }])[0].exemplos.total, 1);
});
