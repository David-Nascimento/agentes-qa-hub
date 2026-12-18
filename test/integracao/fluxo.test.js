// Ponta a ponta contra o mock: Zeus → Hermes → Atena → Hefesto → Hermes.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig, exigirHttps } from '../../src/core/config.js';
import { executarFluxo, casarResultados, execucaoComFalha } from '../../src/agentes/zeus.js';
import { criarHermes } from '../../src/agentes/hermes.js';
import { adicionarDestino } from '../../src/core/eventos.js';
import { criarHefesto, caminhoJob, motivo, resultadoDoJenkins, resultadoGeral } from '../../src/agentes/hefesto.js';

let mock, porta, pasta;
const cfgPara = extra =>
  carregarConfig({
    JIRA_URL: `http://127.0.0.1:${porta}`,
    JIRA_TOKEN: 'segredo-jira-123',
    JIRA_PROJECT: 'PROJ',
    ZEPHYR_CYCLE: 'PROJ-C1',
    JENKINS_URL: `http://127.0.0.1:${porta}`,
    JENKINS_USER: 'admin',
    JENKINS_TOKEN: 'segredo-jenkins-456',
    JENKINS_JOB: 'qa/karate-api-framework',
    POLL_MS: '10',
    ...extra,
  });

before(async () => {
  mock = criarMock({ falhar: 'bloque' });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  porta = mock.servidor.address().port;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-'));
});
after(async () => {
  mock.servidor.close();
  await rm(pasta, { recursive: true, force: true });
});

test('resultado geral: sem testes ou com testes pendentes nunca é sucesso', () => {
  assert.equal(resultadoGeral([]), 'FAILURE');
  assert.equal(resultadoGeral([{ status: 'pass' }]), 'SUCCESS');
  assert.equal(resultadoGeral([{ status: 'pass' }, { status: 'skip' }]), 'UNSTABLE');
  assert.equal(resultadoGeral([{ status: 'pass' }, { status: 'blocked' }]), 'UNSTABLE');
  assert.equal(resultadoGeral([{ status: 'fail' }]), 'UNSTABLE');
  assert.equal(resultadoGeral([], false), 'FAILURE');
  // saiu com erro por causa de teste reprovado: amarelo; com erro e nenhum reprovado: esteira quebrada (ADR 0034)
  assert.equal(resultadoGeral([{ status: 'pass' }, { status: 'fail' }], false), 'UNSTABLE');
  assert.equal(resultadoGeral([{ status: 'pass' }], false), 'FAILURE');
  assert.equal(resultadoGeral([{ status: 'skip' }], false), 'FAILURE');
});

test('Jenkins: o resultado do build conferido pelos casos publicados (ADR 0034)', () => {
  const ok = [{ status: 'pass' }], reprovado = [{ status: 'pass' }, { status: 'fail' }], pulado = [{ status: 'pass' }, { status: 'skip' }];
  assert.equal(resultadoDoJenkins('SUCCESS', ok), 'SUCCESS');
  assert.equal(resultadoDoJenkins('SUCCESS', []), 'FAILURE', 'SUCCESS sem relatório de testes não aprova');
  assert.equal(resultadoDoJenkins('SUCCESS', pulado), 'UNSTABLE');
  assert.equal(resultadoDoJenkins('UNSTABLE', reprovado), 'UNSTABLE');
  assert.equal(resultadoDoJenkins('UNSTABLE', []), 'FAILURE', 'UNSTABLE sem testes: nada prova o que rodou');
  assert.equal(resultadoDoJenkins('FAILURE', reprovado), 'UNSTABLE', 'o job falhou só porque um teste reprovou');
  assert.equal(resultadoDoJenkins('FAILURE', ok), 'FAILURE', 'falhou sem teste reprovado: a esteira quebrou');
  assert.equal(resultadoDoJenkins('FAILURE', []), 'FAILURE');
  assert.equal(resultadoDoJenkins('ABORTED', reprovado), 'ABORTED');
  assert.equal(resultadoDoJenkins(null, ok), null);
});

test('Hermes interrompe a criação quando não consegue verificar duplicidade no Zephyr', async () => {
  const anterior = porta;
  const instavel = criarMock({ instavel: { 'GET /rest/atm/1.0/testcase/search': 10 } });
  await new Promise(ok => instavel.servidor.listen(0, '127.0.0.1', ok));
  porta = instavel.servidor.address().port;
  try {
    const hermes = criarHermes(cfgPara());
    await assert.rejects(
      hermes.criarCasos([{ id: 'P-1-CA01', nome: 'Login', passos: ['Dado usuario'] }], 'PROJ-101', { conferirAntes: true }),
    );
    assert.equal(instavel.estado().casos.length, 0);
  } finally {
    porta = anterior;
    await new Promise(ok => instavel.servidor.close(ok));
  }
});

