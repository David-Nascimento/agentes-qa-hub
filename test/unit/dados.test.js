// Banco do escritório (ADR 0026): migrações, fila, pontos de controle, eventos e trava.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { abrirBanco, migrar, MIGRACOES } from '../../src/dados/banco.js';

const novo = () => abrirBanco(':memory:');

test('migrações: rodam uma vez, guardam a versão e recusam banco mais novo que o código', () => {
  const db = new DatabaseSync(':memory:');
  assert.equal(migrar(db), MIGRACOES.length);
  assert.equal(migrar(db), MIGRACOES.length); // de novo: nada muda
  assert.equal(db.prepare('PRAGMA user_version').get().user_version, MIGRACOES.length);
  db.exec(`PRAGMA user_version = ${MIGRACOES.length + 1}`);
  assert.throws(() => migrar(db), /mais nova que este código/);
});

test('fila: pedido igual não repete, prioridade vem antes, a mesma story não roda duas vezes ao mesmo tempo', () => {
  const { fila } = novo();
  const a = fila.enfileirar({ story: 'P-1', tarefas: ['cenarios'] });
  assert.equal(a.novo, true);
  assert.equal(fila.enfileirar({ story: 'P-1', tarefas: ['cenarios'] }).novo, false, 'mesmo pedido ainda na fila');
  assert.equal(fila.enfileirar({ story: 'P-1', tarefas: ['cenarios'], repetir: true }).novo, true, '--repetir');
  fila.enfileirar({ story: 'P-2', prioridade: 10 });
  assert.equal(fila.pegar('t1').story, 'P-2', 'prioridade alta primeiro');
  assert.equal(fila.pegar('t1').story, 'P-1');
  assert.equal(fila.pegar('t1'), undefined, 'o outro pedido da P-1 espera a primeira terminar');
  assert.deepEqual(fila.contagem(), { aguardando: 1, rodando: 2 });
});

test('fila: transições (feito, erro, cancelar só antes de começar, retomar) e órfãos voltam para a fila', () => {
  const { fila } = novo();
  const p1 = fila.enfileirar({ story: 'P-1' }).pedido;
  const p2 = fila.enfileirar({ story: 'P-2' }).pedido;
  const p3 = fila.enfileirar({ story: 'P-3' }).pedido;
  assert.equal(fila.cancelar(p3.id), true);
  assert.equal(fila.pegar('t').id, p1.id);
  assert.equal(fila.cancelar(p1.id), false, 'rodando não cancela');
  assert.equal(fila.concluir(p1.id, '3 ok'), true);
  assert.equal(fila.pegar('t').id, p2.id);
  assert.equal(fila.falhar(p2.id, 'Jenkins 401'), true);
  assert.equal(fila.ver(p2.id).erro, 'Jenkins 401');
  assert.equal(fila.retomar(p2.id), true);
  assert.equal(fila.pegar('t').tentativas, 2, 'segunda tentativa');
  // o escritório caiu com a P-2 rodando: ela volta para a fila
  assert.deepEqual(fila.recuperarOrfaos().orfaos.map(o => o.story), ['P-2']);
  assert.equal(fila.ver(p2.id).estado, 'aguardando');
  assert.deepEqual(fila.listar().map(p => p.estado), ['aguardando', 'cancelado', 'feito']);
  // caiu de novo com a P-2 (3ª tentativa): o pedido que derruba o escritório vira erro, sem laço de quedas
  assert.equal(fila.pegar('t').tentativas, 3);
  const r = fila.recuperarOrfaos();
  assert.deepEqual(r.orfaos, []);
  assert.deepEqual(r.desistidos.map(o => [o.story, o.tentativas]), [['P-2', 3]]);
  assert.equal(fila.ver(p2.id).estado, 'erro');
  assert.match(fila.ver(p2.id).erro, /parou no meio 3 vezes.*retomar/);
});

test('trava: assumir só troca o dono quando ele é o esperado', () => {
  const { trava } = novo();
  assert.equal(trava.pegar('maquina:111'), true);
  assert.equal(trava.pegar('maquina:222'), false, 'o outro está vivo há menos de 30 s');
  assert.equal(trava.assumir('maquina:222', 'maquina:999'), false, 'dono errado: não assume');
  assert.equal(trava.assumir('maquina:222', 'maquina:111'), true);
  assert.equal(trava.situacao().dono, 'maquina:222');
});

