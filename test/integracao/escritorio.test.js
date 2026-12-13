// Degrau 1 (ADR 0026): escritório com fila, retomada por etapa e barramento de eventos no banco.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, readFile, writeFile } from 'node:fs/promises';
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
import { criarVigiaDeIncidentes } from '../../src/agentes/temis.js';
import { criarHermes } from '../../src/agentes/hermes.js';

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
  // sem job do Jenkins e sem ciclo (ex.: Jira Cloud de testes, só o Jira): "cenarios" roda mesmo assim
  const soJira = carregarConfig(env({ JENKINS_JOB: '', ZEPHYR_CYCLE: '', DRY_RUN: 'false' }));
  const sj = await executarFluxo(soJira, 'PROJ-101', { saida: pasta, ate: 'cenarios' });
  assert.equal(sj.parcial, 'cenarios');
  await assert.rejects(executarFluxo(soJira, 'PROJ-101', { saida: pasta, ate: 'executar' }), /JENKINS_JOB vazio/);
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
  assert.deepEqual([...ponto.m.keys()], ['cenarios', 'casos_parcial', 'casos', 'build_em_curso:-', 'execucao', 'talos', 'triagem', 'gravados']);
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

test('incidentes no back (ADR 0028): a Têmis grava no banco; o painel recebe o retrato dos abertos ao conectar', async () => {
  const arq = join(pasta, 'incidentes.db');
  const banco = abrirBanco(arq);
  const cfg = carregarConfig(env());
  const tirar = [adicionarDestino(e => banco.eventos.gravar(e)), adicionarDestino(criarVigiaDeIncidentes(cfg, banco.incidentes))];
  try {
    emitir(cfg, { agente: 'Hefesto', tipo: 'erro', story: 'PROJ-1', etapa: 4, categoria: 'acesso', job: 'karate', msg: 'Jenkins 401' });
    emitir(cfg, { agente: 'Hermes', tipo: 'erro', story: 'PROJ-2', etapa: 3, categoria: 'dados', msg: 'Zephyr recusou' });
    emitir(cfg, { agente: 'Zeus', tipo: 'etapa', story: 'PROJ-3', etapa: 5 });
    const tipos = banco.eventos.ultimos(20).linhas.map(l => JSON.parse(l).tipo);
    assert.deepEqual(tipos, ['erro', 'incidente_aberto', 'erro', 'incidente_aberto', 'etapa', 'incidente_resolvido'], 'a decisão vem logo depois do evento que a causou');
    assert.deepEqual(banco.incidentes.abertos().map(i => i.story), ['PROJ-2']);
    const painel = criarPainel({ banco: arq, arquivo: join(pasta, 'nao-existe.jsonl'), porta: 0, intervaloMs: 30 });
    const porta = await painel.iniciar();
    try {
      setTimeout(() => banco.eventos.gravar({ agente: 'Zeus', tipo: 'fluxo_fim', story: 'PROJ-9' }), 80);
      const sse = await get(porta, '/eventos');
      const retrato = JSON.parse(sse.corpo.match(/event: incidentes\ndata: (.*)\n/)[1]);
      assert.deepEqual(retrato.map(i => [i.tipo, i.story, i.etapa, i.ambiente]), [['incidente_aberto', 'PROJ-2', 3, false]]);
    } finally { await painel.parar(); }
  } finally { tirar.forEach(f => f()); banco.fechar(); }
});

