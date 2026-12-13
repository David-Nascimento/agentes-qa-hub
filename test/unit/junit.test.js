// JUnit de cada ferramenta, ZIP do GitHub e regras puras do executor.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { lerJUnit, decodificar, passouDoTeto } from '../../src/core/junit.js';
import { criarZip, lerZip } from '../../src/core/zip.js';
import { arquivosJUnit, descreverExecutor, resultadoGeral } from '../../src/agentes/hefesto.js';
import { casarResultados } from '../../src/agentes/zeus.js';
import { conferirConfiguracao } from '../../src/agentes/temis.js';
import { carregarConfig } from '../../src/core/config.js';

const ler = nome => lerJUnit(readFileSync(new URL(`../fixtures/junit/${nome}.xml`, import.meta.url), 'utf8'));
const resumo = casos => casos.map(c => `${c.status}:${c.nome}`);

test('Playwright: describe no nome, skip e o motivo com Expected/Received', () => {
  const c = ler('playwright');
  assert.deepEqual(c.map(x => x.status), ['pass', 'fail', 'skip']);
  assert.equal(c[0].duracao, 1.42);
  assert.equal(c[1].erro, 'Error: expect(locator).toHaveText(expected) · Expected string: "E-mail ou senha inválidos" · Received string: "Erro inesperado"');
});

test('Cypress, RSpec, Karate, pytest e k6', () => {
  assert.deepEqual(resumo(ler('cypress')), ['pass:Pedido PROJ-T20 Finalizar pedido com cartão', 'fail:Pedido PROJ-T21 Cupom expirado']);
  const rspec = ler('rspec');
  assert.equal(rspec[0].duracao, 1.1);
  assert.equal(rspec[1].erro, 'expected: 0 got: 1 (compared using ==)'); // mensagem em várias linhas vira uma
  assert.match(ler('karate')[1].erro, /^status code was: 500, expected: 401.*\{"erro":"interno"\}$/);
  assert.deepEqual(ler('pytest').map(x => x.status), ['pass', 'fail', 'skip']); // <error> conta como falha
  assert.deepEqual(resumo(ler('k6')), ['fail:http_req_duration - p(95)<500', 'pass:http_req_failed - rate<0.01']);
});

test('app e web: Appium (WebdriverIO, TestNG/Surefire, pytest) e Selenium com JUnit 5', () => {
  const wdio = ler('appium-webdriverio');
  assert.deepEqual(wdio.map(x => x.status), ['pass', 'fail', 'pass']);
  assert.match(wdio[1].erro, /Expected: "E-mail ou senha inválidos" · Received: "Erro inesperado"$/);
  const testng = ler('appium-testng-surefire');
  assert.deepEqual(testng.map(x => x.status), ['pass', 'fail', 'fail']);
  assert.equal(testng[1].erro, 'expected [E-mail ou senha inválidos] but found [Erro inesperado]');
  assert.equal(testng[2].erro, 'NoSuchElementException: An element could not be located on the page using the given search parameters.');
  assert.match(ler('appium-pytest')[1].erro, /TimeoutException: Message: tela de bloqueio não apareceu em 10s/);
  assert.equal(ler('selenium-junit5')[1].erro, 'expected: <0> but was: <1>');
  // o resultado volta para o caso pela chave no nome do método (PROJ_T51_…)
  const r = casarResultados([{ id: 'a', nome: 'Mostra erro com senha errada' }, { id: 'b', nome: 'Bloqueia após 3 tentativas' }], { a: 'PROJ-T51', b: 'PROJ-T52' }, testng, 'app');
  assert.deepEqual(r.map(x => x.status), ['fail', 'fail']);
});

test('JUnit: entidades, CDATA, testcase sem fechar e arquivo que não é JUnit', () => {
  assert.equal(decodificar('a &lt;b&gt; &amp; &#233; &#x41; &quot;x&quot;'), 'a <b> & é A "x"');
  const c = lerJUnit('<testsuite><testcase name="A"><failure><![CDATA[x <y>\nAssertionError: deu ruim]]></failure><testcase name="B" time="0,5"/></testsuite>');
  assert.deepEqual(c.map(x => [x.nome, x.status, x.erro, x.duracao]), [['A', 'fail', 'AssertionError: deu ruim', 0], ['B', 'pass', '', 0.5]]);
  assert.throws(() => lerJUnit('<html>404</html>', { arquivo: 'r.xml' }), e => /r\.xml não parece um JUnit/.test(e.message) && e.categoria === 'dados');
});

