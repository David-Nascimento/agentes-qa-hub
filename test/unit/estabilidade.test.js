// Estabilidade dos processos que ficam de pé por dias (escritório, Argos, Cairós): falha passageira não
// derruba nada e nada cresce para sempre (ADR 0033).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile, readFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { girarSePreciso } from '../../src/core/eventos.js';
import { podarCenarios } from '../../src/agentes/argos.js';
import { criarCairos } from '../../src/agentes/cairos.js';
import { criarHestia } from '../../src/agentes/hestia.js';
import { abrirBanco } from '../../src/dados/banco.js';
import { carregarConfig } from '../../src/core/config.js';

test('arquivo de eventos: passou do limite, vira eventos.1.jsonl e um novo começa', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'girar-'));
  const arq = join(pasta, 'eventos.jsonl');
  await writeFile(arq, 'x'.repeat(50));
  assert.equal(girarSePreciso(arq, 100), false, 'abaixo do limite fica');
  await writeFile(arq, 'y'.repeat(150));
  assert.equal(girarSePreciso(arq, 100), true);
  assert.deepEqual((await readdir(pasta)).sort(), ['eventos.1.jsonl']);
  assert.equal((await readFile(join(pasta, 'eventos.1.jsonl'), 'utf8')).length, 150);
  assert.equal(girarSePreciso(join(pasta, 'nao-existe.jsonl'), 100), false, 'sem arquivo não quebra');
  await rm(pasta, { recursive: true, force: true });
});

test('Argos: o estado guarda só os cenários vistos por último', () => {
  const cenarios = {};
  for (let i = 0; i < 10; i++) cenarios[`c${i}`] = { nome: `c${i}`, visto: `2026-12-${String(10 + i).padStart(2, '0')}T00:00:00Z`, historico: [] };
  cenarios.semData = { nome: 'semData', historico: [] };
  assert.equal(podarCenarios(cenarios, 20), 0);
  assert.equal(podarCenarios(cenarios, 4), 7);
  assert.deepEqual(Object.keys(cenarios).sort(), ['c6', 'c7', 'c8', 'c9']);
});

test('Cairós: o Jira fora do ar na hora de abrir não para a vigia; ele tenta de novo e segue', async () => {
  const banco = abrirBanco(':memory:');
  let chamadas = 0;
  const jira = {
    statusDoProjeto: async () => {
      if (++chamadas === 1) throw new Error('Jira: sem conexão');
      return [{ name: 'Story', statuses: [{ name: 'Em desenvolvimento' }, { name: 'Em teste' }] }];
    },
    buscarIssues: async () => ({ total: 1, issues: [{ key: 'PROJ-1', fields: { summary: 'x', status: { name: 'Em teste' } } }] }),
  };
  const cfg = carregarConfig({ JIRA_PROJECT: 'PROJ' });
  const cairos = criarCairos({ ...cfg, temis: { ...cfg.temis, silenciosa: true } }, { banco, jira });
  let voltas = 0;
  await cairos.vigiar({ intervaloMs: 5, parar: () => banco.quadro.iniciado() || ++voltas > 50 });
  assert.ok(chamadas >= 2, 'tentou de novo depois da falha');
  assert.equal(banco.quadro.iniciado(), true, 'a primeira olhada aconteceu');
  banco.fechar();
});

test('Héstia: um erro do banco numa volta não derruba o escritório', () => {
  const banco = abrirBanco(':memory:');
  const hestia = criarHestia(carregarConfig({}), { banco, executar: async () => ({ totais: { pass: 1, fail: 0, skip: 0, blocked: 0 }, resultados: [] }) });
  const original = banco.fila.pegar;
  banco.fila.pegar = () => { throw new Error('database is locked'); };
  assert.doesNotThrow(() => hestia.rodada());
  banco.fila.pegar = original;
  assert.doesNotThrow(() => hestia.rodada());
  banco.fechar();
});

test('memória em arquivo: duas execuções em paralelo não apagam o aprendizado uma da outra', async () => {
  const { gravarMesclado, lerJsonOu, mesclarMudancas } = await import('../../src/core/arquivos.js');
  assert.deepEqual(mesclarMudancas({ a: 1, b: 2, c: 3 }, { a: 1, b: 2 }, { a: 9, b: 2, d: 4 }), { a: 9, b: 2, c: 3, d: 4 });
  assert.deepEqual(mesclarMudancas({ a: 1, b: 2 }, { a: 1 }, {}), { b: 2 }, 'chave apagada por esta execução sai');
  const pasta = await mkdtemp(join(tmpdir(), 'mescla-'));
  const arq = join(pasta, 'historico', 'erros.json');
  // as duas leram o arquivo vazio e cada uma aprendeu um erro diferente
  await Promise.all([gravarMesclado(arq, {}, { erroA: { vezes: 1 } }), gravarMesclado(arq, {}, { erroB: { vezes: 1 } })]);
  assert.deepEqual(Object.keys(await lerJsonOu(arq, {})).sort(), ['erroA', 'erroB']);
  assert.deepEqual((await readdir(join(pasta, 'historico'))), ['erros.json'], 'nenhum .tmp sobrando');
  await rm(pasta, { recursive: true, force: true });
});