test('rodar a mesma story de novo, sem o .feature revisado, reaproveita os casos e não duplica no Zephyr (ADR 0033)', async () => {
  mock.reset();
  const saida = await mkdtemp(join(tmpdir(), 'agentes-dup-'));
  await executarFluxo(cfgPara(), 'PROJ-101', { saida });
  const r2 = await executarFluxo(cfgPara(), 'PROJ-101', { saida });
  const e = mock.estado();
  assert.equal(e.casos.length, 4, 'os 4 casos da primeira rodada; nenhum novo');
  assert.equal(e.resultados.length, 8, 'os resultados das duas rodadas vão para os mesmos casos');
  assert.deepEqual([...new Set(e.resultados.map(x => x.testCaseKey))].sort(), ['PROJ-T1', 'PROJ-T2', 'PROJ-T3', 'PROJ-T4']);
  assert.deepEqual(r2.totais, { pass: 3, fail: 1, skip: 0, blocked: 0 });
  const pacote = JSON.parse(await readFile(join(saida, 'PROJ-101', 'casos.json'), 'utf8'));
  assert.ok(pacote.casos.every(c => c.chave && !c.novo), 'na segunda rodada nenhum caso é novo');
  // com HERMES_CONFERIR=false, o comportamento antigo: cria sem procurar
  await executarFluxo(cfgPara({ HERMES_CONFERIR: 'false' }), 'PROJ-101', { saida });
  assert.equal(mock.estado().casos.length, 8);
  await rm(saida, { recursive: true, force: true });
});

test('retomada com build já disparado: o Hefesto acompanha o build em curso e não dispara outro (ADR 0033)', async () => {
  mock.reset();
  const saida = await mkdtemp(join(tmpdir(), 'agentes-ret-'));
  await executarFluxo(cfgPara({ JENKINS_JOB: 'karate-api-tests' }), 'PROJ-101', { saida }); // o build que "estava rodando"
  const antes = mock.estado().builds.filter(b => b.job === 'karate-api-tests').map(b => b.numero);
  assert.equal(antes.length, 1);
  const gravados = {};
  const retomada = { ler: n => (n === 'build_em_curso:-' ? { job: 'karate-api-tests', numero: antes.at(-1) } : null), gravar: (n, d) => { gravados[n] = d; } };
  const r = await executarFluxo(cfgPara({ JENKINS_JOB: 'karate-api-tests' }), 'PROJ-101', { saida, retomada, retomando: true });
  const depois = mock.estado().builds.filter(b => b.job === 'karate-api-tests').map(b => b.numero);
  assert.deepEqual(depois, antes, 'nenhum build novo no Jenkins');
  assert.equal(r.build.numero, antes.at(-1));
  // sem build anterior, o número do disparado vai para o ponto de controle assim que sai da fila
  const r2 = await executarFluxo(cfgPara({ JENKINS_JOB: 'karate-api-tests' }), 'PROJ-101', { saida, retomada: { ler: () => null, gravar: (n, d) => { gravados[n] = d; } } });
  assert.deepEqual(gravados['build_em_curso:-'], { job: 'karate-api-tests', numero: r2.build.numero });
  await rm(saida, { recursive: true, force: true });
});

test('etapa que falha sai da supervisão (a escalada da Têmis fecha a etapa): o prazo não dispara depois do fim', async () => {
  mock.reset();
  const eventos = [];
  const tirar = adicionarDestino(e => eventos.push(e));
  try {
    await assert.rejects(executarFluxo(cfgPara({ TEMIS_PRAZOS: '1=0.05' }), 'PROJ-999', { saida: pasta }));
    await new Promise(r => setTimeout(r, 200));
    assert.equal(eventos.filter(e => e.tipo === 'prazo').length, 0);
  } finally {
    tirar();
  }
});

