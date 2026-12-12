// Jano (ADR 0025): agentes registrados entram no fluxo do Zeus por comando ou por URL.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, mkdir, readFile, rm, writeFile, copyFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { chamarAgente, lerRegistro, montarEntrada, validarDefinicao } from '../../src/agentes/jano.js';

let mock, base, pasta;
before(async () => {
  mock = criarMock({});
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  base = `http://127.0.0.1:${mock.servidor.address().port}`;
  pasta = await mkdtemp(join(tmpdir(), 'agentes-jano-'));
});
after(async () => { mock.servidor.close(); await rm(pasta, { recursive: true, force: true }); });
const env = extra => ({
  JIRA_URL: base, JIRA_TOKEN: 't-123456', JIRA_PROJECT: 'PROJ', ZEPHYR_CYCLE: 'PROJ-C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't-654321',
  JENKINS_JOB: 'karate', POLL_MS: '10', TEMIS_SILENCIOSA: 'true', ...extra,
});
const node = codigo => `node -e ${JSON.stringify(codigo)}`;
const def = extra => validarDefinicao({ nome: 'Teste', ponto: 'cenarios', ...extra }).def;

test('comando: recebe JSON no stdin e devolve o parecer (logs antes do JSON são aceitos)', async () => {
  const d = def({ comando: node("let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{const e=JSON.parse(t);console.log('log qualquer');console.log(JSON.stringify({status:'alerta',resumo:e.story.key+' '+e.cenarios.length,itens:[{nome:'x',status:'ok'}]}))})") });
  const r = await chamarAgente(d, montarEntrada(d, 'cenarios', { story: { key: 'P-9', titulo: 't' }, cenarios: [{ id: 'a', titulo: 'b' }] }));
  assert.equal(r.status, 'alerta');
  assert.equal(r.resumo, 'P-9 1');
  assert.equal(r.itens.length, 1);
});

test('comando: tempo-limite, código de saída e saída sem JSON viram falha com o motivo', async () => {
  const lento = await chamarAgente(def({ comando: node('setTimeout(()=>{},5000)'), tempoLimiteS: 1 }), {});
  assert.match(lento.resumo, /tempo-limite de 1s/);
  const quebra = await chamarAgente(def({ comando: node("console.error('arquivo de regras não encontrado');process.exit(3)") }), {});
  assert.match(quebra.resumo, /código 3: arquivo de regras não encontrado/);
  const semJson = await chamarAgente(def({ comando: node("console.log('feito')") }), {});
  assert.match(semJson.resumo, /não devolveu JSON/);
});

test('URL: POST com JSON, token do .env no cabeçalho (nunca no parecer) e HTTP de erro vira falha', async () => {
  const vistos = [];
  const srv = createServer((req, res) => {
    let t = ''; req.on('data', d => (t += d)).on('end', () => {
      vistos.push({ auth: req.headers.authorization, corpo: JSON.parse(t) });
      if (req.url === '/quebra') { res.writeHead(500); return res.end('x'); }
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ status: 'ok', resumo: 'tudo certo' }));
    });
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  const u = `http://127.0.0.1:${srv.address().port}`;
  process.env.JANO_TESTE_TOKEN = 'tok-ficticio-1';
  try {
    const r = await chamarAgente(def({ url: `${u}/parecer`, tokenEnv: 'JANO_TESTE_TOKEN' }), { versao: 1 });
    assert.equal(r.status, 'ok');
    assert.equal(vistos[0].auth, 'Bearer tok-ficticio-1');
    assert.deepEqual(vistos[0].corpo, { versao: 1 });
    const q = await chamarAgente(def({ url: `${u}/quebra` }), {});
    assert.match(q.resumo, /HTTP 500/);
    const sem = await chamarAgente(def({ url: `${u}/parecer`, tokenEnv: 'JANO_TOKEN_QUE_NAO_EXISTE' }), {});
    assert.match(sem.resumo, /JANO_TOKEN_QUE_NAO_EXISTE vazio/);
  } finally { srv.close(); delete process.env.JANO_TESTE_TOKEN; }
});

test('lerRegistro: lê registro/*.json, ignora exemplos/ e avisa sobre arquivo inválido ou nome repetido', async () => {
  const reg = join(pasta, 'reg1');
  await mkdir(join(reg, 'exemplos'), { recursive: true });
  await writeFile(join(reg, 'a.json'), JSON.stringify({ nome: 'Ares', ponto: 'cenarios', comando: 'x' }));
  await writeFile(join(reg, 'b.json'), '{ quebrado');
  await writeFile(join(reg, 'c.json'), JSON.stringify({ nome: 'ares', ponto: 'fim', comando: 'y' }));
  await writeFile(join(reg, 'exemplos', 'd.json'), JSON.stringify({ nome: 'Eco', ponto: 'fim', comando: 'z' }));
  const r = await lerRegistro(reg);
  assert.deepEqual(r.agentes.map(a => a.nome), ['Ares']);
  assert.equal(r.avisos.length, 2);
  assert.deepEqual((await lerRegistro(join(pasta, 'nao-existe'))).agentes, []);
});

