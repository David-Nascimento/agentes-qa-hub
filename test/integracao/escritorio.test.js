// Degrau 1 (ADR 0026): escritório com fila, retomada por etapa e barramento de eventos no banco.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { adicionarDestino, emitir } from '../../src/core/eventos.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { criarHestia } from '../../src/agentes/hestia.js';
import { abrirBanco } from '../../src/dados/banco.js';
import { criarPainel } from '../../src/painel/servidor.js';

let mock, base, pasta;
before(async () => {
  mock = criarMock({});
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-escritorio-'));
});
after(async () => { mock.servidor.close(); await rm(pasta, { recursive: true, force: true }); });
const env = extra => ({
  JIRA_URL: base, JIRA_TOKEN: 't-123456', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't-654321',
  JENKINS_JOB: 'karate', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ...extra,
});
const memoria = () => { const m = new Map(); return { ler: n => (m.has(n) ? structuredClone(m.get(n)) : null), gravar: (n, d) => m.set(n, structuredClone(d)), m }; };
const esperar = async (cond, ms = 8000) => { const t0 = Date.now(); while (!cond()) { if (Date.now() - t0 > ms) throw new Error('tempo esgotado'); await new Promise(r => setTimeout(r, 25)); } };

test('tarefas: "cenarios" para antes do Zephyr; "casos" para antes do Jenkins; "executar" não grava no ciclo', async () => {
  mock.reset();
  const cfg = carregarConfig(env());
  const c = await executarFluxo(cfg, 'PROJ-101', { saida: pasta, ate: 'cenarios' });
  assert.equal(c.parcial, 'cenarios');
  assert.ok(c.cenarios > 0);
  assert.match(await readFile(join(pasta, 'PROJ-101', 'PROJ-101.feature'), 'utf8'), /Cenário:/);
  assert.equal(mock.estado().casos.length, 0, 'nada no Zephyr');
  const k = await executarFluxo(cfg, 'PROJ-101', { saida: pasta, ate: 'casos' });
  assert.equal(k.parcial, 'casos');
  assert.equal(mock.estado().casos.length, Object.keys(k.casos).length);
  assert.equal(mock.estado().builds.length, 0, 'sem build');
  const x = await executarFluxo(cfg, 'PROJ-101', { saida: pasta, ate: 'executar' });
  assert.equal(x.parcial, 'executar');
  assert.ok(x.totais.pass > 0);
  assert.equal(mock.estado().builds.length, 1);
  assert.equal(mock.estado().resultados.length, 0, 'nada gravado no ciclo');
  assert.match(await readFile(join(pasta, 'PROJ-101', 'resumo.md'), 'utf8'), /resultados não gravados no ciclo/);
});

test('retomada: o pedido cai no meio da gravação e, ao voltar, não cria caso, não roda build e não grava resultado de novo', async () => {
  mock.reset();
  const cfg = carregarConfig(env());
  const ponto = memoria();
  // o processo "morre" depois de gravar o primeiro resultado no ciclo
  let gravacoes = 0;
  const bomba = { ler: ponto.ler, gravar: (n, d) => { ponto.gravar(n, d); if (n === 'gravados' && ++gravacoes === 1) throw new Error('queda simulada'); } };
  await assert.rejects(executarFluxo(cfg, 'PROJ-101', { saida: pasta, retomada: bomba }), /queda simulada/);
  const antes = { casos: mock.estado().casos.length, builds: mock.estado().builds.length, resultados: mock.estado().resultados.length };
  assert.equal(antes.resultados, 1);
  assert.deepEqual([...ponto.m.keys()], ['cenarios', 'casos', 'execucao', 'triagem', 'gravados']);
  const r = await executarFluxo(cfg, 'PROJ-101', { saida: pasta, retomada: ponto });
  assert.equal(mock.estado().casos.length, antes.casos, 'nenhum caso novo');
  assert.equal(mock.estado().builds.length, antes.builds, 'nenhum build novo');
  const gravaveis = r.resultados.filter(x => x.chave).length;
  assert.equal(mock.estado().resultados.length, gravaveis, 'cada resultado gravado uma vez só');
});

test('Héstia: pega os pedidos da fila, respeita o limite, anota como terminou e grava os eventos no banco', async () => {
  mock.reset();
  const banco = abrirBanco(join(pasta, 'h1.db'));
  const tirar = adicionarDestino(e => banco.eventos.gravar(e));
  try {
    const cfg = carregarConfig(env());
    for (const [story, ate] of [['PROJ-101', 'cenarios'], ['PROJ-102', 'gravar'], ['PROJ-999', 'gravar']]) banco.fila.enfileirar({ story, tarefas: [ate], opcoes: { ate, saida: pasta } });
    const h = criarHestia(cfg, { banco, paralelo: 2, intervaloMs: 20, dono: 'teste-1' });
    h.iniciar();
    assert.throws(() => criarHestia(cfg, { banco, dono: 'teste-2' }).iniciar(), /Já há um escritório aberto/);
    await esperar(() => !banco.fila.listar().some(p => ['aguardando', 'rodando'].includes(p.estado)));
    await h.parar();
    const fim = Object.fromEntries(banco.fila.listar().map(p => [p.story, p]));
    assert.equal(fim['PROJ-101'].estado, 'feito');
    assert.match(fim['PROJ-101'].resumo, /cenário\(s\) prontos/);
    assert.equal(fim['PROJ-102'].estado, 'feito');
    assert.equal(fim['PROJ-999'].estado, 'erro', 'story que não existe vira erro e não para as outras');
    const ev = banco.eventos.ultimos(5000).linhas.map(l => JSON.parse(l));
    assert.ok(ev.some(e => e.tipo === 'pedido' && e.estado === 'rodando' && e.story === 'PROJ-102'));
    assert.ok(ev.some(e => e.tipo === 'fluxo_fim' && e.story === 'PROJ-102'));
    assert.ok(ev.filter(e => e.tipo === 'log' && e.agente !== 'Héstia').every(e => e.story), 'os logs do fluxo também saem com a story');
    assert.equal(banco.trava.situacao().aberto, false, 'trava solta ao fechar');
  } finally { tirar(); banco.fechar(); }
});