test('fluxo completo: cria casos, executa e grava resultados no ciclo', async () => {
  mock.reset();
  const r = await executarFluxo(cfgPara(), 'PROJ-101', { saida: pasta });
  const e = mock.estado();

  assert.equal(e.casos.length, 4);
  assert.deepEqual(e.casos.map(c => c.key), ['PROJ-T1', 'PROJ-T2', 'PROJ-T3', 'PROJ-T4']);
  assert.deepEqual(e.casos[0].issueLinks, ['PROJ-101']);
  assert.equal(e.builds[0].job, 'qa/karate-api-framework');

  assert.deepEqual(r.totais, { pass: 3, fail: 1, skip: 0, blocked: 0 });
  assert.equal(e.resultados.length, 4);
  assert.ok(e.resultados.every(x => x.ciclo === 'PROJ-C1'));
  assert.equal(e.resultados.find(x => x.testCaseKey === 'PROJ-T3').status, 'Fail');

  const feature = await readFile(join(pasta, 'PROJ-101', 'PROJ-101.feature'), 'utf8');
  assert.match(feature, /@PROJ-T3 @PROJ-101-CA03/);
  const resumo = await readFile(join(pasta, 'PROJ-101', 'resumo.md'), 'utf8');
  assert.match(resumo, /3 ok · 1 falha/);
  // pacote para o QA Automation Kit: critérios avaliados e a tag de cada caso
  const pacote = JSON.parse(await readFile(join(pasta, 'PROJ-101', 'story.json'), 'utf8'));
  assert.equal(pacote.story, 'PROJ-101');
  assert.equal(pacote.criterios.length, 4);
  assert.ok(pacote.criterios.every(c => ['ok', 'atencao', 'vago'].includes(c.nota)));
  const casos = JSON.parse(await readFile(join(pasta, 'PROJ-101', 'casos.json'), 'utf8'));
  assert.deepEqual(casos.casos.map(c => c.tag), ['@PROJ-T1', '@PROJ-T2', '@PROJ-T3', '@PROJ-T4']);
  assert.equal(casos.simulado, false);
  for (const s of ['segredo-jira-123', 'segredo-jenkins-456']) {
    assert.ok(!resumo.includes(s) && !JSON.stringify(r).includes(s), 'segredo vazou no relatório');
  }
});

test('dry-run não cria nada nem dispara build', async () => {
  mock.reset();
  const r = await executarFluxo(cfgPara({ DRY_RUN: 'true' }), 'PROJ-101', { saida: pasta });
  const e = mock.estado();
  assert.equal(e.casos.length + e.builds.length + e.resultados.length, 0);
  assert.equal(r.build, null);
  // chave simulada nunca vira tag de teste
  const casos = JSON.parse(await readFile(join(pasta, 'PROJ-101', 'casos.json'), 'utf8'));
  assert.equal(casos.simulado, true);
  assert.ok(casos.casos.every(c => c.tag === null && c.chave === null));
});

test('story sem critérios de aceite para o fluxo com erro claro', async () => {
  mock.reset();
  await assert.rejects(executarFluxo(cfgPara(), 'PROJ-999', { saida: pasta }), /HTTP 404/);
});

test('Hefesto envia parâmetros pelo buildWithParameters', async () => {
  mock.reset();
  await criarHefesto(cfgPara()).executar('karate', { AMBIENTE: 'hml' });
  assert.deepEqual(mock.estado().builds[0].params, { AMBIENTE: 'hml' });
});

test('JENKINS_PARAMS vira padrão e o --param vence', async () => {
  mock.reset();
  const cfg = cfgPara({ JENKINS_PARAMS: 'AMBIENTE=des; TAGS=@smoke,@login ;THREADS=2' });
  await criarHefesto(cfg).executar('karate', { AMBIENTE: 'hml' });
  assert.deepEqual(mock.estado().builds[0].params, { AMBIENTE: 'hml', TAGS: '@smoke,@login', THREADS: '2' });
});

test('Jenkins com senha: pega o crumb (com o cookie da sessão) e dispara', async () => {
  const m2 = criarMock({ exigirCrumb: true });
  await new Promise(ok => m2.servidor.listen(0, '127.0.0.1', ok));
  try {
    const p2 = m2.servidor.address().port;
    const cfg = carregarConfig({ JENKINS_URL: `http://127.0.0.1:${p2}`, JENKINS_USER: 'admin', JENKINS_TOKEN: 'senha', POLL_MS: '10' });
    const r = await criarHefesto(cfg).executar('karate');
    assert.equal(r.numero, 1);
    assert.equal(m2.estado().builds.length, 1);
  } finally {
    m2.servidor.close();
  }
});