test('pontos de controle: por pedido e por nome, a interface do Zeus só lê e grava', () => {
  const { fila, pontos } = novo();
  const p = fila.enfileirar({ story: 'P-1' }).pedido;
  const r = pontos.doPedido(p.id);
  assert.equal(r.ler('casos'), null);
  r.gravar('casos', { criadas: { a: 'P-T1' } });
  r.gravar('casos', { criadas: { a: 'P-T1', b: 'P-T2' } }); // regravar substitui
  assert.deepEqual(r.ler('casos'), { criadas: { a: 'P-T1', b: 'P-T2' } });
  assert.deepEqual(pontos.listar(p.id).map(x => x.nome), ['casos']);
  assert.equal(pontos.doPedido(p.id + 1).ler('casos'), null, 'outro pedido não vê');
});

test('eventos: barramento em ordem, retomada pelo id e limpeza dos antigos', () => {
  const { eventos } = novo();
  eventos.gravar({ ts: '2026-01-01T00:00:00Z', tipo: 'log', story: 'P-1', msg: 'velho' });
  const id = eventos.gravar({ ts: new Date().toISOString(), tipo: 'etapa', story: 'P-2', etapa: 1 });
  eventos.gravar({ ts: new Date().toISOString(), tipo: 'etapa', story: 'P-2', etapa: 2 });
  const d = eventos.desde(id);
  assert.equal(d.linhas.length, 1);
  assert.equal(JSON.parse(d.linhas[0]).etapa, 2);
  assert.equal(eventos.ultimos(2).linhas.length, 2);
  assert.equal(eventos.limparAntigos(30), 1);
  assert.equal(eventos.total().n, 2);
});

test('trava: um escritório por banco; sem sinal por 30 s, outro assume', () => {
  const { trava } = novo();
  const t0 = Date.now();
  assert.equal(trava.pegar('a', t0), true);
  assert.equal(trava.pegar('b', t0), false);
  assert.equal(trava.pegar('a', t0 + 1000), true, 'renova');
  assert.equal(trava.situacao(t0 + 1000).dono, 'a');
  assert.equal(trava.pegar('b', Date.now() + 60_000), true, 'o "a" sumiu há mais de 30 s');
  trava.soltar('b');
  assert.equal(trava.situacao().aberto, false);
});

test('dois processos no mesmo arquivo: cada pedido sai para um só', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'agentes-banco-'));
  try {
    const arq = join(pasta, 'agentes.db');
    const a = abrirBanco(arq), b = abrirBanco(arq);
    for (let i = 1; i <= 20; i++) a.fila.enfileirar({ story: `P-${i}` });
    const pegos = [];
    for (let i = 0; i < 12; i++) { const x = a.fila.pegar('a'); const y = b.fila.pegar('b'); if (x) pegos.push(x.id); if (y) pegos.push(y.id); }
    assert.equal(pegos.length, 20);
    assert.equal(new Set(pegos).size, 20, 'nenhum pedido pego duas vezes');
    a.fechar(); b.fechar();
  } finally { await rm(pasta, { recursive: true, force: true }); }
});

test('incidentes (migração 2): banco da versão 1 sobe para a 2; abrir, orientar e fechar uma vez só', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(MIGRACOES[0]);
  db.exec('PRAGMA user_version = 1'); // um banco da 0.26.0
  assert.equal(migrar(db), MIGRACOES.length);
  assert.ok(db.prepare("SELECT name FROM sqlite_master WHERE name = 'incidentes'").get());
  const b = novo();
  const i = b.incidentes.abrir({ story: 'PROJ-1', etapa: 4, agente: 'Hefesto', categoria: '', ambiente: true, job: 'karate', msg: '401' });
  assert.equal(i.ambiente, true);
  b.incidentes.orientar({ id: i.id, acao: 'renove o token', categoria: 'acesso', ambiente: true });
  assert.equal(b.incidentes.abertos()[0].acao, 'renove o token');
  assert.deepEqual(b.incidentes.fechar([i.id], 'PROJ-2 passou da etapa 4'), [i.id]);
  assert.deepEqual(b.incidentes.fechar([i.id], 'de novo'), [], 'outro processo já fechou: não fecha duas vezes');
  assert.equal(b.incidentes.ver(i.id).via, 'PROJ-2 passou da etapa 4');
  assert.equal(b.incidentes.abertos().length, 0);
});
