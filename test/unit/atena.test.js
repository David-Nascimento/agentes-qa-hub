import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extrairCriterios, criterioParaPassos, criteriosDoCampo, gerarCenarios, montarFeature, avaliarCriterios, relatorioAvaliacao } from '../../src/agentes/atena/index.js';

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

// ---- Cenário em várias linhas, do jeito que o time escreve no Jira (validação no Jira Cloud, KAN-4)
const KAN4 = `Como usuário, quero entrar na plataforma.

h3. Critérios de aceite

* *Cenário 1: Acesso realizado com sucesso*
* *Dado* que sou um usuário com cadastro ativo na plataforma e estou na tela de login,
* *Quando* preencho meu e-mail e senha corretos e aciono a opção de entrar,
* *Então* devo ser direcionado para a tela inicial da área logada e visualizar meu nome de usuário identificado no topo da página.
* *Cenário 2: Tentativa de acesso com dados incorretos*
* *Dado* que estou na tela de login da plataforma,
* *Quando* informo um e-mail ou uma senha inválidos e tento entrar,
* *Então* o acesso não deve ser liberado e devo visualizar uma mensagem clara informando que os dados de acesso estão incorretos.
* *Cenário 3: Tentativa de acesso sem preencher os campos*
* *Dado* que estou na tela de login da plataforma,
* *Quando* tento entrar deixando o e-mail ou a senha em branco,
* *Então* o sistema deve destacar os campos obrigatórios e impedir o envio até que ambos sejam preenchidos.

h3. Observações
Fora do escopo: login social.`;

test('cenário em várias linhas, com negrito e marcador, vira UM critério por cenário (não um por linha)', () => {
  const c = extrairCriterios(KAN4);
  assert.equal(c.length, 3);
  assert.equal(c[0], 'Acesso realizado com sucesso:\nDado que sou um usuário com cadastro ativo na plataforma e estou na tela de login\nQuando preencho meu e-mail e senha corretos e aciono a opção de entrar\nEntão devo ser direcionado para a tela inicial da área logada e visualizar meu nome de usuário identificado no topo da página.');
  assert.ok(!c.some(x => x.includes('*')), 'o negrito do wiki sai');
  assert.ok(!c.some(x => /login social/.test(x)), 'a seção seguinte não entra');
});

test('o mesmo cenário sem negrito, sem marcador, em markdown (**Dado**) ou em inglês dá o mesmo resultado', () => {
  const base = extrairCriterios(KAN4);
  const semMarcador = KAN4.replace(/^\* /gm, '').replace(/\*(Cenário[^*]*|Dado|Quando|Então)\*/g, '$1');
  assert.deepEqual(extrairCriterios(semMarcador), base);
  assert.deepEqual(extrairCriterios(KAN4.replace(/\*(Dado|Quando|Então)\*/g, '**$1**')), base);
  const ingles = extrairCriterios(`Acceptance criteria\n\nScenario: Login ok\nGiven a registered user,\nWhen they sign in,\nThen they see the home page.\nAnd their name on top.`);
  assert.deepEqual(ingles, ['Login ok:\nDado a registered user\nQuando they sign in\nEntão they see the home page.\nE their name on top.']);
});

test('sem a seção "Critérios de aceite", os cenários da descrição são usados; linha quebrada continua o passo', () => {
  const c = extrairCriterios(`Contexto qualquer.\n\nCenário: Bloqueio\nDado que errei a senha 5 vezes,\nQuando tento de novo,\nEntão vejo "Conta bloqueada por 15 minutos"\ncom o botão Entrar desabilitado.\nE recebo um e-mail de aviso.`);
  assert.deepEqual(c, ['Bloqueio:\nDado que errei a senha 5 vezes\nQuando tento de novo\nEntão vejo "Conta bloqueada por 15 minutos" com o botão Entrar desabilitado.\nE recebo um e-mail de aviso.']);
});

test('cenário em várias linhas: os passos ficam como o time escreveu e o título vira o nome; a avaliação vê o formato', () => {
  const cen = gerarCenarios({ key: 'KAN-4', titulo: 'Login', descricao: KAN4 }).cenarios;
  assert.equal(cen.length, 3);
  assert.equal(cen[0].nome, 'Acesso realizado com sucesso');
  assert.deepEqual(cen[2].passos, [
    'Dado que estou na tela de login da plataforma',
    'Quando tento entrar deixando o e-mail ou a senha em branco',
    'Então o sistema deve destacar os campos obrigatórios e impedir o envio até que ambos sejam preenchidos.',
  ]);
  assert.equal(cen[0].revisar, false);
  const av = avaliarCriterios(extrairCriterios(KAN4));
  assert.deepEqual(av.itens.map(i => i.nota), ['ok', 'vago', 'ok']); // "mensagem clara" continua apontado: é vago de verdade
  assert.match(relatorioAvaliacao({ key: 'KAN-4', titulo: 'Login' }, av), /\| 1 \| Acesso realizado com sucesso: Dado que sou um usuário/);
  assert.doesNotMatch(montarFeature({ story: 'KAN-4', titulo: 'Login', cenarios: cen }), /REVISAR/);
});

test('campo próprio: cada linha solta continua sendo um critério; cenário em várias linhas é agrupado', () => {
  assert.deepEqual(criteriosDoCampo('Usuário entra e vê o painel\nSenha errada mostra erro'), ['Usuário entra e vê o painel', 'Senha errada mostra erro']);
  assert.deepEqual(criteriosDoCampo('Cenário: Entrar\nDado um usuário\nQuando entra\nEntão vê o painel'), ['Entrar:\nDado um usuário\nQuando entra\nEntão vê o painel']);
});

test('critério de uma frase e texto que começa com "E-mail" não viram cenário', () => {
  assert.deepEqual(extrairCriterios('Critérios de aceite\n- E-mail inválido mostra "E-mail inválido"\n- Dado X, quando Y, então Z'), ['E-mail inválido mostra "E-mail inválido"', 'Dado X, quando Y, então Z']);
});
