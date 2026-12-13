// Talos (ADR 0037): o que mudou entre duas execuções, caso a caso. Funções puras.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compararExecucoes, escolherBuilds, idsDosCasos, linhaDoTalos, talosMarkdown } from '../../src/agentes/talos.js';

const c = (nome, status, duracao = 1, extra = {}) => ({ nome, classe: 'api', status, duracao, erro: '', ...extra });

test('categorias: regressão, pulado, sumiu, corrigido, novo e iguais', () => {
  const base = [c('login', 'pass'), c('carrinho', 'pass'), c('busca', 'pass'), c('cadastro', 'fail'), c('antigo', 'pass'), c('estavel', 'pass'), c('quebrado', 'fail')];
  const atual = [c('login', 'fail', 1, { erro: 'expected 200\n  at x' }), c('carrinho', 'skip'), c('busca', 'pass'), c('cadastro', 'pass'), c('novo', 'pass'), c('estavel', 'pass'), c('quebrado', 'fail')];
  const r = compararExecucoes(base, atual);
  assert.deepEqual(r.regressoes.map(i => [i.nome, i.erro]), [['login', 'expected 200']]);
  assert.deepEqual(r.pulados.map(i => i.nome), ['carrinho']);
  assert.deepEqual(r.sumiram.map(i => i.nome), ['antigo']);
  assert.deepEqual(r.corrigidos.map(i => i.nome), ['cadastro']);
  assert.deepEqual(r.novos.map(i => i.nome), ['novo']);
  assert.deepEqual(r.iguais, { pass: 2, fail: 1, skip: 0 });
  assert.equal(r.veredito, 'regressao');
  assert.deepEqual([r.totais.base, r.totais.atual, r.totais.regressoes], [7, 7, 1]);
});

test('mais lentos: só entre execuções que passaram, acima do fator e do mínimo; ordenados pelo fator', () => {
  const base = [c('a', 'pass', 2), c('b', 'pass', 0.1), c('d', 'pass', 1), c('e', 'pass', 1), c('f', 'fail', 1)];
  const atual = [c('a', 'pass', 5), c('b', 'pass', 0.5), c('d', 'pass', 1.5), c('e', 'pass', 9), c('f', 'pass', 30)];
  const r = compararExecucoes(base, atual, { fatorLento: 2, minimoS: 1 });
  assert.deepEqual(r.maisLentos.map(i => [i.nome, i.fator]), [['e', 9], ['a', 2.5]]); // b abaixo do mínimo, d abaixo do fator, f falhava
  assert.equal(r.veredito, 'ok');
});

test('mesmo nome na mesma execução (Esquema do Cenário) ganha #2, #3 e não se anula', () => {
  const ids = [...idsDosCasos([c('x', 'pass'), c('x', 'pass'), c('y', 'pass')]).keys()];
  assert.deepEqual(ids, ['api::x', 'api::x #2', 'api::y']);
  const r = compararExecucoes([c('x', 'pass'), c('x', 'pass')], [c('x', 'pass'), c('x', 'fail')]);
  assert.deepEqual(r.regressoes.map(i => i.id), ['api::x #2']);
  // mesma classe e nome diferente de classe não se misturam
  assert.equal(compararExecucoes([c('x', 'pass')], [{ ...c('x', 'pass'), classe: 'web' }]).totais.sumiram, 1);
});

test('veredito "atencao" quando a cobertura muda sem regressão; vazio não quebra', () => {
  assert.equal(compararExecucoes([c('a', 'pass'), c('b', 'pass')], [c('a', 'pass')]).veredito, 'atencao');
  const vazio = compararExecucoes([], []);
  assert.equal(vazio.veredito, 'ok');
  assert.match(linhaDoTalos(vazio), /nada mudou \(0 → 0 testes\)/);
});

test('escolherBuilds: mais novo terminado contra o anterior, a linha de base ou os números pedidos', () => {
  const builds = [{ numero: 9, rodando: true }, { numero: 8, resultado: 'UNSTABLE' }, { numero: 7, resultado: 'ABORTED' }, { numero: 6, resultado: 'SUCCESS' }, { numero: 5, resultado: 'SUCCESS' }];
  assert.deepEqual(escolherBuilds(builds), { de: 6, para: 8, motivo: 'build anterior' });
  assert.deepEqual(escolherBuilds(builds, { base: 5 }), { de: 5, para: 8, motivo: 'linha de base' });
  assert.deepEqual(escolherBuilds(builds, { base: 8 }), { de: 6, para: 8, motivo: 'build anterior' }); // a base não é mais antiga
  assert.deepEqual(escolherBuilds(builds, { de: 5, para: 6 }), { de: 5, para: 6, motivo: 'pedido' });
  assert.match(escolherBuilds(builds, { para: 42 }).erro, /#42 não está/);
  assert.match(escolherBuilds(builds, { de: 6, para: 6 }).erro, /dois builds diferentes/);
  assert.match(escolherBuilds([{ numero: 1, resultado: 'SUCCESS' }]).erro, /antes do #1/);
  assert.match(escolherBuilds([]).erro, /nenhum build/);
});

test('markdown: uma seção por categoria com o que fazer; lentos com o tempo antes e depois', () => {
  const r = compararExecucoes([c('login', 'pass', 2), c('b', 'pass')], [c('login', 'fail', 1, { erro: 'status 500' }), c('b', 'pass', 75), c('novo', 'skip')]);
  const md = talosMarkdown(r, { titulo: 'Talos · karate', de: '#5', para: '#8', motivo: 'build anterior' });
  assert.match(md, /^# Talos · karate\n\n✗ #5 → #8: 1 regressão\(ões\) · 1 novo\(s\) · 1 mais lento\(s\)/);
  assert.match(md, /## Regressões \(1\)\n\n- `login` \(api\): status 500/);
  assert.match(md, /`b` \(api\): 1 s → 1\.3 min \(75x\)/);
  assert.match(md, /`novo` \(api\) · skip/);
  assert.match(md, /Olhe primeiro as regressões/);
  assert.match(talosMarkdown(r, { nivel: 2 }), /^## Talos: o que mudou[\s\S]*### Regressões/);
});
