// Héstia (ADR 0026): tarefas de um pedido e a linha da fila.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lerTarefas, linhaDoPedido } from '../../src/agentes/hestia.js';

const reg = { agentes: [{ nome: 'Ares' }, { nome: 'Pitia' }] };

test('tarefas: cada uma inclui as anteriores; sem tarefa do núcleo, vai até o fim', () => {
  assert.deepEqual(lerTarefas(), { ate: 'gravar', agentes: null, tarefas: ['gravar'] });
  assert.equal(lerTarefas('tudo').ate, 'gravar');
  assert.equal(lerTarefas('cenarios').ate, 'cenarios');
  assert.equal(lerTarefas('cenarios, casos').ate, 'casos');
  assert.equal(lerTarefas('executar casos').ate, 'executar');
});

test('tarefas: nomes de agentes do registro escolhem quem entra (sem acento de caixa)', () => {
  assert.deepEqual(lerTarefas('cenarios,ARES', reg), { ate: 'cenarios', agentes: ['ares'], tarefas: ['cenarios', 'ares'] });
  assert.deepEqual(lerTarefas('pitia', reg), { ate: 'gravar', agentes: ['pitia'], tarefas: ['gravar', 'pitia'] });
});

test('tarefas: palavra desconhecida para com a lista do que vale', () => {
  assert.throws(() => lerTarefas('testar', reg), e => /Tarefa desconhecida: testar/.test(e.message) && /cenarios, casos, executar, gravar ou tudo, ou o nome de um agente do registro \(Ares, Pitia\)/.test(e.acao));
  assert.throws(() => lerTarefas('Ares'), e => !/agente do registro/.test(e.acao), 'sem registro, não oferece agentes');
});

test('linha da fila: ícone, tarefas, tentativa e horário', () => {
  const p = { id: 7, story: 'P-1', tarefas: ['cenarios'], estado: 'erro', tentativas: 2, erro: 'Jira 401', criado_em: '2026-12-11T14:00:00.000Z', terminado_em: '2026-12-11T14:03:09.000Z' };
  assert.equal(linhaDoPedido(p), '✗ #7 P-1 · cenarios · erro (tentativa 2) · Jira 401 · 14:03:09');
});
