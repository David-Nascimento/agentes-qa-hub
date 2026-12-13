// Fluxo "gerar → revisar → executar" e critérios em campo próprio do Jira, contra o mock.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { criarHermes } from '../../src/agentes/hermes.js';
import { gerarCenarios, montarFeature } from '../../src/agentes/atena/index.js';

let mock, base, pasta;
before(async () => {
  mock = criarMock({ falhar: '' });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-rev-'));
});
after(async () => {
  mock.servidor.close();
  await rm(pasta, { recursive: true, force: true });
});
const cfg = extra =>
  carregarConfig({ JIRA_URL: base, JIRA_TOKEN: 't-123456', ZEPHYR_CYCLE: 'C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't-654321', JENKINS_JOB: 'k', POLL_MS: '10', ...extra });

async function featureRevisado() {
  const story = await criarHermes(cfg()).lerStory('PROJ-101');
  // a Atena gera; o "revisor" corta um cenário, edita outro e inclui um negativo
  let texto = montarFeature(gerarCenarios(story));
  const blocos = texto.split('\n\n');
  texto = blocos.filter(b => !b.includes('PROJ-101-CA04')).join('\n\n');
  texto = texto.replace('Então deve acessar a página inicial', 'Então deve acessar a página inicial\n    E vê o nome do usuário no topo');
  texto += '\n  @negativo\n  Cenário: Conta inexistente não entra\n    Dado um e-mail não cadastrado\n    Quando tentar entrar\n    Então deve ver "E-mail ou senha inválidos"\n';
  const arquivo = join(pasta, 'PROJ-101-revisado.feature');
  await writeFile(arquivo, texto);
  return arquivo;
}

test('Zeus executa o .feature revisado em vez de gerar de novo', async () => {
  mock.reset();
  const arquivo = await featureRevisado();
  const r = await executarFluxo(cfg(), 'PROJ-101', { saida: pasta, feature: arquivo });
  const e = mock.estado();
  assert.equal(e.casos.length, 4); // 3 dos 4 gerados (um cortado) + 1 negativo do revisor
  assert.ok(e.casos.some(c => c.name === 'Conta inexistente não entra'));
  assert.ok(e.casos.some(c => c.testScript.text.includes('E vê o nome do usuário no topo')));
  assert.equal(r.totais.pass, 4);
  assert.match(r.cenariosPor, /^revisado:/);
  // as chaves voltam para o próprio arquivo revisado, preservando a edição
  const anotado = await readFile(arquivo, 'utf8');
  assert.match(anotado, /@PROJ-T4 @negativo\n  Cenário: PROJ-T4 Conta inexistente não entra/);
  assert.match(anotado, /E vê o nome do usuário no topo/);
});

test('rodar de novo reaproveita os casos: nenhum duplicado no Zephyr', async () => {
  mock.reset();
  const arquivo = await featureRevisado();
  await executarFluxo(cfg(), 'PROJ-101', { saida: pasta, feature: arquivo });
  const primeira = mock.estado().casos.length;
  await executarFluxo(cfg(), 'PROJ-101', { saida: pasta, feature: arquivo });
  assert.equal(mock.estado().casos.length, primeira);
  assert.equal(mock.estado().resultados.length, primeira * 2); // os resultados, sim, são gravados de novo
});

test('DRY_RUN não altera o arquivo revisado', async () => {
  mock.reset();
  const arquivo = await featureRevisado();
  const antes = await readFile(arquivo, 'utf8');
  await executarFluxo(cfg({ DRY_RUN: 'true' }), 'PROJ-101', { saida: pasta, feature: arquivo });
  assert.equal(await readFile(arquivo, 'utf8'), antes);
  assert.equal(mock.estado().casos.length, 0);
  assert.match(await readFile(join(pasta, 'PROJ-101', 'PROJ-101.dry-run.feature'), 'utf8'), /simulado/);
});

test('arquivo de outra story é recusado', async () => {
  const arquivo = join(pasta, 'outra.feature');
  await writeFile(arquivo, '@PROJ-102\nFuncionalidade: X\n  Cenário: a\n    Dado x\n    Quando y\n    Então z\n');
  await assert.rejects(executarFluxo(cfg(), 'PROJ-101', { saida: pasta, feature: arquivo }), /é da story PROJ-102/);
});

test('JIRA_CAMPO_CRITERIOS: critérios lidos do campo próprio', async () => {
  mock.reset();
  const sem = await criarHermes(cfg()).lerStory('PROJ-105');
  assert.equal(sem.criterios, undefined); // sem configurar, a descrição não tem critérios
  const r = await executarFluxo(cfg({ JIRA_CAMPO_CRITERIOS: 'customfield_10500' }), 'PROJ-105', { saida: pasta });
  assert.equal(mock.estado().casos.length, 2);
  assert.equal(r.qualidadeCriterios.ok, 2);
});

test('hermes campos lista o campo de critérios primeiro', async () => {
  const campos = await criarHermes(cfg()).listarCampos('PROJ-105');
  assert.deepEqual(campos[0], { id: 'customfield_10500', nome: 'Critérios de Aceitação', previa: campos[0].previa });
  assert.ok(campos.some(c => c.id === 'summary'));
});

test('Esquema do Cenário no .feature revisado: um caso com a tabela no Zephyr e o resultado com os exemplos (ADR 0029)', async () => {
  mock.reset();
  const arquivo = join(pasta, 'PROJ-101-esquema.feature');
  await writeFile(arquivo, `@PROJ-101
Funcionalidade: Login

  Esquema do Cenário: Entrar como <perfil>
    Dado um usuário <perfil>
    Quando tentar entrar
    Então vê a página de <perfil>

    Exemplos:
      | perfil |
      | admin  |
      | leitor |
`);
  const r = await executarFluxo(cfg(), 'PROJ-101', { saida: pasta, feature: arquivo });
  const [caso] = mock.estado().casos;
  assert.equal(caso.name, 'Entrar como <perfil>');
  assert.match(caso.testScript.text, /Exemplos:\n {2}\| perfil \|\n {2}\| admin {2}\|\n {2}\| leitor \|/);
  // o mock roda um teste por caso: 1 dos 2 exemplos. Exemplo que não rodou não aprova o esquema: fica bloqueado
  assert.equal(r.resultados[0].status, 'blocked');
  assert.equal(r.resultados[0].exemplos.total, 1);
  assert.equal(r.resultados[0].exemplos.faltam, 1);
  assert.match(r.resultados[0].erro, /1 de 2 exemplo\(s\) esperados não apareceram/);
  assert.match(mock.estado().resultados[0].comment, /exemplos: 1 ok, 0 falha de 2 \(1 sem resultado\)/);
  assert.match(await readFile(arquivo, 'utf8'), /Esquema do Cenário: PROJ-T1 Entrar como <perfil>/);
  assert.match(await readFile(join(pasta, 'PROJ-101', 'resumo.md'), 'utf8'), /esquema: 1\/2 exemplos ok/);
});
