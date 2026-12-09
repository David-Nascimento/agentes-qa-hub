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