test('lista os jobs, inclusive dentro de pastas', async () => {
  const jobs = await criarHefesto(cfgPara()).listarJobs();
  // os fixos do mock, mais os jobs que já ganharam build em outros testes
  assert.deepEqual(jobs.map(j => j.job).filter(j => ['karate-api-framework', 'qa/ruby-e2e'].includes(j)), ['karate-api-framework', 'qa/ruby-e2e']);
  assert.equal(jobs[0].tipo, 'WorkflowJob');
});

test('casa resultado pela chave no nome ou pelo nome do cenário', () => {
  const cen = [
    { id: 'A', nome: 'Primeiro' },
    { id: 'B', nome: 'Segundo' },
    { id: 'C', nome: 'Terceiro' },
  ];
  const r = casarResultados(cen, { A: 'P-T1', B: 'P-T2', C: 'P-T3' }, [
    { nome: 'P-T1 Primeiro', status: 'pass', duracao: 1 },
    { nome: 'segundo', status: 'fail', duracao: 2 },
    { nome: 'P-T10 Outro', status: 'fail', duracao: 1 },
  ]);
  assert.deepEqual(r.map(x => x.status), ['pass', 'fail', 'skip']);
});

test('token não trafega em http fora da máquina local', () => {
  assert.throws(() => exigirHttps('JIRA_URL', 'http://jira.empresa.com'), /https/);
  assert.doesNotThrow(() => exigirHttps('JIRA_URL', 'https://jira.empresa.com'));
  assert.doesNotThrow(() => exigirHttps('JENKINS_URL', 'http://localhost:8080'));
});

test('motivo da falha vem do stack trace do Karate', () => {
  const m = motivo({
    errorDetails: '>> classpath:features/auth/login.feature:10',
    errorStackTrace: 'com.intuit.karate.KarateException: \n>> classpath:features/auth/login.feature:10\njava.net.UnknownHostException: serverest.dev\n\tat com.x.Y.z(Y.java:1)',
  });
  assert.match(m, /UnknownHostException: serverest\.dev/);
  assert.match(m, /login\.feature:10/);
});

test('caminho de job em pasta', () => {
  assert.equal(caminhoJob('qa/karate api'), '/job/qa/job/karate%20api');
});

test('motivo prefere a exceção com mensagem à linha de código', () => {
  const m = motivo({
    errorDetails: '>> classpath:features/auth/login.feature:10',
    errorStackTrace: "js failed:\n>>>>\n12:   karate.configure('connectTimeout', cfg.connectTimeout);\n<<<<\norg.graalvm.polyglot.PolyglotException: TypeError: Cannot read property 'connectTimeout' of undefined\n\tat x",
  });
  assert.match(m, /^org\.graalvm\.polyglot\.PolyglotException: TypeError: Cannot read property 'connectTimeout' of undefined/);
});

test('cenário já existente no Karate casa pelo nome, sem acento nem caixa', () => {
  const r = casarResultados(
    [{ id: 'A', nome: 'Cadastrar usuário com dados válidos' }],
    { A: 'PROJ-T9' },
    [
      { nome: 'emailsSaoUnicos', status: 'pass', duracao: 0.1 },
      { nome: 'cadastrar  usuario com dados validos', status: 'pass', duracao: 0.59 },
    ]
  );
  assert.equal(r[0].status, 'pass');
  assert.equal(r[0].duracao, 0.59);
});

test('sem conexão: o erro diz para onde tentou ir; localhost pede o serviço local (8089 lembra do mock)', async () => {
  const { criarCliente } = await import('../../src/core/http.js');
  const { orientar } = await import('../../src/core/erros.js');
  const req = criarCliente('Jira', 'http://127.0.0.1:59999', {}, carregarConfig({}), { tentativas: 1 });
  await assert.rejects(req('/rest/api/2/issue/PROJ-1'), e => {
    assert.match(e.message, /Jira: sem conexão com http:\/\/127\.0\.0\.1:59999 \(ECONNREFUSED\)/);
    assert.match(orientar(e).acao, /Nada respondeu em localhost:59999: ligue o Jira local ou confira a porta no JIRA_URL/);
    assert.equal(orientar(e).categoria, 'instabilidade');
    assert.ok(!e.message.includes('/rest/api'));
    return true;
  });
  const { orientar: o } = await import('../../src/core/erros.js');
  assert.match(o(Object.assign(new Error('Jira: sem conexão com http://localhost:8089 (ECONNREFUSED)'), { falhaRede: 'recusada' })).acao, /npm run mock/);
});

