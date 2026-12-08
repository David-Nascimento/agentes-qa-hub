// Atena · avaliação dos critérios de aceite (funções puras).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avaliarCriterio, avaliarCriterios, relatorioAvaliacao } from '../../src/agentes/atena/index.js';
import { gerarCenarios, montarFeature } from '../../src/agentes/atena/index.js';

const tipos = t => avaliarCriterio(t).problemas.map(p => p.tipo);

test('critério bem escrito sai ok', () => {
  const a = avaliarCriterio('Dado um usuário cadastrado, quando informar e-mail e senha válidos, então deve acessar a página inicial');
  assert.equal(a.nota, 'ok');
  assert.deepEqual(a.problemas, []);
});

test('termos vagos são apontados com sugestão', () => {
  const a = avaliarCriterio('O login deve ser rápido');
  assert.equal(a.nota, 'vago');
  const p = a.problemas.find(x => x.tipo === 'termo-vago');
  assert.match(p.detalhe, /rápido/);
  assert.match(p.sugestao, /segundos/);
  assert.ok(tipos('Exibir mensagem adequada quando houver erro').includes('termo-vago'));
  assert.ok(tipos('Permitir cadastrar vários produtos, etc.').includes('termo-vago'));
});

test('sem resultado esperado, limite sem número e várias ações', () => {
  assert.ok(tipos('Cliente cria carrinho com produto em estoque').includes('sem-resultado'));
  assert.ok(tipos('O carrinho tem limite máximo de itens').includes('limite-sem-valor'));
  assert.ok(!tipos('Dado um carrinho, quando adicionar o 11º item, então vê a mensagem "Limite de 10 itens"').includes('limite-sem-valor'));
  const v = avaliarCriterio('Dado um usuário, quando entrar e quando sair, então vê a tela inicial');
  assert.ok(v.problemas.some(p => p.tipo === 'varias-acoes'));
  assert.equal(v.nota, 'atencao');
});

test('palavra vaga dentro de outra não conta (ex.: "rapidez" não é "rápido", "bomba" não é "bom")', () => {
  assert.ok(!tipos('Dado um técnico, quando cadastrar uma bomba, então vê a mensagem "Cadastrado"').includes('termo-vago'));
});

test('só fora do formato Dado/Quando/Então é atenção, não vago', () => {
  const a = avaliarCriterio('Login com credenciais válidas retorna token Bearer');
  assert.equal(a.nota, 'atencao');
  assert.deepEqual(a.problemas.map(p => p.tipo), ['fora-do-formato']);
});

test('pontuação e relatório da story', () => {
  const av = avaliarCriterios(['Dado x, quando y, então deve ver z', 'O login deve ser rápido']);
  assert.deepEqual([av.ok, av.vagos, av.pontos], [1, 1, 50]);
  const md = relatorioAvaliacao({ key: 'P-1', titulo: 'Login' }, av);
  assert.match(md, /50\/100/);
  assert.match(md, /❌ vago/);
  assert.match(relatorioAvaliacao({ key: 'P-2', titulo: 'x' }, avaliarCriterios([])), /não tem a seção/);
});

test('.feature avisa no cenário que veio de critério vago', () => {
  const g = gerarCenarios({ key: 'P-1', titulo: 'T', descricao: 'Critérios de aceite:\n- O login deve ser rápido\n- Dado x, quando y, então deve ver z' });
  const f = montarFeature(g);
  assert.match(f, /# ATENÇÃO: critério vago \(termo vago: "rápido"\)/);
  assert.equal((f.match(/ATENÇÃO/g) || []).length, 1);
});

