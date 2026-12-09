// Atena · avaliação dos critérios dentro do fluxo do Zeus, com a story mal escrita do mock (PROJ-104).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarFluxo } from '../../src/agentes/zeus.js';

let mock, base, pasta;
before(async () => {
  mock = criarMock({ falhar: '' });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-crit-'));
});
after(async () => {
  mock.servidor.close();
  await rm(pasta, { recursive: true, force: true });
});
const cfg = extra =>
  carregarConfig({ JIRA_URL: base, JIRA_TOKEN: 't-123456', ZEPHYR_CYCLE: 'C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't-654321', JENKINS_JOB: 'k', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ...extra });

test('Têmis com rigor "bloquear" (padrão fora da máquina local) para a story mal escrita antes do Zephyr', async () => {
  mock.reset();
  const r = await executarFluxo(cfg({ TEMIS_RIGOR: 'bloquear' }), 'PROJ-104', { saida: pasta });
  assert.equal(r.bloqueado, true);
  assert.equal(r.aguardandoAprovacao, false);
  assert.deepEqual([...new Set(r.revisao.bloqueios.map(b => b.regra))].sort(), ['criterios_fracos', 'fora_do_formato']);
  assert.equal(mock.estado().casos.length + mock.estado().builds.length, 0);
  const md = await readFile(join(pasta, 'PROJ-104', 'avaliacao-criterios.md'), 'utf8');
  assert.match(md, /3 vago/);
  assert.match(await readFile(join(pasta, 'PROJ-104', 'revisao-temis.md'), 'utf8'), /O que impede a gravação[\s\S]*25\/100/);
});

test('no mock (rigor "avisar") a Têmis só avisa e o fluxo segue', async () => {
  mock.reset();
  const r = await executarFluxo(cfg(), 'PROJ-104', { saida: pasta });
  assert.equal(r.bloqueado, undefined);
  assert.equal(r.qualidadeCriterios.vagos, 3);
  assert.equal(mock.estado().casos.length, 4);
  assert.match(await readFile(join(pasta, 'PROJ-104', 'revisao-temis.md'), 'utf8'), /## Avisos[\s\S]*25\/100/);
});

test('com ATENA_BLOQUEAR_VAGOS=true o Zeus para antes de criar casos', async () => {
  mock.reset();
  const r = await executarFluxo(cfg({ ATENA_BLOQUEAR_VAGOS: 'true' }), 'PROJ-104', { saida: pasta });
  assert.equal(r.bloqueado, true);
  assert.equal(mock.estado().casos.length + mock.estado().builds.length, 0);
});

test('story bem escrita não é bloqueada', async () => {
  mock.reset();
  const r = await executarFluxo(cfg({ ATENA_BLOQUEAR_VAGOS: 'true' }), 'PROJ-101', { saida: pasta });
  assert.equal(r.bloqueado, undefined);
  assert.equal(r.qualidadeCriterios.vagos, 0);
});