test('retomada no Zephyr: cada caso criado vai para o ponto na hora e, se a queda foi no meio, o Hermes acha o que já existe', async () => {
  mock.reset();
  const cfg = carregarConfig(env());
  const hermes = criarHermes(cfg);
  const cenarios = [
    { id: 'PROJ-101-CA01', nome: 'Login válido', criterio: 'a', passos: ['Dado x'] },
    { id: 'PROJ-101-CA02', nome: 'Senha errada', criterio: 'b', passos: ['Dado y'] },
    { id: 'PROJ-101-CA03', nome: 'Conta bloqueada', criterio: 'c', passos: ['Dado z'] },
  ];
  // primeira tentativa cai depois de criar o 2º caso no Zephyr, antes de anotar no ponto de controle
  const anotados = {};
  let n = 0;
  await assert.rejects(hermes.criarCasos(cenarios, 'PROJ-101', { aoCriar: (id, k) => { if (++n === 2) throw new Error('queda'); anotados[id] = k; } }), /queda/);
  assert.equal(mock.estado().casos.length, 2);
  assert.deepEqual(Object.keys(anotados), ['PROJ-101-CA01']);
  // retomada: o 1º vem do ponto, o 2º é achado no Zephyr, só o 3º é criado
  const r = await hermes.criarCasos(cenarios, 'PROJ-101', { jaCriadas: anotados, conferirAntes: true });
  assert.equal(mock.estado().casos.length, 3, 'nenhum caso repetido');
  assert.deepEqual(Object.values(r), mock.estado().casos.map(c => c.key));
  // sem retomada não procura (a criação normal continua com uma chamada por caso)
  mock.reset();
  await hermes.criarCasos(cenarios.slice(0, 1), 'PROJ-101', { conferirAntes: false });
  assert.equal(mock.estado().casos.length, 1);
});

test('Cairós (ADR 0032): a story que cai em "Pronto para Teste" vai para a fila com cenários; em "Em teste", com o fluxo inteiro e o .feature revisado', async () => {
  mock.reset();
  const banco = abrirBanco(join(pasta, 'quadro.db'));
  const vistos = [];
  const tirar = adicionarDestino(e => vistos.push(e));
  const mover = (story, status) => fetch(`${base}/__mover`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ story, status }) });
  try {
    const cfg = carregarConfig(env());
    const cairos = (await import('../../src/agentes/cairos.js')).criarCairos(cfg, { banco, saida: pasta });
    const c = await cairos.lerColunas();
    assert.deepEqual([c.pronto, c.emTeste, c.tipos], [['Pronto para Teste'], ['Em teste'], ['Story']]);
    // primeira olhada: a PROJ-103 já estava em teste → só registra
    const r1 = await cairos.rodada();
    assert.equal(r1.primeira, true);
    assert.deepEqual(r1.registrar.map(a => a.story), ['PROJ-103']);
    assert.equal(banco.fila.listar().length, 0);
    // a PROJ-101 cai em "Pronto para Teste": pedido só de cenários
    await mover('PROJ-101', 'Pronto para Teste');
    const r2 = await cairos.rodada();
    assert.deepEqual(r2.novos.map(n => [n.story, n.coluna, n.novo]), [['PROJ-101', 'pronto', true]]);
    const [p1] = banco.fila.listar();
    assert.deepEqual([p1.story, p1.tarefas, p1.opcoes.ate, p1.por], ['PROJ-101', ['cenarios'], 'cenarios', 'Cairós']);
    // nada mudou: não enfileira de novo
    assert.equal((await cairos.rodada()).novos.length, 0);
    // o QA revisou o .feature e a story foi para "Em teste": fluxo inteiro com o revisado
    await mkdir(join(pasta, 'PROJ-101'), { recursive: true });
    await writeFile(join(pasta, 'PROJ-101', 'PROJ-101.feature'), 'Funcionalidade: x\n');
    await mover('PROJ-101', 'Em teste');
    const r4 = await cairos.rodada();
    assert.deepEqual(r4.novos.map(n => [n.story, n.coluna]), [['PROJ-101', 'emTeste']]);
    const p2 = banco.fila.ver(r4.novos[0].pedido);
    assert.deepEqual([p2.tarefas, p2.opcoes.ate, p2.opcoes.feature], [['gravar'], 'gravar', join(pasta, 'PROJ-101', 'PROJ-101.feature')]);
    // voltou para desenvolvimento e depois para teste de novo: entra de novo
    await mover('PROJ-101', 'Em desenvolvimento');
    assert.deepEqual((await cairos.rodada()).sairam, ['PROJ-101']);
    assert.equal(banco.fila.pegar('teste').id, p1.id);
    banco.fila.concluir(p1.id, 'ok');
    await mover('PROJ-101', 'Pronto para Teste');
    assert.equal((await cairos.rodada()).novos[0].novo, true);
    const ev = vistos.filter(e => e.tipo === 'quadro');
    assert.match(ev[0].msg, /PROJ-101 caiu em "Pronto para Teste" → pedido #\d+ \(cenarios\)/);
    assert.ok(vistos.some(e => e.tipo === 'pedido' && e.agente === 'Héstia' && e.estado === 'aguardando'));
  } finally { tirar(); banco.fechar(); }
});

