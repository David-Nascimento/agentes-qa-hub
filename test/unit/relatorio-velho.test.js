// Relatório velho (ADR 0043): JUnit de outra execução não é evidência desta.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { carregarConfig } from '../../src/core/config.js';
import { arquivosVelhos, criarHefesto } from '../../src/agentes/hefesto.js';
import { execucaoComFalha, linhaDoResultado, resumoMarkdown, situacaoDoFluxo } from '../../src/agentes/zeus.js';
import { lerPainel } from '../apoio/painel.js';

const XML = '<testsuite name="s"><testcase name="PROJ-T1 Login" classname="login" time="0.8"/></testsuite>';
const HORA = 3600000;

test('arquivosVelhos: antes do comando (com folga) ou passou da idade', () => {
  const agora = 1_000_000_000;
  const arqs = [{ nome: 'novo.xml', mtimeMs: agora - 1000 }, { nome: 'velho.xml', mtimeMs: agora - 60_000 }, { nome: 'antigo.xml', mtimeMs: agora - 30 * HORA }];
  // o comando começou há 30 s: só o de 1 s atrás é desta execução (a folga de 2 s cobre o relógio)
  assert.deepEqual(arquivosVelhos(arqs, { desde: agora - 30_000, agora }), ['velho.xml', 'antigo.xml']);
  assert.deepEqual(arquivosVelhos([{ nome: 'x', mtimeMs: agora - 31_500 }], { desde: agora - 30_000, agora }), []);
  // JUnit pronto: só a idade conta
  assert.deepEqual(arquivosVelhos(arqs, { idadeMaximaMs: 24 * HORA, agora }), ['antigo.xml']);
  assert.deepEqual(arquivosVelhos(arqs, { idadeMaximaMs: 0, agora }), []); // desligado
});

test('EXECUTOR=junit: JUnit de 2 dias atrás volta marcado como de outra execução', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'agentes-velho-'));
  try {
    const arq = join(pasta, 'resultado.xml');
    await writeFile(arq, XML);
    const cfg = carregarConfig({ EXECUTOR: 'junit', EXECUTOR_JUNIT: arq });
    assert.equal((await criarHefesto(cfg).executar()).relatorioVelho, undefined); // acabou de ser gravado
    const doisDias = (Date.now() - 48 * HORA) / 1000;
    await utimes(arq, doisDias, doisDias);
    assert.deepEqual((await criarHefesto(cfg).executar()).relatorioVelho, ['resultado.xml']);
    assert.equal((await criarHefesto(carregarConfig({ EXECUTOR: 'junit', EXECUTOR_JUNIT: arq, EVIDENCIA_IDADE_MAXIMA_H: '0' })).executar()).relatorioVelho, undefined);
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

test('EXECUTOR=local: o comando não gravou o JUnit e sobrou o da execução anterior', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'agentes-velho-local-'));
  try {
    const arq = join(pasta, 'junit.xml');
    await writeFile(arq, XML);
    const minutoAtras = (Date.now() - 60_000) / 1000;
    await utimes(arq, minutoAtras, minutoAtras);
    const local = cmd => carregarConfig({ EXECUTOR: 'local', EXECUTOR_LOCAL_COMANDO: cmd, EXECUTOR_LOCAL_PASTA: pasta, EXECUTOR_JUNIT: 'junit.xml' });
    // o comando roda e não escreve nada: o JUnit que está lá é de antes
    await writeFile(join(pasta, 'nada.cjs'), '');
    assert.deepEqual((await criarHefesto(local('node nada.cjs')).executar()).relatorioVelho, ['junit.xml']);
    // o comando grava o JUnit: é desta execução
    // (um script, e não node -e com aspas: o mesmo comando roda no cmd do Windows e no sh)
    await writeFile(join(pasta, 'grava.cjs'), `require('fs').writeFileSync('junit.xml', ${JSON.stringify(XML)});`);
    assert.equal((await criarHefesto(local('node grava.cjs')).executar()).relatorioVelho, undefined);
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

test('relatório de outra execução segura a aprovação e diz o motivo', () => {
  const r = { story: 'PROJ-1', titulo: 'Login', totais: { pass: 1, fail: 0, skip: 0 }, build: { job: 'local', numero: null, resultado: 'SUCCESS' }, relatorioVelho: ['junit.xml'], resultados: [] };
  assert.equal(execucaoComFalha(r), true);
  assert.equal(situacaoDoFluxo('PROJ-1', r).situacao, 'falhas');
  assert.deepEqual(situacaoDoFluxo('PROJ-1', r).relatorioVelho, ['junit.xml']);
  assert.match(linhaDoResultado('PROJ-1', r), /^✗ PROJ-1: 1 ok · 0 falha · relatório de outra execução/);
  assert.match(resumoMarkdown(r), /⚠ JUnit de outra execução \(junit\.xml\)/);
  assert.equal(execucaoComFalha({ ...r, relatorioVelho: [] }), false);
  assert.equal(carregarConfig({}).evidencia.idadeMaximaH, 24);
});

test('painel: relatório velho deixa o build amarelo', async () => {
  const { arquivos } = await lerPainel();
  const est = arquivos['js/estado.js'];
  const ini = est.indexOf('const semAprovado'), fn = est.indexOf('function estadoDaEtapa');
  const ctx = vm.createContext({});
  vm.runInContext(`${est.slice(ini, est.indexOf('\n}\n', fn) + 3)}; this.e = estadoDaEtapa;`, ctx);
  const f = { fim: true, etapa: 5, casosNovos: 1, gravados: 1, build: { resultado: 'SUCCESS' }, totais: { pass: 1, fail: 0, skip: 0 } };
  assert.equal(ctx.e({ ...f, relatorioVelho: 1 }, 3), 'instavel');
});
