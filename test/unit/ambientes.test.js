// ADR 0019: adaptar o projeto a outros ambientes (perfis de .env, job pelo componente, casamento tolerante, rede)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aplicarAmbiente, carregarConfig, lerArquivoEnv } from '../../src/core/config.js';
import { jobDinamico, resolverJobs, slugDoComponente } from '../../src/agentes/iris.js';
import { casarResultados, variantesDoTeste } from '../../src/agentes/zeus.js';
import { tipoDeFalhaDeRede } from '../../src/core/http.js';
import { orientar } from '../../src/core/erros.js';
import { conexoesTexto, diagnosticarConexoes } from '../../src/agentes/temis.js';

test('lerArquivoEnv: comentários, aspas, export e BOM', () => {
  const v = lerArquivoEnv('﻿# Empresa\nJENKINS_URL=https://jenkins.empresa  # comentário\nexport JIRA_PROJECT=GACC\nJIRA_TOKEN="a#b c"\nVAZIO=\nlixo\n');
  assert.deepEqual(v, { JENKINS_URL: 'https://jenkins.empresa', JIRA_PROJECT: 'GACC', JIRA_TOKEN: 'a#b c', VAZIO: '' });
});

test('aplicarAmbiente: .env.<nome> por cima do .env, só nas chaves dele; sem arquivo, erro com o que fazer', () => {
  const env = { JENKINS_URL: 'http://localhost:8080', JIRA_PROJECT: 'PROJ' };
  const r = aplicarAmbiente('Empresa', { env, ler: arq => (arq === 'infra/env/.env.empresa' ? 'JENKINS_URL=https://jenkins.empresa\nJENKINS_JOB=auto\n' : null) });
  assert.deepEqual(r, { ambiente: 'empresa', arquivo: 'infra/env/.env.empresa', chaves: ['JENKINS_URL', 'JENKINS_JOB'] });
  assert.deepEqual(env, { JENKINS_URL: 'https://jenkins.empresa', JIRA_PROJECT: 'PROJ', JENKINS_JOB: 'auto', AMBIENTE: 'empresa' });
  assert.equal(carregarConfig(env).ambiente, 'empresa');
  assert.throws(() => aplicarAmbiente('hml', { env: {}, ler: () => null }), e => e.categoria === 'configuracao' && /infra\/env\/\.env\.hml/.test(e.acao));
  // perfil ainda na raiz (antes da pasta infra, ADR 0038): vale, e diz para mover
  const antigo = aplicarAmbiente('cloud', { env: {}, ler: arq => (arq === '.env.cloud' ? 'JIRA_PROJECT=KAN\n' : null) });
  assert.deepEqual([antigo.arquivo, antigo.mover], ['.env.cloud', '.env.cloud → infra/env/.env.cloud']);
  assert.deepEqual(aplicarAmbiente('', { env: {}, ler: () => '' }).chaves, []);
});

const JOBS = ['karate-api-framework', 'qa/ruby-e2e', 'Projetos/auten/develop', 'Projetos/auten/main', 'Projetos/gacc-gcli/main', 'Projetos/portal/web/e2e/main', 'Projetos/portal/web/e2e/release-1.2'].map(job => ({ job }));

test('resolverJobs auto: pasta com o nome do componente, sem acento nem caixa, branch preferida', () => {
  const r = resolverJobs('auto', { key: 'GACC-1', componentes: ['Auten', 'GACC GCLI'] }, { jobs: JOBS });
  assert.deepEqual(r.itens.map(i => [i.componente, i.job]), [['Auten', 'Projetos/auten/main'], ['GACC GCLI', 'Projetos/gacc-gcli/main']]);
  assert.equal(r.itens[0].motivo, 'pasta auten, branch main');
  assert.equal(resolverJobs('auto', { componentes: ['auten'] }, { jobs: JOBS, branches: ['develop'] }).itens[0].job, 'Projetos/auten/develop');
  // pasta funda (5 níveis)
  assert.equal(resolverJobs('auto', { componentes: ['e2e'] }, { jobs: JOBS }).itens[0].job, 'Projetos/portal/web/e2e/main');
});

test('resolverJobs modelo {componente}: confere no Jenkins; sem lista, usa o nome como está', () => {
  assert.deepEqual(resolverJobs('Projetos/{componente}/main', { componentes: ['GACC GCLI'] }, { jobs: JOBS }).itens.map(i => i.job), ['Projetos/gacc-gcli/main']);
  assert.equal(resolverJobs('Projetos/{componente}/main', { componentes: ['Auten'] }).itens[0].job, 'Projetos/Auten/main');
  const x = resolverJobs('Projetos/{componente}/main', { componentes: ['xpto'] }, { jobs: JOBS });
  assert.match(x.erro, /xpto: Projetos\/xpto\/main não existe no Jenkins/);
});

test('resolverJobs: exceções em JENKINS_JOBS_COMPONENTES, story sem componente e ambíguo', () => {
  assert.equal(resolverJobs('auto', { componentes: ['Portal Web'] }, { jobs: JOBS, mapa: { 'portal-web': 'Projetos/portal/web/e2e/main' } }).itens[0].job, 'Projetos/portal/web/e2e/main');
  const sem = resolverJobs('auto', { key: 'GACC-9', componentes: [] }, { jobs: JOBS });
  assert.match(sem.erro, /GACC-9 não tem componente/);
  assert.match(sem.acao, /JENKINS_JOB=<caminho>/);
  const amb = resolverJobs('auto', { componentes: ['e2e'] }, { jobs: JOBS, branches: ['hotfix'] });
  assert.match(amb.erro, /2 jobs possíveis/);
  assert.match(amb.acao, /JENKINS_BRANCH/);
  assert.equal(jobDinamico('auto'), true);
  assert.equal(jobDinamico('Projetos/{componente}/main'), true);
  assert.equal(jobDinamico('karate-api-tests'), false);
  assert.equal(slugDoComponente('GACC – GCLI '), 'gacc-gcli');
});

