// Tempo zero suspeito (ADR 0042): teste aprovado rápido demais para ter chegado ao serviço não é evidência.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { carregarConfig } from '../../src/core/config.js';
import { cenariosSuspeitos, execucaoComFalha, linhaDoResultado, resumoMarkdown, testesSuspeitos } from '../../src/agentes/zeus.js';
import { lerPainel } from '../apoio/painel.js';

const caso = (nome, status, duracao) => ({ nome, status, duracao });

test('testesSuspeitos: aprovado abaixo do limite; falha e skip não entram; relatório sem tempo não se aplica; 0 desliga', () => {
  const casos = [caso('PROJ-T1 Login', 'pass', 0.001), caso('PROJ-T2 Senha', 'pass', 0.42), caso('PROJ-T3 Bloqueio', 'fail', 0), caso('PROJ-T4 Pulado', 'skip', 0)];
  assert.deepEqual([...testesSuspeitos(casos, 5).nomes], ['PROJ-T1 Login']);
  assert.deepEqual([...testesSuspeitos(casos, 0).nomes], []); // desligado
  assert.deepEqual([...testesSuspeitos([caso('a', 'pass', 0.004)], 5).nomes], ['a']);
  assert.deepEqual([...testesSuspeitos([caso('a', 'pass', 0.005)], 5).nomes], []); // no limite já conta como evidência
  // reporter que não grava "time": todo mundo com 0 s, a regra avisa e não se aplica
  const semTempo = testesSuspeitos([caso('a', 'pass', 0), caso('b', 'pass', 0)], 5);
  assert.equal(semTempo.semTempo, true);
  assert.equal(semTempo.nomes.size, 0);
});

test('cenariosSuspeitos: cenário simples, exemplo de esquema e camada', () => {
  const nomes = new Set(['PROJ-T1 Login', 'PROJ-T9 Login como qa', 'api: PROJ-T5 Saldo']);
  const casados = [
    { nome: 'Login', chave: 'PROJ-T1', status: 'pass', teste: 'PROJ-T1 Login' },
    { nome: 'Senha', chave: 'PROJ-T2', status: 'pass', teste: 'PROJ-T2 Senha' },
    { nome: 'Login como <perfil>', chave: 'PROJ-T9', status: 'pass', teste: '2 exemplo(s)', testes: ['PROJ-T9 Login como admin', 'PROJ-T9 Login como qa'] },
    { nome: 'Saldo', chave: 'PROJ-T5', status: 'pass', camadas: { api: { status: 'pass', teste: 'api: PROJ-T5 Saldo' } } },
    { nome: 'Bloqueio', chave: 'PROJ-T3', status: 'fail', teste: 'PROJ-T1 Login' }, // reprovado já não aprova
  ];
  assert.deepEqual(cenariosSuspeitos(casados, nomes).map(s => s.chave), ['PROJ-T1', 'PROJ-T9', 'PROJ-T5']);
  assert.deepEqual(cenariosSuspeitos(casados, new Set()), []);
});

test('build verde com um cenário aprovado em tempo zero: não aprova e diz o motivo', () => {
  const r = { story: 'PROJ-1', titulo: 'Login', totais: { pass: 3, fail: 0, skip: 0, blocked: 0 }, build: { job: 'karate', numero: 9, resultado: 'SUCCESS' }, cenariosSuspeitos: 1, suspeitos: ['Login com sucesso'], resultados: [] };
  assert.equal(execucaoComFalha(r), true);
  assert.match(linhaDoResultado('PROJ-1', r), /^✗ PROJ-1: 3 ok · 0 falha · 1 aprovado\(s\) em tempo zero/);
  assert.match(resumoMarkdown(r), /⚠ 1 cenário\(s\) aprovado\(s\) em tempo zero.*Login com sucesso/);
  // os dois motivos juntos
  assert.match(linhaDoResultado('PROJ-1', { ...r, cenariosSemResultado: 1 }), /1 cenário\(s\) esperado\(s\) não rodaram · 1 aprovado\(s\) em tempo zero/);
  assert.equal(execucaoComFalha({ ...r, cenariosSuspeitos: 0 }), false);
  assert.equal(execucaoComFalha({ ...r, build: null }), false); // DRY_RUN
});

test('EVIDENCIA_TEMPO_MINIMO_MS: padrão 5 ms; 0 desliga; negativo vira 0', () => {
  assert.equal(carregarConfig({}).evidencia.tempoMinimoMs, 5);
  assert.equal(carregarConfig({ EVIDENCIA_TEMPO_MINIMO_MS: '0' }).evidencia.tempoMinimoMs, 0);
  assert.equal(carregarConfig({ EVIDENCIA_TEMPO_MINIMO_MS: '50' }).evidencia.tempoMinimoMs, 50);
  assert.equal(carregarConfig({ EVIDENCIA_TEMPO_MINIMO_MS: '-3' }).evidencia.tempoMinimoMs, 0);
});

test('painel: aprovado em tempo zero deixa o build amarelo', async () => {
  const { arquivos } = await lerPainel();
  const est = arquivos['js/estado.js'];
  const ini = est.indexOf('const semAprovado'), fn = est.indexOf('function estadoDaEtapa');
  const ctx = vm.createContext({});
  vm.runInContext(`${est.slice(ini, est.indexOf('\n}\n', fn) + 3)}; this.e = estadoDaEtapa;`, ctx);
  const f = { fim: true, etapa: 5, casosNovos: 3, gravados: 3, build: { resultado: 'SUCCESS' }, totais: { pass: 3, fail: 0, skip: 0 } };
  assert.equal(ctx.e(f, 3), 'feita');
  assert.equal(ctx.e({ ...f, cenariosSuspeitos: 1 }, 3), 'instavel');
});
