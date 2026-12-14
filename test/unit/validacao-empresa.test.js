// Correções da validação num Jira/Jenkins/Zephyr de empresa: cada regra com o seu teste.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import vm from 'node:vm';
import { carregarConfig, lerCamposProprios } from '../../src/core/config.js';
import { ehPastaDoJenkins, extrairCicloDoLog } from '../../src/integracoes/jenkins.js';
import { passosParaBddIngles } from '../../src/agentes/atena/feature.js';
import { criarAutolico } from '../../src/agentes/hermes/autolico.js';
import { criarEudoro } from '../../src/agentes/hermes/eudoro.js';
import { execucaoComFalha, linhaDoResultado, situacaoDoFluxo } from '../../src/agentes/zeus.js';
import { CATEGORIA_TESTES, decidirIncidentes } from '../../src/agentes/temis.js';
import { jobNaPasta } from '../../src/agentes/iris.js';
import { perguntarParametros, podePerguntar, respostaSimNao } from '../../src/core/perguntar.js';
import { lerPainel } from '../apoio/painel.js';

test('listas do .env aceitam vírgula ou ponto e vírgula', () => {
  const cfg = carregarConfig({ JENKINS_BRANCH: 'main; develop', ARGOS_GITHUB_REPOS: 'a/b,c/d;e/f', JENKINS_PERGUNTAR: 'SalvarEvidencias;Debug' });
  assert.deepEqual(cfg.jenkins.branches, ['main', 'develop']);
  assert.deepEqual(cfg.argos.repos, ['a/b', 'c/d', 'e/f']);
  assert.deepEqual(cfg.jenkins.perguntar, ['SalvarEvidencias', 'Debug']);
});

test('ZEPHYR_CUSTOM_FIELDS: pares com ; ou ,, valor com vírgula inteiro, true/false booleano', () => {
  assert.deepEqual(lerCamposProprios('Automatizado=true;Plataforma=Web'), { Automatizado: true, Plataforma: 'Web' });
  assert.deepEqual(lerCamposProprios('Automatizado=false, Componentes=API, Web, Sprint=12'), { Automatizado: false, Componentes: 'API, Web', Sprint: '12' });
  assert.deepEqual(lerCamposProprios(''), {});
  assert.deepEqual(carregarConfig({ ZEPHYR_CUSTOM_FIELDS: 'Automatizado=true' }).zephyr.camposProprios, { Automatizado: true });
});

test('ZEPHYR_CYCLE=auto: ciclo lido do log; o Argos não trata "auto" como ciclo', () => {
  const cfg = carregarConfig({ ZEPHYR_CYCLE: 'auto' });
  assert.equal(cfg.zephyr.cycle, '');
  assert.equal(cfg.zephyr.cicloAuto, true);
  assert.deepEqual(cfg.argos.ciclos, []);
  assert.equal(carregarConfig({ ZEPHYR_CYCLE: 'PROJ-C1' }).zephyr.cicloAuto, false);
  assert.equal(extrairCicloDoLog('[INFO] x\n[TEST_CYCLE] [PROJ-C12]\n...\n[TEST_CYCLE] [PROJ-C13]\nFinished: SUCCESS'), 'PROJ-C13');
  assert.equal(extrairCicloDoLog('[TEST_CYCLE] AB_2-C7 criado'), 'AB_2-C7');
  assert.equal(extrairCicloDoLog('Finished: SUCCESS'), null);
});

test('pasta do Jenkins: classe reconhecida e o job que roda dentro, pelo componente da story', () => {
  assert.ok(ehPastaDoJenkins('com.cloudbees.hudson.plugins.folder.Folder'));
  assert.ok(ehPastaDoJenkins('org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject'));
  assert.ok(!ehPastaDoJenkins('org.jenkinsci.plugins.workflow.job.WorkflowJob'));
  const jobs = ['Squad/api/main', 'Squad/web/main', 'Squad/web/develop', 'Outro/x'].map(job => ({ job }));
  assert.equal(jobNaPasta('Outro', {}, { jobs }).itens[0].job, 'Outro/x'); // um só: é esse, sem precisar de componente
  assert.equal(jobNaPasta('Squad', { componentes: ['Web'] }, { jobs, branches: ['main'] }).itens[0].job, 'Squad/web/main');
  assert.match(jobNaPasta('Squad', { key: 'P-1', componentes: [] }, { jobs }).erro, /pasta com 3 jobs/);
  assert.match(jobNaPasta('Vazia', {}, { jobs }).erro, /sem job que rode/);
});