test('erro no fluxo diz só a etapa que falhou e o agente', async () => {
  await assert.rejects(executarFluxo(cfgPara(), 'PROJ-999', { saida: pasta }), e => {
    assert.equal(e.name, 'ErroEtapa');
    assert.equal(e.etapa, 1);
    assert.equal(e.agente, 'Hermes');
    assert.match(e.texto, /^✗ Etapa 1\/5 · Hermes · ler a story PROJ-999 no Jira\n {2}Jira: não encontrado \(HTTP 404\) · Issue PROJ-999 não existe\n {2}→ A story PROJ-999 não existe/);
    assert.equal(e.categoria, 'configuracao');
    return true;
  });
});

test('antes de começar: falta no .env para tudo, sem ler nem criar nada', async () => {
  const antes = mock.estado();
  await assert.rejects(executarFluxo(cfgPara({ ZEPHYR_CYCLE: '', JENKINS_JOB: '' }), 'PROJ-101', { saida: pasta, feature: 'nao/existe.feature' }), e => {
    assert.equal(e.agente, 'Têmis');
    assert.match(e.texto, /^✗ Têmis · conferir o \.env antes de começar\n {2}Falta configurar: JENKINS_JOB vazio.*; ZEPHYR_CYCLE vazio.*; o arquivo nao\/existe\.feature não existe\n {2}→ Ajuste o \.env/);
    assert.equal(e.categoria, 'configuracao');
    return true;
  });
  const depois = mock.estado();
  assert.equal(depois.casos.length + depois.builds.length, antes.casos.length + antes.builds.length);
});

test('ZEPHYR_CYCLE=auto: grava no ciclo que o job imprimiu e, com tudo SUCCESS, liga o ciclo à story', async () => {
  const mock = criarMock({ falhar: 'nenhum-cenario-tem-isso' });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${mock.servidor.address().port}`;
  const pasta = await mkdtemp(join(tmpdir(), 'agentes-ciclo-auto-'));
  try {
    const r = await executarFluxo(carregarConfig({ JIRA_URL: base, JIRA_TOKEN: 't', ZEPHYR_CYCLE: 'auto', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't', JENKINS_JOB: 'parametrizado-karate', POLL_MS: '10' }), 'PROJ-101', { saida: pasta });
    assert.equal(r.ciclo, 'PROJ-C7');               // lido do "[TEST_CYCLE] [PROJ-C7]" do console
    assert.equal(r.build.resultado, 'SUCCESS');      // o job com parâmetros rodou pelo buildWithParameters
    assert.equal(r.cicloVinculado, 'PROJ-C7');
    assert.ok(r.gravados > 0);
    const ciclo = await (await fetch(`${base}/rest/atm/1.0/testrun/PROJ-C7`, { headers: { Authorization: 'Bearer t' } })).json();
    assert.equal(ciclo.issueKey, 'PROJ-101');
  } finally {
    mock.servidor.close();
    await rm(pasta, { recursive: true, force: true });
  }
});

test('Hefesto: JENKINS_JOB que é pasta roda o job de dentro (não dispara a pasta)', async () => {
  const mock = criarMock();
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${mock.servidor.address().port}`;
  try {
    const b = await criarHefesto(carregarConfig({ JIRA_URL: base, JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't', POLL_MS: '10' })).executar('qa', {});
    assert.equal(b.job, 'qa/ruby-e2e');
    assert.ok(b.casos.length >= 0 && b.numero > 0);
  } finally {
    mock.servidor.close();
  }
});

test('tempo zero (ADR 0042): o caso que "passa" em 1 ms segura a aprovação e o comentário no Zephyr avisa', async () => {
  const mock = criarMock({ falhar: 'nenhum-cenario-tem-isso', rapido: 'página inicial' });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${mock.servidor.address().port}`;
  const pasta = await mkdtemp(join(tmpdir(), 'agentes-tempo-zero-'));
  try {
    const r = await executarFluxo(carregarConfig({ JIRA_URL: base, JIRA_TOKEN: 't', ZEPHYR_CYCLE: 'PROJ-C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't', JENKINS_JOB: 'karate', POLL_MS: '10' }), 'PROJ-101', { saida: pasta });
    assert.equal(r.build.resultado, 'SUCCESS');
    assert.equal(r.cenariosSuspeitos, 1);
    assert.match(r.suspeitos[0], /página inicial/i);
    const comentarios = mock.estado().resultados.map(x => x.comment || '');
    assert.ok(comentarios.some(c => /suspeito: aprovado em menos de 5 ms/.test(c)));
    assert.equal(execucaoComFalha(r), true);
  } finally {
    mock.servidor.close();
    await rm(pasta, { recursive: true, force: true });
  }
});
