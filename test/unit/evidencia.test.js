// Evidência de que o teste rodou (ADR 0041): cenário esperado sem resultado segura a aprovação.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { casarResultados, execucaoComFalha, linhaDoResultado, resumoMarkdown, semEvidencia, situacaoDoFluxo } from '../../src/agentes/zeus.js';
import { lerPainel } from '../apoio/painel.js';

const cenarios = [
  { id: 'C1', nome: 'Login com sucesso', passos: [] },
  { id: 'C2', nome: 'Senha inválida mostra a mensagem', passos: [] },
  { id: 'C3', nome: 'Conta bloqueada após três tentativas', passos: [] },
];
const chaves = { C1: 'PROJ-T1', C2: 'PROJ-T2', C3: 'PROJ-T3' };

test('semEvidencia: conta o cenário que não apareceu no relatório e o esquema com exemplo faltando', () => {
  const casados = casarResultados(cenarios, chaves, [
    { nome: 'PROJ-T1 Login com sucesso', status: 'pass', duracao: 1 },
    { nome: 'PROJ-T2 Senha inválida mostra a mensagem', status: 'pass', duracao: 1 },
  ]);
  assert.equal(semEvidencia(casados), 1); // o C3 não rodou
  const esquema = [{ id: 'E1', nome: 'Login como <perfil>', esquema: true, exemplos: { cabecalho: ['perfil'], linhas: [['admin'], ['qa']] }, passos: [] }];
  const so1 = casarResultados(esquema, { E1: 'PROJ-T9' }, [{ nome: 'PROJ-T9 Login como admin', status: 'pass', duracao: 1 }]);
  assert.equal(semEvidencia(so1), 1); // 1 de 2 exemplos
  // pulado pelo executor não conta aqui: ele já deixa o build UNSTABLE
  assert.equal(semEvidencia(casarResultados(cenarios.slice(0, 1), chaves, [{ nome: 'PROJ-T1 Login com sucesso', status: 'skip', duracao: 0 }])), 0);
});

test('build verde com 2 de 3 cenários passando e 1 que não rodou: não aprova', () => {
  const r = { story: 'PROJ-1', titulo: 'Login', totais: { pass: 2, fail: 0, skip: 1, blocked: 0 }, build: { job: 'karate', numero: 7, resultado: 'SUCCESS' }, cenariosSemResultado: 1, resultados: [] };
  assert.equal(execucaoComFalha(r), true);
  assert.equal(situacaoDoFluxo('PROJ-1', r).situacao, 'falhas');
  assert.equal(situacaoDoFluxo('PROJ-1', r).cenariosSemResultado, 1);
  assert.match(linhaDoResultado('PROJ-1', r), /^✗ PROJ-1: 2 ok · 0 falha · 1 sem resultado · 1 cenário\(s\) esperado\(s\) não rodaram/);
  assert.match(resumoMarkdown(r), /⚠ 1 cenário\(s\) esperado\(s\) sem resultado no relatório/);
  // todos com resultado: aprova como antes
  assert.equal(execucaoComFalha({ ...r, totais: { pass: 3, fail: 0, skip: 0 }, cenariosSemResultado: 0 }), false);
  // DRY_RUN (sem build real): a regra não se aplica
  assert.equal(execucaoComFalha({ ...r, build: null }), false);
});

test('painel: cenário esperado que não rodou deixa o build amarelo', async () => {
  const { arquivos } = await lerPainel();
  const est = arquivos['js/estado.js'];
  const ini = est.indexOf('const semAprovado'), fn = est.indexOf('function estadoDaEtapa');
  const ctx = vm.createContext({});
  vm.runInContext(`${est.slice(ini, est.indexOf('\n}\n', fn) + 3)}; this.e = estadoDaEtapa;`, ctx);
  const f = { fim: true, etapa: 5, casosNovos: 3, gravados: 2, build: { resultado: 'SUCCESS' }, totais: { pass: 2, fail: 0, skip: 1 } };
  assert.equal(ctx.e(f, 3), 'feita');
  assert.equal(ctx.e({ ...f, cenariosSemResultado: 1 }, 3), 'instavel');
});