test('BDD em inglês: só as palavras-chave do começo da linha mudam', () => {
  const pt = 'Dado que estou na página\nQuando digito "E-mail"\nE clico em Entrar\nMas nada acontece\nEntão vejo a mensagem\n\nExemplos:\n  | a |';
  assert.equal(passosParaBddIngles(pt), 'Given que estou na página\nWhen digito "E-mail"\nAnd clico em Entrar\nBut nada acontece\nThen vejo a mensagem\n\nExamples:\n  | a |');
  assert.equal(passosParaBddIngles('Dada a conta\nEntao entra'), 'Given a conta\nThen entra');
  assert.equal(passosParaBddIngles('Given já em inglês'), 'Given já em inglês');
});

const cfgBase = (extra = {}) => carregarConfig({ JIRA_URL: 'http://localhost:1', JIRA_TOKEN: 'x', JIRA_PROJECT: 'PROJ', ...extra });
const cenario = { id: 'C1', nome: 'Login ok', criterio: 'entra', passos: ['Dado a página', 'Quando entro', 'Então vejo o painel'] };

test('Autólico: campos próprios no caso e, se o Zephyr recusar o BDD em português, repete uma vez em inglês', async () => {
  const corpos = [];
  const jira = {
    criarCasoTeste: async corpo => {
      corpos.push(corpo);
      if (corpos.length === 1) throw Object.assign(new Error('Zephyr: HTTP 400 em POST /testcase {"message":"Invalid BDD Script"}'), { status: 400 });
      return { key: 'PROJ-T9' };
    },
  };
  const a = criarAutolico(cfgBase({ ZEPHYR_CUSTOM_FIELDS: 'Automatizado=true' }), jira);
  assert.deepEqual(await a.criarCasos([cenario], 'PROJ-1'), { C1: 'PROJ-T9' });
  assert.equal(corpos.length, 2);
  assert.match(corpos[0].testScript.text, /^Dado a página/);
  assert.match(corpos[1].testScript.text, /^Given a página\nWhen entro\nThen vejo o painel$/);
  assert.deepEqual(corpos[1].customFields, { Automatizado: true });
  // outro 400 (campo obrigatório) não é BDD: não repete
  const outro = criarAutolico(cfgBase(), { criarCasoTeste: async () => { throw Object.assign(new Error('HTTP 400 campo Plataforma obrigatório'), { status: 400 }); } });
  await assert.rejects(outro.criarCasos([cenario], 'PROJ-1'), /Plataforma/);
});

test('Eudoro: liga o ciclo à story com projectKey e name (lê antes); já ligado não escreve; DRY_RUN só simula', async () => {
  const chamadas = [];
  const jira = {
    lerCiclo: async c => { chamadas.push(['GET', c]); return { key: c, projectKey: 'PROJ', name: 'Regressivo', issueKey: c === 'PROJ-C2' ? 'PROJ-1' : undefined }; },
    atualizarCiclo: async (c, corpo) => { chamadas.push(['PUT', c, corpo]); return {}; },
  };
  const e = criarEudoro(cfgBase(), jira);
  assert.deepEqual(await e.vincularCiclo('PROJ-1', 'PROJ-C1'), { vinculado: true });
  assert.deepEqual(chamadas.at(-1), ['PUT', 'PROJ-C1', { projectKey: 'PROJ', name: 'Regressivo', issueKey: 'PROJ-1' }]);
  assert.deepEqual(await e.vincularCiclo('PROJ-1', 'PROJ-C2'), { vinculado: true, jaEstava: true });
  assert.equal(chamadas.filter(c => c[0] === 'PUT').length, 1);
  assert.deepEqual(await criarEudoro(cfgBase({ DRY_RUN: 'true' }), jira).vincularCiclo('PROJ-1', 'PROJ-C1'), { simulado: true });
  assert.deepEqual(await e.vincularCiclo('PROJ-1', ''), { vinculado: false, motivo: 'sem ciclo' });
});

test('Zeus: UNSTABLE, FAILURE ou build real sem teste aprovado e com teste pulado nunca é "ok"', () => {
  const r = (totais, resultado = 'SUCCESS') => ({ totais: { pass: 0, fail: 0, skip: 0, blocked: 0, ...totais }, build: resultado ? { resultado } : null });
  assert.equal(execucaoComFalha(r({ pass: 3 })), false);
  assert.equal(execucaoComFalha(r({ pass: 3, fail: 1 }, 'UNSTABLE')), true);
  assert.equal(execucaoComFalha(r({ pass: 3 }, 'UNSTABLE')), true);   // o Jenkins disse UNSTABLE
  assert.equal(execucaoComFalha(r({ skip: 5 }, 'UNSTABLE')), true);    // 0 ok · 0 falha · 5 sem resultado
  assert.equal(execucaoComFalha(r({ skip: 5 })), true);                // mesmo com o build verde
  assert.equal(execucaoComFalha(r({ skip: 5 }, null)), false);         // simulado (DRY_RUN): sem build real
  assert.equal(execucaoComFalha(r({ pass: 2, skip: 1 })), false);      // pulado com aprovado: o resultado já diz
  assert.equal(situacaoDoFluxo('P-1', r({ skip: 5 }, 'UNSTABLE')).situacao, 'falhas');
  assert.equal(situacaoDoFluxo('P-1', r({ pass: 3 })).situacao, 'ok');
  assert.match(linhaDoResultado('P-1', r({ skip: 5 }, 'UNSTABLE')), /^✗ P-1: 0 ok · 0 falha · 5 sem resultado · build UNSTABLE/);
});

