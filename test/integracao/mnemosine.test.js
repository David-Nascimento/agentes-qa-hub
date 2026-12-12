// Triagem contra o mock: a mesma story rodando várias vezes, com e sem bug ligado ao caso no Zephyr.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { criarMnemosine } from '../../src/agentes/mnemosine.js';

let pasta;
before(async () => { pasta = await mkdtemp(join(tmpdir(), 'agentes-triagem-')); });
after(async () => { await rm(pasta, { recursive: true, force: true }); });

async function comMock(opcoes, fn, extra = {}) {
  const mock = criarMock({ falhar: 'bloque', ...opcoes });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${mock.servidor.address().port}`;
  const cfg = carregarConfig({
    JIRA_URL: base, JIRA_TOKEN: 't-123456', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1', JENKINS_URL: base, JENKINS_USER: 'a',
    JENKINS_TOKEN: 't-654321', JENKINS_JOB: 'karate-api-tests', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ARGOS_PASTA: join(pasta, 'argos'), ...extra,
  });
  try { return await fn({ mock, cfg }); } finally { mock.servidor.close(); }
}

test('primeira falha é nova; repetida sem bug vira recorrente; com bug aberto vira conhecida', async () => {
  const saida = join(pasta, 's1');
  await comMock({}, async ({ mock, cfg }) => {
    const r1 = await executarFluxo(cfg, 'PROJ-101', { saida });
    const f1 = r1.resultados.find(x => x.status === 'fail');
    assert.equal(f1.triagem.tipo, 'nova');
    assert.deepEqual(r1.triagem, { nova: 1, recorrente: 0, conhecida: 0, instavel: 0, voltou: 0 });
    // o comentário no Zephyr já diz o tipo
    const gravado = mock.estado().resultados.find(x => x.testCaseKey === f1.chave);
    assert.match(gravado.comment, /— \[falha nova\] Esperava a conta bloqueada/);

    const r2 = await executarFluxo(cfg, 'PROJ-101', { saida });
    const f2 = r2.resultados.find(x => x.status === 'fail');
    assert.equal(f2.triagem.tipo, 'recorrente');
    assert.match(f2.triagem.motivo, /abra um bug/);
    const resumo = await readFile(join(saida, 'PROJ-101', 'resumo.md'), 'utf8');
    assert.match(resumo, /## Triagem das falhas[\s\S]*🔁 recorrente \| falha há 2 execuções seguidas/);
  });
  // agora com o PROJ-88 (aberto) ligado ao caso: conhecida
  await comMock({ bugs: { bloque: ['PROJ-89', 'PROJ-88'] } }, async ({ cfg }) => {
    const r3 = await executarFluxo(cfg, 'PROJ-101', { saida });
    const f3 = r3.resultados.find(x => x.status === 'fail');
    assert.deepEqual(f3.triagem, { tipo: 'conhecida', motivo: 'bug PROJ-88 aberto (Em andamento)', bug: 'PROJ-88' }); // o PROJ-89 está concluído
  });
});

test('falha que alterna vira instável; quando passa depois de falhar, voltou', async () => {
  const saida = join(pasta, 's2');
  await comMock({}, async ({ cfg }) => {
    // o mock decide a falha pelo nome do caso: alterna entre falhar ("bloque") e passar ("nada")
    const tipos = [];
    let rodada = 0;
    for (const falhar of ['bloque', 'nada-falha', 'bloque', 'nada-falha', 'bloque']) {
      const r = await executarFluxoCom(falhar, saida, cfg, ++rodada);
      tipos.push(r.resultados.find(x => x.nome.toLowerCase().includes('bloque'))?.triagem?.tipo ?? '-');
    }
    // falha, passa, falha (2 trocas: ainda nova), passa, falha (4 trocas: instável)
    assert.deepEqual(tipos, ['nova', 'voltou', 'nova', 'voltou', 'instavel']);
  });
});

// cada rodada num mock novo, com a falha escolhida (o histórico fica na pasta de saída)
async function executarFluxoCom(falhar, saida, cfgBase, rodada) {
  const mock = criarMock({ falhar });
  mock.estado().seq.build = rodada * 10; // números de build crescentes, como num Jenkins de verdade
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${mock.servidor.address().port}`;
  const cfg = carregarConfig({
    JIRA_URL: base, JIRA_TOKEN: 't-123456', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1', JENKINS_URL: base, JENKINS_USER: 'a',
    JENKINS_TOKEN: 't-654321', JENKINS_JOB: 'karate-api-tests', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ARGOS_PASTA: cfgBase.argos.pasta,
  });
  try { return await executarFluxo(cfg, 'PROJ-101', { saida }); } finally { mock.servidor.close(); }
}

