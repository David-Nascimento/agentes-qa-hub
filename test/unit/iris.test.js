// Camadas: resultado combinado e cobertura (funções puras).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { casarCamadas, cobertura, coberturaMarkdown } from '../../src/agentes/iris.js';
import { lerFeature } from '../../src/agentes/atena/feature.js';
import { lerCamada } from '../../src/core/config.js';

const cenarios = [
  { id: 'a', nome: 'Login com sucesso', camadas: ['api', 'web', 'app'] },
  { id: 'b', nome: 'Senha errada mostra mensagem', camadas: ['web'] },
  { id: 'c', nome: 'Recuperar senha' },
];
const chaves = { a: 'P-T1', b: 'P-T2', c: 'P-T3' };
const exec = (camada, casos) => ({ camada, rotulo: camada, onde: camada, origem: camada, ref: '#1', build: { casos, resultado: casos.some(c => c.status === 'fail') ? 'UNSTABLE' : 'SUCCESS', numero: 1 } });

test('casarCamadas: falha em qualquer camada derruba o cenário; erro diz a camada', () => {
  const r = casarCamadas(cenarios, chaves, [
    exec('api', [{ nome: 'P-T1 Login com sucesso', status: 'pass', duracao: 1 }]),
    exec('web', [{ nome: 'Login › P-T1 Login com sucesso', status: 'pass', duracao: 2 }, { nome: 'P-T2 Senha errada', status: 'fail', duracao: 1, erro: 'texto diferente' }, { nome: 'Extra', status: 'pass', duracao: 1 }]),
    { camada: 'app', rotulo: 'local', erro: 'emulador não subiu' },
  ]);
  assert.deepEqual(r.map(x => x.status), ['pass', 'fail', 'skip']);
  assert.equal(r[0].duracao, 3);
  assert.equal(r[1].erro, '[web] texto diferente');
  assert.match(r[2].erro, /não encontrado em nenhuma camada \(api, web, app\)/);
});

test('cobertura: por camada, sem cenário, sem resultado e esperada pelas tags', () => {
  const execs = [
    exec('api', [{ nome: 'P-T1 Login com sucesso', status: 'pass', duracao: 1 }]),
    exec('web', [{ nome: 'P-T1 x', status: 'pass', duracao: 1 }, { nome: 'P-T2 y', status: 'fail', duracao: 1, erro: 'e' }, { nome: 'Extra', status: 'pass', duracao: 1 }]),
    { camada: 'app', rotulo: 'local', erro: 'emulador não subiu' },
  ];
  const r = casarCamadas(cenarios, chaves, execs);
  const c = cobertura(r, execs);
  assert.deepEqual(c.camadas.map(x => x.erro || `${x.pass}/${x.fail}/${x.semCenario}`), ['1/0/0', '1/1/1', 'emulador não subiu']);
  assert.deepEqual(c.semCobertura.map(x => x.chave), ['P-T3']);
  assert.deepEqual(c.faltando.map(x => `${x.chave}@${x.camada}`), ['P-T1@app']);
  const md = coberturaMarkdown(r, c);
  assert.match(md, /\| P-T1 \| Login com sucesso \| ✅ \| ✅ \| ⚠️ falta \|/);
  assert.match(md, /\| app \| local \| — \| — \| ⛔ não rodou: emulador não subiu \|/);
});

test('tags @api @web @app (@mobile vale como app) no cenário e na Funcionalidade', () => {
  const f = lerFeature(`# language: pt
@PROJ-1 @web
Funcionalidade: Login

  @app
  Cenário: Login com sucesso
    Dado x
    Quando y
    Então z

  @mobile @api
  Cenário: Senha errada
    Dado x
    Quando y
    Então z
`, 'PROJ-1');
  assert.deepEqual(f.cenarios.map(c => c.camadas), [['web', 'app'], ['web', 'app', 'api']]);
});

test('lerCamada: variáveis por camada, com o JENKINS_JOB global de reserva', () => {
  const c = lerCamada({ EXECUTOR_WEB: 'GitHub', EXECUTOR_WEB_GITHUB_REPO: 'org/web', EXECUTOR_WEB_GITHUB_WORKFLOW: 'e2e.yml', JENKINS_JOB: 'k' }, 'Web');
  assert.deepEqual([c.nome, c.tipo, c.github.repo, c.github.ref, c.jenkinsJob], ['web', 'github', 'org/web', 'main', 'k']);
});

// ---------------------------------------------------------------- plano das camadas (ADR 0018)
import { escolherCamadas, planoMarkdown } from '../../src/agentes/iris.js';
import { camadasDeclaradas, lerRegras } from '../../src/core/config.js';
import { valoresDoCampo } from '../../src/agentes/hermes.js';

const tres = ['api', 'web', 'app'].map(nome => ({ nome, quando: [] }));

