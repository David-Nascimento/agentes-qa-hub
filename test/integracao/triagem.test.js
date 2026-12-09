// Triagem contra o mock: a mesma story rodando várias vezes, com e sem bug ligado ao caso no Zephyr.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarFluxo } from '../../src/agentes/zeus.js';

let pasta;
before(async () => { pasta = await mkdtemp(join(tmpdir(), 'agentes-triagem-')); });
after(async () => { await rm(pasta, { recursive: true, force: true }); });

async function comMock(opcoes, fn) {
  const mock = criarMock({ falhar: 'bloque', ...opcoes });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${mock.servidor.address().port}`;
  const cfg = carregarConfig({
    JIRA_URL: base, JIRA_TOKEN: 't-123456', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1', JENKINS_URL: base, JENKINS_USER: 'a',
    JENKINS_TOKEN: 't-654321', JENKINS_JOB: 'karate-api-tests', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ARGOS_PASTA: join(pasta, 'argos'),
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