test('busca inteligente: sem bug ligado, aponta o bug aberto com as mesmas palavras do erro (o concluído não)', async () => {
  const saida = join(pasta, 's3');
  await comMock({}, async ({ cfg }) => {
    const r = await executarFluxo(cfg, 'PROJ-101', { saida });
    const f = r.resultados.find(x => x.status === 'fail');
    assert.equal(f.triagem.tipo, 'nova'); // provável não é certeza: o tipo não muda
    assert.equal(f.triagem.bugProvavel.chave, 'PROJ-88');
    assert.match(f.triagem.motivo, /possível bug PROJ-88 \("Conta não bloqueia após 3 senhas erradas"\)/);
  });
});

test('memória: bug ligado à mão vale para o mesmo erro em outra execução (e outro caso)', async () => {
  const saida = join(pasta, 's4');
  await comMock({}, async ({ cfg }) => {
    const r1 = await executarFluxo(cfg, 'PROJ-101', { saida });
    const f1 = r1.resultados.find(x => x.status === 'fail');
    const ligados = await criarMnemosine(cfg, { saida }).ligar(f1.chave, 'PROJ-88');
    assert.equal(ligados.length, 1);
    // outro caso com o mesmo erro (HERMES_CONFERIR=false cria casos novos em vez de reaproveitar, ADR 0033)
    const r2 = await executarFluxo({ ...cfg, hermes: { conferirAntes: false } }, 'PROJ-101', { saida });
    const f2 = r2.resultados.find(x => x.status === 'fail');
    assert.notEqual(f2.chave, f1.chave);
    assert.equal(f2.triagem.tipo, 'conhecida');
    assert.equal(f2.triagem.origemBug, 'memoria');
    assert.match(f2.triagem.motivo, new RegExp(`mesmo erro do bug PROJ-88 \\(Em andamento\\), visto em ${f1.chave}`));
  });
});

test('memória aprende: o bug ligado no Zephyr passa a valer para o mesmo erro onde não está ligado', async () => {
  const saida = join(pasta, 's5');
  await comMock({ bugs: { bloque: ['PROJ-88'] } }, async ({ cfg }) => {
    const r = await executarFluxo(cfg, 'PROJ-101', { saida });
    assert.equal(r.resultados.find(x => x.status === 'fail').triagem.origemBug, undefined); // veio do issueLinks
  });
  await comMock({}, async ({ cfg }) => {
    const r = await executarFluxo(cfg, 'PROJ-101', { saida });
    const f = r.resultados.find(x => x.status === 'fail');
    assert.deepEqual([f.triagem.tipo, f.triagem.bug, f.triagem.origemBug], ['conhecida', 'PROJ-88', 'memoria']);
  });
  const erros = await criarMnemosine(carregarConfig({}), { saida }).erros();
  assert.equal(erros[0].vezes, 2);
  assert.deepEqual(erros[0].bugs, ['PROJ-88']);
});

test('sem bug e sem busca no Jira: diz que o mesmo erro já foi visto, quantas vezes e desde quando', async () => {
  const saida = join(pasta, 's6');
  await comMock({}, async ({ cfg }) => {
    await executarFluxo(cfg, 'PROJ-101', { saida });
    const r = await executarFluxo(cfg, 'PROJ-101', { saida });
    const f = r.resultados.find(x => x.status === 'fail');
    assert.equal(f.triagem.tipo, 'recorrente');
    assert.match(f.triagem.motivo, /· mesmo erro já visto 1 vez\(es\) desde \d{2}\/\d{2} \(PROJ-T\d+\)$/);
    assert.equal(f.triagem.bugProvavel, undefined);
  }, { MNEMOSINE_BUSCA_JIRA: 'false' });
});