test('ZIP: lê o que o GitHub entrega (deflate) e recusa o que não é ZIP', () => {
  const zip = criarZip([{ nome: 'pasta/', dados: '' }, { nome: 'relatórios/r1.xml', dados: '<testsuite/>' }, { nome: 'b.txt', dados: 'x'.repeat(5000) }]);
  const arqs = lerZip(zip);
  assert.deepEqual(arqs.map(a => [a.nome, a.dados.length]), [['pasta/', 0], ['relatórios/r1.xml', 12], ['b.txt', 5000]].filter(([n]) => !n.endsWith('/')));
  assert.throws(() => lerZip(Buffer.from('não é zip')), /não é um ZIP válido/);
});

test('arquivosJUnit: arquivo, pasta (recursiva, sem node_modules) e padrão *.xml', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'junit-'));
  try {
    await mkdir(join(pasta, 'sub'), { recursive: true });
    await mkdir(join(pasta, 'node_modules'), { recursive: true });
    for (const f of ['a.xml', 'b.txt', 'sub/c.xml', 'node_modules/d.xml', 'results-1.xml']) await writeFile(join(pasta, f), '<testsuite/>');
    const nomes = l => l.map(f => f.slice(pasta.length + 1).replace(/\\/g, '/'));
    assert.deepEqual(nomes(await arquivosJUnit(pasta)), ['a.xml', 'results-1.xml', 'sub/c.xml']);
    assert.deepEqual(nomes(await arquivosJUnit(join(pasta, 'results-*.xml'))), ['results-1.xml']);
    assert.deepEqual(nomes(await arquivosJUnit('a.xml', pasta)), ['a.xml']);
    await assert.rejects(arquivosJUnit(join(pasta, 'nada')), e => e.categoria === 'configuracao');
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

test('resultado geral e descrição do executor', () => {
  assert.equal(resultadoGeral([{ status: 'pass' }]), 'SUCCESS');
  assert.equal(resultadoGeral([{ status: 'pass' }, { status: 'fail' }]), 'UNSTABLE');
  assert.equal(resultadoGeral([], false), 'FAILURE');
  const gh = carregarConfig({ EXECUTOR: 'github', EXECUTOR_GITHUB_REPO: 'org/app', EXECUTOR_GITHUB_WORKFLOW: 'testes.yml' });
  assert.deepEqual(descreverExecutor(gh), { rotulo: 'GitHub org/app · testes.yml', acao: 'rodar o workflow testes.yml no GitHub Actions', onde: 'GitHub Actions' });
  assert.equal(descreverExecutor(carregarConfig({ JENKINS_JOB: 'k' })).acao, 'executar o job k no Jenkins');
});

test('casar: chave no meio do título (Playwright), chave do pytest e nome no fim do título', () => {
  const cenarios = [{ id: 'c1', nome: 'Login com sucesso' }, { id: 'c2', nome: 'Lista usuários' }, { id: 'c3', nome: 'Cupom expirado no carrinho' }];
  const r = casarResultados(cenarios, { c1: 'PROJ-T12', c2: 'PROJ-T40' }, [
    { nome: 'Login › PROJ-T12 Login com sucesso @PROJ-T12', status: 'pass', duracao: 1 },
    { nome: 'test_PROJ_T40_lista_usuarios', status: 'fail', duracao: 1, erro: 'x' },
    { nome: 'Pedido Cupom expirado no carrinho', status: 'pass', duracao: 1 },
  ], 'GitHub Actions');
  assert.deepEqual(r.map(x => x.status), ['pass', 'fail', 'pass']);
  assert.match(casarResultados([{ id: 'z', nome: 'Outro' }], {}, [], 'GitHub Actions')[0].erro, /relatório do GitHub Actions/);
});

test('Têmis confere o .env de cada executor', () => {
  const faltas = env => conferirConfiguracao(carregarConfig({ ZEPHYR_CYCLE: 'C1', ...env }), { existe: existsSync });
  assert.deepEqual(faltas({ EXECUTOR: 'github' }).map(f => f.split(' ')[0]), ['EXECUTOR_GITHUB_REPO', 'EXECUTOR_GITHUB_WORKFLOW', 'GITHUB_TOKEN']);
  assert.deepEqual(faltas({ EXECUTOR: 'local' }).map(f => f.split(' ')[0]), ['EXECUTOR_LOCAL_COMANDO', 'EXECUTOR_JUNIT']);
  assert.match(faltas({ EXECUTOR: 'junit', EXECUTOR_JUNIT: 'nao/existe.xml' }).join(), /nao\/existe\.xml não existe/);
  assert.match(faltas({ EXECUTOR: 'gitlab' }).join(), /EXECUTOR="gitlab" não existe/);
  assert.deepEqual(faltas({ EXECUTOR: 'junit', EXECUTOR_JUNIT: 'test/fixtures/junit' }), []); // sem Jenkins: nada de JENKINS_JOB
});

test('ZIP: tetos de entradas, de tamanho por arquivo (mesmo mentindo no cabeçalho) e total; filtro não abre o resto', () => {
  const zip = criarZip([{ nome: 'a.xml', dados: Buffer.alloc(3000, 'a') }, { nome: 'video.mp4', dados: Buffer.alloc(5000, 'v') }]);
  assert.throws(() => lerZip(zip, { entradas: 1 }), e => /2 arquivos \(o teto é 1\)/.test(e.message) && e.categoria === 'dados');
  assert.throws(() => lerZip(zip, { porArquivo: 4000 }), /video\.mp4 tem 5 KB/);
  assert.throws(() => lerZip(zip, { total: 6000 }), /passa de 6 KB descompactado/);
  assert.deepEqual(lerZip(zip, { porArquivo: 4000, filtro: n => n.endsWith('.xml') }).map(a => a.nome), ['a.xml']);
  // o diretório central diz 10 bytes, mas o deflate solta 3000: o zlib para no teto
  const mentiroso = Buffer.from(criarZip([{ nome: 'a.xml', dados: Buffer.alloc(3000, 'a') }]));
  mentiroso.writeUInt32LE(10, mentiroso.indexOf(Buffer.from([0x50, 0x4b, 0x01, 0x02])) + 24);
  assert.throws(() => lerZip(mentiroso, { porArquivo: 1000 }), /a\.xml passa de 1 KB descompactado/);
});

test('JUnit: tetos de quantidade, de tamanho por arquivo e total', () => {
  const M = 1024 * 1024;
  assert.equal(passouDoTeto([{ nome: 'a.xml', bytes: 10 }]), null);
  assert.match(passouDoTeto(Array.from({ length: 3 }, (_, i) => ({ nome: `${i}.xml`, bytes: 1 })), { arquivos: 2 }), /3 arquivos .xml \(o teto é 2\)/);
  assert.match(passouDoTeto([{ nome: 'grande.xml', bytes: 60 * M }]), /grande\.xml tem 60 MB/);
  assert.match(passouDoTeto([{ nome: 'a.xml', bytes: 40 * M }, { nome: 'b.xml', bytes: 40 * M }], { total: 70 * M }), /somam 80 MB/);
});

test('Têmis só cobra o que a tarefa usa: "cenarios" e "casos" não pedem executor; só "gravar" pede o ciclo', () => {
  const cfg = carregarConfig({ JENKINS_JOB: '', ZEPHYR_CYCLE: '', DRY_RUN: 'false' }); // Jenkins sem job e sem ciclo
  const f = ate => conferirConfiguracao(cfg, { existe: existsSync, ate }).map(x => x.split(' ')[0]);
  assert.deepEqual(f('cenarios'), []);
  assert.deepEqual(f('casos'), []);
  assert.deepEqual(f('executar'), ['JENKINS_JOB']);
  assert.deepEqual(f('gravar'), ['JENKINS_JOB', 'ZEPHYR_CYCLE']);
  assert.deepEqual(f('tudo'), ['JENKINS_JOB', 'ZEPHYR_CYCLE']);
  assert.deepEqual(f(undefined), ['JENKINS_JOB', 'ZEPHYR_CYCLE'], 'sem tarefa é o fluxo inteiro');
  // o resto continua valendo em qualquer tarefa
  const cloud = carregarConfig({ JIRA_URL: 'https://exemplo.atlassian.net', JIRA_AUTH: 'basic', JIRA_TOKEN: 'fict-1', JENKINS_JOB: '' });
  assert.deepEqual(conferirConfiguracao(cloud, { ate: 'cenarios' }), ['JIRA_USER vazio (JIRA_AUTH=basic)']);
});