test('Cairós: coluna desconhecida e tarefa errada param com o que fazer', async () => {
  const banco = abrirBanco(join(pasta, 'quadro2.db'));
  try {
    const mod = await import('../../src/agentes/cairos.js');
    assert.throws(() => mod.criarCairos(carregarConfig(env({ QUADRO_TAREFAS_PRONTO: 'testar' })), { banco }), /Tarefa desconhecida: testar/);
    const semTipo = mod.criarCairos(carregarConfig(env({ QUADRO_TIPOS: 'Epic' })), { banco });
    await assert.rejects(semTipo.lerColunas(), e => /nenhum tipo de story/.test(e.message) && /Story, Bug/.test(e.acao));
  } finally { banco.fechar(); }
});

test('Jira Cloud: busca nova (/rest/api/2/search/jql) paginada por token; o Cairós vê o quadro igual (validação no Cloud)', async () => {
  mock.reset();
  const banco = abrirBanco(join(pasta, 'quadro-cloud.db'));
  try {
    const cfg = carregarConfig(env());
    const { criarClienteJira } = await import('../../src/integracoes/jira-zephyr.js');
    const cloud = criarClienteJira(cfg, { cloud: true });
    // uma por página: a paginação por nextPageToken traz todas, e a última página diz que acabou
    const jql = 'project = "PROJ" AND issuetype in ("Story") AND status in ("Em teste", "Em desenvolvimento") ORDER BY updated ASC';
    const vistas = [];
    let pagina = null;
    for (let i = 0; i < 10; i++) {
      const d = await cloud.buscarIssues(jql, ['summary', 'status'], 1, pagina);
      vistas.push(...d.issues.map(x => x.key));
      pagina = d.proxima;
      if (pagina == null) break;
    }
    const server = await criarClienteJira(cfg, { cloud: false }).buscarIssues(jql, ['summary', 'status'], 100);
    assert.deepEqual(vistas.sort(), server.issues.map(x => x.key).sort());
    assert.ok(vistas.length > 1, 'precisa de mais de uma página para testar o token');
    assert.equal(server.proxima, null);
    // o Cairós com o cliente do Cloud: mesma primeira olhada do Server
    const cairos = (await import('../../src/agentes/cairos.js')).criarCairos(cfg, { banco, saida: pasta, jira: cloud });
    const r = await cairos.rodada();
    assert.deepEqual(r.registrar.map(a => a.story), ['PROJ-103']);
    assert.ok(mock.estado().buscasCloud >= 1, 'usou a rota nova');
  } finally { banco.fechar(); }
});

test('ZEPHYR_URL: Jira num endereço e Zephyr noutro; casos e resultados vão para o Zephyr, a story vem do Jira', async () => {
  mock.reset();
  // um segundo mock só para o Zephyr: o primeiro (Jira e Jenkins) não pode receber nenhum caso
  const zephyr = criarMock();
  await new Promise(ok => zephyr.servidor.listen(0, '127.0.0.1', ok));
  const zbase = `http://127.0.0.1:${zephyr.servidor.address().port}`;
  try {
    const cfg = carregarConfig(env({ ZEPHYR_URL: zbase, ZEPHYR_TOKEN: 'fict-zephyr-123' }));
    const r = await executarFluxo(cfg, 'PROJ-101', { saida: pasta, ate: 'gravar' });
    const chaves = new Set(r.resultados.map(x => x.chave).filter(Boolean));
    assert.ok(chaves.size > 0);
    assert.equal(mock.estado().casos.length, 0, 'nada de caso no servidor do Jira');
    assert.equal(zephyr.estado().casos.length, chaves.size, 'os casos estão no Zephyr separado');
    assert.equal(zephyr.estado().resultados.length, r.resultados.length, 'os resultados também');
    assert.ok(mock.estado().builds.length > 0, 'o Jenkins continua o do JENKINS_URL');
  } finally { zephyr.servidor.close(); }
});