test('variantesDoTeste: Karate [1.1:7], Cenário:, outline [2], Playwright >, Cypress --, pytest ::', () => {
  assert.deepEqual(variantesDoTeste('[1.1:7] Login com sucesso'), ['login com sucesso']);
  assert.deepEqual(variantesDoTeste('Cenário: Login com sucesso [2]'), ['login com sucesso']);
  assert.ok(variantesDoTeste('login.spec.ts > Login > Login com sucesso').includes('login com sucesso'));
  assert.ok(variantesDoTeste('Login -- Login com sucesso').includes('login com sucesso'));
  assert.ok(variantesDoTeste('tests/test_login.py::test_login_com_sucesso').includes('login com sucesso'));
});

test('casarResultados: chave em minúsculas ou com _, e nomes do Karate com posição', () => {
  const cen = [{ id: 'A', nome: 'Login com sucesso' }, { id: 'B', nome: 'Senha inválida' }, { id: 'C', nome: 'Conta bloqueada após 3 tentativas' }];
  const ch = { A: 'GACC-T10', B: 'GACC-T11', C: 'GACC-T12' };
  const r = casarResultados(cen, ch, [
    { nome: 'test_gacc_t10_login', status: 'pass', duracao: 1 },
    { nome: '[1.2:14] Senha invalida', status: 'fail', duracao: 1, erro: 'x' },
    { nome: 'Login > Conta bloqueada após 3 tentativas', status: 'pass', duracao: 1 },
  ]);
  assert.deepEqual(r.map(x => [x.chave, x.status, x.teste]), [
    ['GACC-T10', 'pass', 'test_gacc_t10_login'],
    ['GACC-T11', 'fail', '[1.2:14] Senha invalida'],
    ['GACC-T12', 'pass', 'Login > Conta bloqueada após 3 tentativas'],
  ]);
  // GACC-T1 não pode casar com GACC-T10
  assert.equal(casarResultados([{ id: 'A', nome: 'x' }], { A: 'GACC-T1' }, [{ nome: 'GACC-T10 y', status: 'pass' }])[0].encontrado, false);
});

test('rede: certificado, endereço, proxy e tempo têm o "o que fazer" certo', () => {
  assert.equal(tipoDeFalhaDeRede('SELF_SIGNED_CERT_IN_CHAIN'), 'certificado');
  assert.equal(tipoDeFalhaDeRede('UNABLE_TO_VERIFY_LEAF_SIGNATURE'), 'certificado');
  assert.equal(tipoDeFalhaDeRede('ENOTFOUND'), 'endereco');
  assert.equal(tipoDeFalhaDeRede('UND_ERR_CONNECT_TIMEOUT'), 'tempo');
  assert.equal(tipoDeFalhaDeRede('ECONNRESET'), 'proxy');
  const e = (msg, falhaRede) => Object.assign(new Error(msg), { falhaRede });
  assert.match(orientar(e('Jira: certificado não confiável em https://jira.empresa (SELF_SIGNED_CERT_IN_CHAIN)', 'certificado')).acao, /NODE_EXTRA_CA_CERTS/);
  assert.doesNotMatch(orientar(e('Jira: certificado não confiável em https://jira.empresa (X)', 'certificado')).acao, /REJECT_UNAUTHORIZED=0"/);
  assert.match(orientar(e('Jenkins: sem conexão com https://jenkins.empresa (UND_ERR_CONNECT_TIMEOUT)', 'tempo')).acao, /NODE_USE_ENV_PROXY/);
  assert.match(orientar(e('Jira: sem conexão com https://jira.empresa (ENOTFOUND)', 'endereco')).acao, /JIRA_URL.*VPN/);
});

test('diagnosticarConexoes: cada sistema com a causa; Jenkins anônimo conta como problema', async () => {
  const cfg = carregarConfig({ JIRA_URL: 'http://localhost:8089', JENKINS_URL: 'http://localhost:8089', ZEPHYR_CYCLE: 'C1' });
  const erro = Object.assign(new Error('Jira: login recusado'), { status: 401 });
  const linhas = await diagnosticarConexoes(cfg, {
    jira: { eu: async () => ({ displayName: 'David' }), zephyrOk: async () => { throw erro; } },
    jenkins: { eu: async () => ({ name: 'anonymous', anonymous: true }), listarJobs: async () => [{ job: 'a' }] },
  });
  assert.deepEqual(linhas.map(l => [l.sistema, l.ok]), [['Jira', true], ['Zephyr', false], ['Jenkins', false], ['Jenkins · jobs', true]]);
  assert.match(linhas[1].acao, /JIRA_TOKEN/);
  assert.match(linhas[2].acao, /API token/);
  const t = conexoesTexto(linhas, 'empresa');
  assert.match(t, /^Conexões · ambiente empresa/);
  assert.match(t, /2 de 4 com problema/);
});