test('Zeus com o Ares do exemplo: entra depois dos cenários, o painel recebe os eventos e o resumo traz o parecer', async () => {
  mock.reset();
  const reg = join(pasta, 'reg2');
  await mkdir(reg, { recursive: true });
  await copyFile('registro/exemplos/ares.json', join(reg, 'ares.json'));
  const cfg = carregarConfig(env({ REGISTRO_PASTA: reg }));
  cfg.eventos.arquivo = join(pasta, 'eventos-ares.jsonl');
  const r = await executarFluxo(cfg, 'PROJ-101', { saida: pasta }); // login: tem "senha" nos critérios
  assert.equal(r.agentes.length, 1);
  assert.equal(r.agentes[0].agente, 'Ares');
  assert.equal(r.agentes[0].ponto, 'cenarios');
  assert.ok(['ok', 'alerta'].includes(r.agentes[0].status));
  const resumo = await readFile(join(pasta, 'PROJ-101', 'resumo.md'), 'utf8');
  assert.match(resumo, /## Agentes registrados \(Jano\)/);
  assert.match(resumo, /\| Ares \(revisão de segurança dos cenários\) \| 2\/5 cenarios \|/);
  const ev = (await readFile(cfg.eventos.arquivo, 'utf8')).trim().split('\n').map(l => JSON.parse(l));
  const ini = ev.find(e => e.tipo === 'trabalho_inicio');
  assert.deepEqual([ini.agente, ini.para, ini.de, ini.ponto, ini.story], ['Jano', 'Ares', 'Atena', 'cenarios', 'PROJ-101']);
  const fim = ev.find(e => e.tipo === 'trabalho');
  assert.equal(fim.agente, 'Ares');
  // a ordem: cenários → Ares → casos no Zephyr
  const ordem = ev.map(e => e.tipo);
  assert.ok(ordem.indexOf('cenarios') < ordem.indexOf('trabalho_inicio') && ordem.indexOf('trabalho') < ordem.indexOf('casos'));
});

test('agente que bloqueia e falha para o fluxo na etapa dele, antes do Zephyr; story que não combina não chama', async () => {
  mock.reset();
  const reg = join(pasta, 'reg3');
  await mkdir(reg, { recursive: true });
  await writeFile(join(reg, 'portao.json'), JSON.stringify({ nome: 'Portão', ponto: 'cenarios', bloqueia: true, comando: node("console.log(JSON.stringify({status:'falha',resumo:'faltou cenário de bloqueio'}))"), quando: { palavras: ['senha'] }, acaoNaFalha: 'Inclua o cenário de bloqueio.' }));
  const cfg = carregarConfig(env({ REGISTRO_PASTA: reg }));
  await assert.rejects(executarFluxo(cfg, 'PROJ-101', { saida: pasta }), e => e.etapa === 2 && e.agente === 'Portão' && /faltou cenário de bloqueio/.test(e.message));
  assert.equal(mock.estado().casos.length, 0, 'nada foi para o Zephyr');
  // story sem a palavra: o agente nem é chamado e o fluxo segue
  mock.reset();
  const r = await executarFluxo(cfg, 'PROJ-102', { saida: pasta });
  assert.equal(r.agentes, undefined);
});

test('comando: o agente de fora não vê as credenciais do projeto, só o tokenEnv dele (ADR 0036)', async () => {
  const antes = { ...process.env };
  Object.assign(process.env, { JIRA_TOKEN: 't-jira-fict', JENKINS_TOKEN: 't-jk-fict', IA_API_KEY: 't-ia-fict', TEAMS_WEBHOOK_URL: 'https://fict', ARES_TOKEN: 't-ares-fict', OUTRA_COISA: 'x' });
  try {
    const d = def({ comando: node("const n=['JIRA_TOKEN','JENKINS_TOKEN','IA_API_KEY','TEAMS_WEBHOOK_URL','ARES_TOKEN','OUTRA_COISA'].filter(k=>process.env[k]);console.log(JSON.stringify({status:'ok',resumo:n.join(' ')||'nada'}))"), tokenEnv: 'ARES_TOKEN' });
    const r = await chamarAgente(d, {});
    assert.equal(r.status, 'ok');
    assert.equal(r.resumo, 'ARES_TOKEN');
  } finally {
    for (const k of ['JIRA_TOKEN', 'JENKINS_TOKEN', 'IA_API_KEY', 'TEAMS_WEBHOOK_URL', 'ARES_TOKEN', 'OUTRA_COISA']) if (k in antes) process.env[k] = antes[k]; else delete process.env[k];
  }
});
