// Executores do Hefesto contra o mock: GitHub Actions (dispara, espera, baixa o JUnit), comando local e JUnit pronto.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { criarHefesto } from '../../src/agentes/hefesto.js';

let mock;
let base;
let pasta;
before(async () => {
  mock = criarMock({ falhar: 'bloque' });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-exec-'));
});
after(async () => {
  mock.servidor.close();
  await rm(pasta, { recursive: true, force: true });
});

const cfg = extra => carregarConfig({
  JIRA_URL: base, JIRA_TOKEN: 't-123456', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1', GITHUB_API: base, GITHUB_TOKEN: 'gh-teste-123',
  POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ...extra,
});
const github = extra => cfg({ EXECUTOR: 'github', EXECUTOR_GITHUB_REPO: 'org/testes-web', EXECUTOR_GITHUB_WORKFLOW: 'e2e.yml', ...extra });

test('GitHub Actions: dispara o workflow, espera, baixa o JUnit do artefato e casa pela chave', async () => {
  mock.reset();
  const r = await executarFluxo(github(), 'PROJ-101', { saida: pasta });
  assert.deepEqual([r.totais.pass, r.totais.fail], [3, 1]);
  assert.equal(r.build.job, 'org/testes-web · e2e.yml');
  assert.equal(r.build.resultado, 'UNSTABLE');
  const falha = r.resultados.find(x => x.status === 'fail');
  assert.match(falha.erro, /expect\(received\)\.toBe\(expected\) · Expected: "bloqueada" · Received: "ativa"/);
  const run = mock.estado().github.find(x => x.event === 'workflow_dispatch');
  assert.equal(run.head_branch, 'main');
  assert.match(await readFile(join(pasta, 'PROJ-101', 'resumo.md'), 'utf8'), /Execução: org\/testes-web · e2e\.yml #1 \(UNSTABLE\)/);
});

test('GitHub Actions: duas execuções seguidas pegam cada uma a sua (#1 e #2)', async () => {
  mock.reset();
  const r1 = await executarFluxo(github(), 'PROJ-103', { saida: pasta });
  const r2 = await executarFluxo(github(), 'PROJ-103', { saida: pasta });
  assert.deepEqual([r1.build.numero, r2.build.numero], [1, 2]);
});

test('GitHub Actions: workflow inexistente e workflow sem workflow_dispatch dizem o que fazer', async () => {
  mock.reset();
  await assert.rejects(executarFluxo(github({ EXECUTOR_GITHUB_WORKFLOW: 'nao-existe.yml' }), 'PROJ-103', { saida: pasta }), e => {
    assert.equal(e.etapa, 4);
    assert.match(e.texto, /→ O workflow "nao-existe\.yml" não existe em org\/testes-web/);
    return true;
  });
  await assert.rejects(executarFluxo(github({ EXECUTOR_GITHUB_WORKFLOW: 'sem-dispatch.yml' }), 'PROJ-103', { saida: pasta }), e => {
    assert.match(e.texto, /GitHub: pedido inválido \(HTTP 422\)[\s\S]*→ O GitHub recusou o disparo: o workflow precisa de "on: workflow_dispatch"/);
    return true;
  });
});

test('DRY_RUN com GitHub: não dispara nada', async () => {
  mock.reset();
  const r = await executarFluxo(github({ DRY_RUN: 'true' }), 'PROJ-103', { saida: pasta });
  assert.equal(r.build, null);
  assert.equal(mock.estado().escritas, 0);
});

test('comando local: roda, lê o JUnit gerado e casa pelo nome no fim do título', async () => {
  mock.reset();
  const trabalho = await mkdtemp(join(tmpdir(), 'agentes-local-'));
  try {
    // um "executor de testes" qualquer: grava um JUnit com o describe antes do nome do cenário
    const script = join(trabalho, 'roda.mjs');
    await writeFile(script, `import { writeFileSync } from 'node:fs';
const nomes = ['Login com credenciais válidas retorna token Bearer', 'Cliente cria carrinho com produto em estoque', 'Cadastrar produto como administrador', 'Cadastrar usuário com dados válidos'];
writeFileSync('saida.xml', '<testsuite name="api">' + nomes.map((n, i) => '<testcase name="API ' + n + '" time="0.' + (i + 1) + '">' + (i === 1 ? '<failure message="status 500"/>' : '') + '</testcase>').join('') + '</testsuite>');
process.exit(1); // executor de testes sai com 1 quando algo falha`);
    const r = await executarFluxo(cfg({ EXECUTOR: 'local', EXECUTOR_LOCAL_COMANDO: `"${process.execPath}" roda.mjs`, EXECUTOR_LOCAL_PASTA: trabalho, EXECUTOR_JUNIT: 'saida.xml' }), 'PROJ-103', { saida: pasta });
    assert.deepEqual([r.totais.pass, r.totais.fail, r.totais.skip], [3, 1, 0]);
    assert.equal(r.build.resultado, 'UNSTABLE');
  } finally {
    await rm(trabalho, { recursive: true, force: true });
  }
});

test('comando local que quebra antes de gerar o JUnit: erro com a última linha da saída', async () => {
  mock.reset();
  await assert.rejects(
    executarFluxo(cfg({ EXECUTOR: 'local', EXECUTOR_LOCAL_COMANDO: `"${process.execPath}" -e "console.error('npm ERR! missing script: e2e'); process.exit(2)"`, EXECUTOR_JUNIT: join(pasta, 'nao-gerado.xml') }), 'PROJ-103', { saida: pasta }),
    e => /código 2 e não gerou o JUnit · npm ERR! missing script: e2e/.test(e.message) && /→ Rode o comando no terminal/.test(e.texto)
  );
});

test('--junit: usa um JUnit pronto de qualquer pipeline, sem Jenkins', async () => {
  mock.reset();
  const xml = join(pasta, 'karate.xml');
  await writeFile(xml, '<testsuite><testcase name="PROJ-T1 Login com credenciais válidas retorna token Bearer" time="0.6"/><testcase name="Cliente cria carrinho com produto em estoque"><failure message="status code was: 500, expected: 401"/></testcase></testsuite>');
  const c = cfg({ EXECUTOR: 'junit', EXECUTOR_JUNIT: xml });
  const r = await executarFluxo(c, 'PROJ-103', { saida: pasta });
  assert.equal(r.build.job, 'JUnit · karate.xml');
  assert.deepEqual([r.totais.pass, r.totais.fail, r.totais.skip], [1, 1, 2]);
  assert.equal(mock.estado().builds.length, 0, 'não falou com o Jenkins');
});

test('comando local: os testes não veem os tokens do projeto, só as variáveis declaradas (ADR 0036)', async () => {
  mock.reset();
  const trabalho = await mkdtemp(join(tmpdir(), 'agentes-env-'));
  const antes = { ...process.env };
  Object.assign(process.env, { JIRA_TOKEN: 't-jira-fict', GITHUB_TOKEN: 't-gh-fict', SMTP_SENHA: 's-fict', BASE_URL: 'https://app.fict', CYPRESS_USUARIO: 'qa', OUTRA_COISA: 'x' });
  try {
    // "executor de testes" que conta, no nome do caso, quais variáveis enxergou
    await writeFile(join(trabalho, 'roda.mjs'), `import { writeFileSync } from 'node:fs';
const vistas = ['JIRA_TOKEN', 'JENKINS_TOKEN', 'GITHUB_TOKEN', 'SMTP_SENHA', 'BASE_URL', 'CYPRESS_USUARIO', 'OUTRA_COISA'].filter(k => process.env[k]);
writeFileSync('saida.xml', '<testsuite name="env"><testcase name="viu ' + (vistas.join(' ') || 'nada') + '"/></testsuite>');`);
    const c = cfg({ EXECUTOR: 'local', EXECUTOR_LOCAL_COMANDO: `"${process.execPath}" roda.mjs`, EXECUTOR_LOCAL_PASTA: trabalho, EXECUTOR_JUNIT: 'saida.xml', EXECUTOR_LOCAL_VARIAVEIS: 'BASE_URL,CYPRESS_*' });
    const r = await criarHefesto(c).executar();
    assert.equal(r.casos[0].nome, 'viu BASE_URL CYPRESS_USUARIO');
  } finally {
    for (const k of ['JIRA_TOKEN', 'GITHUB_TOKEN', 'SMTP_SENHA', 'BASE_URL', 'CYPRESS_USUARIO', 'OUTRA_COISA']) if (k in antes) process.env[k] = antes[k]; else delete process.env[k];
    await rm(trabalho, { recursive: true, force: true });
  }
});

test('JUnit acima do teto: erro claro, sem ler o arquivo para a memória', async () => {
  const trabalho = await mkdtemp(join(tmpdir(), 'agentes-teto-'));
  try {
    for (let i = 0; i < 3; i++) await writeFile(join(trabalho, `r${i}.xml`), '<testsuite/>');
    const { LIMITES_JUNIT } = await import('../../src/core/junit.js');
    const antes = LIMITES_JUNIT.arquivos;
    LIMITES_JUNIT.arquivos = 2;
    try {
      await assert.rejects(criarHefesto(cfg({ EXECUTOR: 'junit', EXECUTOR_JUNIT: trabalho })).executar(), e => /JUnit grande demais: 3 arquivos/.test(e.message) && e.categoria === 'dados');
    } finally { LIMITES_JUNIT.arquivos = antes; }
  } finally {
    await rm(trabalho, { recursive: true, force: true });
  }
});

test('Zeus: chave fora do formato do Jira é recusada antes de criar pasta ou chamar alguém', async () => {
  mock.reset();
  await assert.rejects(executarFluxo(cfg({}), '../PROJ-101', { saida: pasta }), e => /não é uma chave de story/.test(e.message) && e.categoria === 'configuracao');
  assert.equal(existsSync(join(pasta, '..', 'PROJ-101')), false);
});