test('plano: componente, label e tags escolhem as camadas, sem acento nem maiúscula', () => {
  const p = escolherCamadas({ componentes: ['Aplicativo', 'Portal Web'], labels: ['Backend'] }, [{ camadas: ['app'] }], tres);
  assert.equal(p.origem, 'sinais');
  assert.deepEqual(p.escolhidas.map(c => [c.nome, c.motivos]), [['api', ['label Backend']], ['web', ['componente Portal Web']], ['app', ['tag @app']]]);
  assert.deepEqual(p.puladas, []);
});

test('plano: só o que a story pede roda; o resto fica fora com o motivo', () => {
  const p = escolherCamadas({ labels: ['mobile'] }, [], tres);
  assert.deepEqual(p.escolhidas.map(c => c.nome), ['app']);
  assert.deepEqual(p.puladas.map(c => [c.nome, c.motivo]), [['api', 'nenhum sinal da story para esta camada'], ['web', 'nenhum sinal da story para esta camada']]);
  assert.match(planoMarkdown(p), /\| app \| sim \| label mobile \|[\s\S]*\| api \| não \|/);
});

test('plano: palavra parecida não casa (rapida não é api; webhook não é web)', () => {
  const p = escolherCamadas({ labels: ['entrega-rapida', 'webhook'] }, [], tres);
  assert.equal(p.origem, 'todas');
  assert.equal(p.escolhidas.length, 3);
  assert.match(p.escolhidas[0].motivos[0], /nenhum sinal casou/);
});

test('plano: sem sinal roda todas (padrão) ou nenhuma (IRIS_SEM_SINAL=nenhuma)', () => {
  assert.deepEqual(escolherCamadas({}, [], tres).escolhidas.map(c => c.nome), ['api', 'web', 'app']);
  const n = escolherCamadas({}, [], tres, { semSinal: 'nenhuma' });
  assert.equal(n.escolhidas.length, 0);
  assert.equal(n.puladas.length, 3);
});

test('plano: --camadas manda, inclusive "todas", e aponta nome que não existe', () => {
  const p = escolherCamadas({ labels: ['api'] }, [], tres, { pedido: ['Web', 'APP'] });
  assert.deepEqual([p.origem, p.escolhidas.map(c => c.nome)], ['pedido', ['web', 'app']]);
  assert.deepEqual(escolherCamadas({}, [], tres, { pedido: 'todas' }).escolhidas.length, 3);
  assert.deepEqual(escolherCamadas({}, [], tres, { pedido: ['desktop'] }).desconhecidas, ['desktop']);
});

test('plano: regras próprias da camada (QUANDO) trocam o padrão pelo nome', () => {
  const app = { nome: 'app', quando: lerRegras('componente:App Mobile, label:android') };
  const camadas = [{ nome: 'api', quando: [] }, app];
  assert.deepEqual(escolherCamadas({ componentes: ['App Mobile'] }, [], camadas).escolhidas.map(c => c.nome), ['app']);
  // a regra é por tipo: uma label "App Mobile" não casa com componente:App Mobile
  assert.equal(escolherCamadas({ labels: ['App Mobile'] }, [], camadas).origem, 'todas');
  // e "app" sozinho já não basta, porque a camada tem regras próprias
  assert.equal(escolherCamadas({ labels: ['app'] }, [], camadas).origem, 'todas');
});

test('plano: tag de camada que não existe no .env aparece como desconhecida', () => {
  const p = escolherCamadas({}, [{ camadas: ['web'] }, { camadas: ['app'] }], [{ nome: 'web', quando: [] }]);
  assert.deepEqual([p.escolhidas.map(c => c.nome), p.desconhecidas], [['web'], ['app']]);
});

test('config: EXECUTOR_<C> declara a camada sem precisar de CAMADAS; QUANDO vira regra', () => {
  const e = { EXECUTOR: 'junit', EXECUTOR_JUNIT: 'x.xml', EXECUTOR_GITHUB_REPO: 'a/b', EXECUTOR_IOS: 'local', EXECUTOR_APP: 'local', EXECUTOR_WEB: 'github', EXECUTOR_API: '', EXECUTOR_APP_QUANDO: 'tag:@mobile,label:android' };
  assert.deepEqual(camadasDeclaradas(e), ['web', 'app', 'ios']); // ordem estável, vazia não conta
  assert.deepEqual(lerCamada(e, 'app').quando, [{ tipo: 'tag', valor: '@mobile' }, { tipo: 'label', valor: 'android' }]);
});

test('Hermes: campo próprio da camada em texto, lista ou opções do Jira', () => {
  assert.deepEqual(valoresDoCampo('Web, App'), ['Web', 'App']);
  assert.deepEqual(valoresDoCampo([{ value: 'API' }, { name: 'Web' }]), ['API', 'Web']);
  assert.deepEqual(valoresDoCampo({ value: 'App' }), ['App']);
  assert.deepEqual(valoresDoCampo(null), []);
});