test('Héstia: pedido que estava rodando quando o escritório caiu volta para a fila e retoma do ponto de controle', async () => {
  mock.reset();
  const banco = abrirBanco(join(pasta, 'h2.db'));
  try {
    const cfg = carregarConfig(env());
    const p = banco.fila.enfileirar({ story: 'PROJ-101', opcoes: { saida: pasta } }).pedido;
    banco.fila.pegar('escritorio-que-caiu'); // ficou "rodando"
    // antes de cair, ele já tinha gerado os cenários e criado os casos no Zephyr
    await executarFluxo(cfg, 'PROJ-101', { saida: pasta, ate: 'casos', retomada: banco.pontos.doPedido(p.id) });
    const casosAntes = mock.estado().casos.length;
    assert.ok(casosAntes > 0);
    const h = criarHestia(cfg, { banco, intervaloMs: 20, dono: 'teste-3' });
    h.iniciar();
    await esperar(() => banco.fila.ver(p.id).estado !== 'aguardando' && banco.fila.ver(p.id).estado !== 'rodando');
    await h.parar();
    const fim = banco.fila.ver(p.id);
    assert.equal(fim.estado, 'feito', fim.erro);
    assert.equal(fim.tentativas, 2);
    assert.equal(mock.estado().casos.length, casosAntes, 'não criou os casos de novo: veio do ponto de controle');
    assert.ok(mock.estado().resultados.length > 0, 'terminou o fluxo: rodou e gravou');
  } finally { banco.fechar(); }
});

test('eventos: destino registrado recebe o evento já limpo (sem segredo), mesmo sem arquivo .jsonl', () => {
  const vistos = [];
  const tirar = adicionarDestino(e => vistos.push(e));
  try {
    emitir(carregarConfig(env({ JIRA_TOKEN: 'segredo-super-123' })), { tipo: 'log', agente: 'Hermes', msg: 'token segredo-super-123 usado' });
  } finally { tirar(); }
  assert.equal(vistos.length, 1);
  assert.doesNotMatch(JSON.stringify(vistos[0]), /segredo-super-123/);
  emitir(carregarConfig(env()), { tipo: 'log', msg: 'sem destino' });
  assert.equal(vistos.length, 1, 'destino removido');
});

const get = (porta, caminho) => new Promise((ok, erro) => {
  const req = request({ host: '127.0.0.1', port: porta, path: caminho, headers: { host: `localhost:${porta}` } }, res => {
    let corpo = '';
    res.on('data', d => { corpo += d; if (caminho === '/eventos' && corpo.includes('fluxo_fim')) { req.destroy(); ok({ status: res.statusCode, corpo, headers: res.headers }); } });
    res.on('end', () => ok({ status: res.statusCode, corpo, headers: res.headers }));
  });
  req.on('error', e => (e.code === 'ECONNRESET' ? null : erro(e)));
  req.end();
});

test('painel lendo o banco: histórico e eventos novos pelo SSE; a página vem de web/ e nada fora dela', async () => {
  const arq = join(pasta, 'painel.db');
  const banco = abrirBanco(arq);
  banco.eventos.gravar({ agente: 'Zeus', tipo: 'fluxo_inicio', story: 'PROJ-1' });
  const painel = criarPainel({ banco: arq, arquivo: join(pasta, 'nao-existe.jsonl'), porta: 0, intervaloMs: 30 });
  const porta = await painel.iniciar();
  try {
    assert.equal(painel.fonte, 'banco');
    setTimeout(() => banco.eventos.gravar({ agente: 'Zeus', tipo: 'fluxo_fim', story: 'PROJ-1', totais: { pass: 1 } }), 80);
    const sse = await get(porta, '/eventos');
    assert.match(sse.corpo, /event: historico\ndata: \[\{"agente":"Zeus","tipo":"fluxo_inicio","story":"PROJ-1"\}\]/);
    assert.match(sse.corpo, /data: \{"agente":"Zeus","tipo":"fluxo_fim"/);
    const pagina = await get(porta, '/');
    assert.match(pagina.corpo, /<script src="\/web\/js\/principal\.js"><\/script>/);
    assert.doesNotMatch(pagina.headers['content-security-policy'], /script-src[^;]*unsafe-inline/, 'sem script embutido');
    const js = await get(porta, '/web/js/estado.js');
    assert.equal(js.status, 200);
    assert.match(js.headers['content-type'], /javascript/);
    for (const fora of ['/web/../servidor.js', '/web/%2e%2e/servidor.js', '/web/js/nao-existe.js', '/web/leia.txt', '/servidor.js']) assert.equal((await get(porta, fora)).status, 404, fora);
  } finally {
    await painel.parar();
    banco.fechar();
  }
});