// ---------------- bugs de falhas novas (ADR 0030)
test('MNEMOSINE_BUGS=propor: deixa o rascunho e não escreve no Jira; abrir-bugs abre uma vez só e liga à story', async () => {
  const saida = join(pasta, 'bugs-propor');
  await comMock({}, async ({ mock, cfg }) => {
    const r = await executarFluxo(cfg, 'PROJ-101', { saida });
    assert.equal(mock.estado().issues.length, 0, 'propor não abre nada');
    assert.equal(r.bugs.length, 1);
    const [b] = JSON.parse(await readFile(join(saida, 'PROJ-101', 'bugs-propostos.json'), 'utf8'));
    assert.match(b.resumo, /^\[PROJ-T\d+\] .*bloqueada/);
    assert.match(b.descricao, /\*Story:\* PROJ-101/);
    assert.match(b.rotulos[1], /^erro-[0-9a-f]{12}$/);
    assert.match(await readFile(join(saida, 'PROJ-101', 'bugs-propostos.md'), 'utf8'), /npm run mnemosine -- abrir-bugs PROJ-101/);
    // a pessoa decide abrir
    const m = criarMnemosine(cfg, { saida });
    const [aberto] = await m.abrirBugs('PROJ-101', [b], { abrir: true });
    assert.equal(mock.estado().issues.length, 1);
    assert.equal(aberto.bug, mock.estado().issues[0].key);
    assert.deepEqual(mock.estado().issues[0].fields.labels, b.rotulos);
    assert.deepEqual(mock.estado().issues[0].links, [{ tipo: 'Relates', com: 'PROJ-101' }]);
    // de novo, o mesmo erro: acha pelo rótulo e não abre outro
    const [denovo] = await m.abrirBugs('PROJ-101', [b], { abrir: true });
    assert.equal(denovo.jaExistia, true);
    assert.equal(mock.estado().issues.length, 1);
    // e a próxima execução já classifica a falha como conhecida (o bug entrou na memória)
    assert.match(JSON.stringify(await m.erros()), new RegExp(aberto.bug));
  }, { MNEMOSINE_BUGS: 'propor', MNEMOSINE_BUSCA_JIRA: 'false' });
});

test('MNEMOSINE_BUGS=abrir: abre no fluxo inteiro, põe o bug no comentário do Zephyr; com DRY_RUN ou "executar", não abre', async () => {
  const saida = join(pasta, 'bugs-abrir');
  await comMock({}, async ({ mock, cfg }) => {
    const x = await executarFluxo(cfg, 'PROJ-101', { saida, ate: 'executar' });
    assert.equal(mock.estado().issues.length, 0, 'tarefa executar não escreve');
    assert.equal(x.bugs.length, 1);
    const r = await executarFluxo(cfg, 'PROJ-101', { saida });
    assert.equal(mock.estado().issues.length, 1);
    const f = r.resultados.find(y => y.status === 'fail');
    assert.equal(f.triagem.bug, mock.estado().issues[0].key);
    assert.match(mock.estado().resultados.find(y => y.testCaseKey === f.chave).comment, new RegExp(`\\[falha \\S+: ${f.triagem.bug}\\]`));
  }, { MNEMOSINE_BUGS: 'abrir', MNEMOSINE_BUSCA_JIRA: 'false' });
  await comMock({}, async ({ mock, cfg }) => {
    await executarFluxo(cfg, 'PROJ-101', { saida: join(pasta, 'bugs-dry') });
    assert.equal(mock.estado().issues.length, 0, 'DRY_RUN simula tudo');
  }, { MNEMOSINE_BUGS: 'abrir', MNEMOSINE_BUSCA_JIRA: 'false', DRY_RUN: 'true' });
});

test('falha com bug provável parecido no Jira não pede bug novo', async () => {
  const saida = join(pasta, 'bugs-provavel');
  await comMock({}, async ({ mock, cfg }) => {
    const r = await executarFluxo(cfg, 'PROJ-101', { saida });
    assert.ok(r.resultados.find(y => y.status === 'fail').triagem.bugProvavel);
    assert.equal(r.bugs, undefined);
    assert.equal(mock.estado().issues.length, 0);
  }, { MNEMOSINE_BUGS: 'abrir' });
});