test('Têmis: build UNSTABLE, FAILURE ou ABORTED abre incidente de testes; só fecha com evidência de SUCCESS', () => {
  const build = (resultado, extra = {}) => ({ tipo: 'build', story: 'P-1', job: 'karate', numero: 12, resultado, pass: 3, fail: 1, ...extra });
  const d = decidirIncidentes([], build('UNSTABLE'));
  assert.equal(d.abrir.categoria, CATEGORIA_TESTES);
  assert.equal(d.abrir.etapa, 4);
  assert.equal(d.abrir.ambiente, false);
  assert.match(d.abrir.msg, /karate #12 terminou UNSTABLE \(3 ok · 1 falha\)/);
  assert.ok(decidirIncidentes([], build('ABORTED')).abrir);
  assert.ok(!decidirIncidentes([], build('SUCCESS')).abrir);
  assert.ok(!decidirIncidentes([], build('SIMULADO')).abrir);
  const aberto = [{ id: 7, story: 'P-1', etapa: 4, categoria: CATEGORIA_TESTES, ambiente: false, job: 'karate' }];
  // o fluxo seguir para a etapa 5 ou terminar sem SUCCESS não fecha
  assert.deepEqual(decidirIncidentes(aberto, { tipo: 'etapa', story: 'P-1', etapa: 5 }), {});
  assert.deepEqual(decidirIncidentes(aberto, { tipo: 'fluxo_fim', story: 'P-1', buildResultado: 'UNSTABLE' }), {});
  assert.deepEqual(decidirIncidentes(aberto, build('SUCCESS', { job: 'outro-job' })), {});
  assert.deepEqual(decidirIncidentes(aberto, { ...build('SUCCESS'), story: 'P-2' }), {});
  // fecha: build SUCCESS do mesmo job e story, ou a story terminar SUCCESS
  assert.deepEqual(decidirIncidentes(aberto, build('SUCCESS')).fechar, [7]);
  assert.deepEqual(decidirIncidentes(aberto, { tipo: 'fluxo_fim', story: 'P-1', buildResultado: 'SUCCESS' }).fechar, [7]);
  // o mesmo build ruim de novo substitui o anterior (não duplica)
  assert.deepEqual(decidirIncidentes(aberto, build('UNSTABLE')).substituir, [7]);
  // incidente de ambiente (Jenkins fora) continua fechando quando um build roda, mesmo UNSTABLE
  const ambiente = [{ id: 8, story: 'P-9', etapa: 4, categoria: 'acesso', ambiente: true, job: 'karate' }];
  assert.deepEqual(decidirIncidentes(ambiente, { tipo: 'etapa', story: 'P-1', etapa: 5 }).fechar, [8]);
});

test('perguntas no terminal: só com TTY e fora da esteira; sem terminal vale o padrão', async () => {
  assert.equal(respostaSimNao('s', false), true);
  assert.equal(respostaSimNao('Sim', false), true);
  assert.equal(respostaSimNao('não', true), false);
  assert.equal(respostaSimNao('', true), true);
  assert.equal(respostaSimNao('talvez', false), false);
  const tty = () => Object.assign(new PassThrough(), { isTTY: true });
  assert.equal(podePerguntar({}, { entrada: tty(), saida: tty(), env: {} }), true);
  assert.equal(podePerguntar({}, { entrada: tty(), saida: tty(), env: { BUILD_NUMBER: '12' } }), false); // Jenkins
  assert.equal(podePerguntar({ perguntar: false }, { entrada: tty(), saida: tty(), env: {} }), false);
  assert.equal(podePerguntar({}, { entrada: new PassThrough(), saida: tty(), env: {} }), false);
  // JENKINS_PERGUNTAR sem terminal: não pergunta, o job usa o padrão dele
  assert.deepEqual(await perguntarParametros({ jenkins: { perguntar: ['SalvarEvidencias'] } }, {}, { entrada: new PassThrough(), saida: new PassThrough(), env: {} }), {});
  // com terminal: a resposta vira true/false; o que veio no --param não é perguntado
  const entrada = tty(), saida = tty();
  const p = perguntarParametros({ jenkins: { perguntar: ['SalvarEvidencias', 'Debug'] } }, { Debug: 'false' }, { entrada, saida, env: {} });
  setImmediate(() => entrada.write('s\n'));
  assert.deepEqual(await p, { SalvarEvidencias: 'true' });
});

test('painel: UNSTABLE amarelo, FAILURE vermelho, casos e gravação puladas em cinza', async () => {
  const { arquivos } = await lerPainel();
  const est = arquivos['js/estado.js'];
  const ini = est.indexOf('const semAprovado'), fn = est.indexOf('function estadoDaEtapa');
  const ctx = vm.createContext({});
  vm.runInContext(`${est.slice(ini, est.indexOf('\n}\n', fn) + 3)}; this.e = estadoDaEtapa;`, ctx);
  const todas = f => [0, 1, 2, 3, 4].map(i => ctx.e(f, i)).join(',');
  const fim = { fim: true, etapa: 5, casosNovos: 2, casosReuso: 0, gravados: 2, build: { resultado: 'SUCCESS' } };
  assert.equal(todas(fim), 'feita,feita,feita,feita,feita');
  assert.equal(todas({ ...fim, build: { resultado: 'UNSTABLE' } }), 'feita,feita,feita,instavel,feita');
  assert.equal(todas({ ...fim, build: { resultado: 'FAILURE' } }), 'feita,feita,feita,erro,feita');
  assert.equal(todas({ ...fim, casosNovos: 0, gravados: 0 }), 'feita,feita,falta,feita,falta');
  assert.equal(todas({ ...fim, parcial: 'executar', etapa: 4 }), 'feita,feita,feita,feita,falta');
  // 0 ok com teste pulado: amarelo mesmo com o build verde
  assert.equal(todas({ ...fim, totais: { pass: 0, fail: 0, skip: 5 } }), 'feita,feita,feita,instavel,feita');
  // evento antigo (sem "gravados"): continua verde
  assert.equal(todas({ ...fim, gravados: null }), 'feita,feita,feita,feita,feita');
});

test('agentes-qa fora do hub: shebang com --experimental-sqlite, binário no package.json e o .env certo', async () => {
  const { readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const { RAIZ_DO_HUB, envParaCarregar, saidaDoHub } = await import('../../src/core/config.js');
  const cli = await readFile(new URL('../../src/cli/index.js', import.meta.url), 'utf8');
  assert.equal(cli.split('\n')[0], '#!/usr/bin/env -S node --disable-warning=ExperimentalWarning --experimental-sqlite');
  const pkg = JSON.parse(await readFile(new URL('../../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.bin['agentes-qa'], 'src/cli/index.js');
  assert.equal(pkg.name, 'agentes-qa-hub');
  assert.equal(JSON.parse(await readFile(join(RAIZ_DO_HUB, 'package.json'), 'utf8')).name, 'agentes-qa-hub');
  assert.equal(saidaDoHub('agentes.db'), join(RAIZ_DO_HUB, 'saida', 'agentes.db'));
  const raiz = '/hub', proj = '/automacao';
  const tem = (...arqs) => a => arqs.includes(a);
  // no projeto de automação sem .env: o do hub
  assert.deepEqual(envParaCarregar({ existe: tem(join(raiz, 'infra/env/.env')), cwd: proj, raiz }), { arquivo: join(raiz, 'infra/env/.env'), doHub: true });
  // o projeto tem o dele: vale o dele
  assert.equal(envParaCarregar({ existe: tem(join(proj, 'infra/env/.env'), join(raiz, 'infra/env/.env')), cwd: proj, raiz }).arquivo, join(proj, 'infra/env/.env'));
  // .env antigo na raiz: vale, com aviso
  assert.deepEqual(envParaCarregar({ existe: tem(join(proj, '.env')), cwd: proj, raiz }), { arquivo: join(proj, '.env'), legado: true });
  // dentro do próprio hub sem .env: nada (o mock e os padrões)
  assert.equal(envParaCarregar({ existe: tem(), cwd: raiz, raiz }), null);
});

test('pasta ou sigla do Jenkins sem componente: o job com o nome da pasta, main antes de develop', () => {
  const jobs = ['SIGLA/sigla-api/develop', 'SIGLA/sigla-api/main', 'SIGLA/docs/main'].map(job => ({ job }));
  const r = jobNaPasta('SIGLA', { componentes: [] }, { jobs, branches: ['main', 'master', 'develop'] });
  assert.equal(r.itens[0].job, 'SIGLA/sigla-api/main');
  assert.match(r.itens[0].motivo, /pelo nome, branch main/);
  // componente que resolve vem antes do nome
  assert.equal(jobNaPasta('SIGLA', { componentes: ['docs'] }, { jobs, branches: ['main'] }).itens[0].job, 'SIGLA/docs/main');
});
