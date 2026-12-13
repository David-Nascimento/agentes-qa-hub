// Esteira no Jenkins e imagem Docker (ADR 0034): a situação de cada story, a decisão do build,
// o host do painel e o que o Jenkinsfile, o Dockerfile e o compose precisam manter.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile, readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { situacaoDoFluxo, cenariosAprovados } from '../../src/agentes/zeus.js';
import { aprovar } from '../../src/agentes/temis.js';
import { PROVEDORES } from '../../src/integracoes/ia.js';
import { hostDoPainel, criarPainel } from '../../src/painel/servidor.js';
import { decidir, lerSituacoes, ORDEM } from '../../scripts/situacao-esteira.mjs';

const raiz = new URL('../../', import.meta.url);
const ler = nome => readFileSync(new URL(nome, raiz), 'utf8');
const t = (pass, fail) => ({ pass, fail, skip: 0, blocked: 0 });

test('situacaoDoFluxo: cada desfecho do Zeus vira uma situação para a esteira', () => {
  assert.equal(situacaoDoFluxo('P-1', { totais: t(3, 0) }).situacao, 'ok');
  assert.equal(situacaoDoFluxo('P-1', { totais: t(3, 1) }).situacao, 'falhas');
  assert.equal(situacaoDoFluxo('P-1', { bloqueado: true, aguardandoAprovacao: true }).situacao, 'aguardando_aprovacao');
  assert.equal(situacaoDoFluxo('P-1', { bloqueado: true }).situacao, 'bloqueada');
  const parcial = situacaoDoFluxo('P-1', { parcial: 'cenarios' });
  assert.equal(parcial.situacao, 'parcial');
  assert.equal(parcial.tarefa, 'cenarios');
  // "executar" para antes de gravar, mas teve testes: o resultado conta
  const exec = situacaoDoFluxo('P-1', { parcial: 'executar', totais: t(1, 2) });
  assert.equal(exec.situacao, 'falhas');
  assert.equal(exec.tarefa, 'executar');
});

test('situacaoDoFluxo: erro guarda a etapa e uma mensagem curta, sem estourar o arquivo', () => {
  const e = Object.assign(new Error('x'.repeat(1000)), { etapa: 'jira' });
  const s = situacaoDoFluxo('P-1', null, e);
  assert.equal(s.situacao, 'erro');
  assert.equal(s.etapa, 'jira');
  assert.equal(s.msg.length, 300);
  assert.ok(s.linha.includes('P-1'));
  assert.ok(!Number.isNaN(Date.parse(s.ts)));
});

test('decidir: o build fica com a pior situação; aguardando e resumo em uma linha', () => {
  const d = decidir([
    { story: 'P-1', situacao: 'ok', linha: '✓ P-1: 2 ok' },
    { story: 'P-2', situacao: 'aguardando_aprovacao', linha: '⏸ P-2\nespera | x' },
    { story: 'P-3', situacao: 'falhas', linha: '✗ P-3' },
  ]);
  assert.equal(d.PIOR, 'aguardando_aprovacao');
  assert.equal(d.AGUARDANDO, 'P-2');
  assert.ok(!d.RESUMO.includes('\n'), 'o Jenkins lê linha a linha');
  assert.equal(d.RESUMO.split(' | ').length, 3, 'o | separa stories, nunca vem de dentro de uma linha');
  assert.equal(decidir([]).PIOR, 'ok');
  assert.deepEqual(ORDEM.at(-1), 'erro');
});

test('lerSituacoes: story sem situacao.json conta como erro (o fluxo caiu antes de anotar)', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'esteira-'));
  try {
    await mkdir(join(pasta, 'P-1'));
    await writeFile(join(pasta, 'P-1', 'situacao.json'), JSON.stringify({ story: 'P-1', situacao: 'ok' }));
    await mkdir(join(pasta, 'P-2'));
    await writeFile(join(pasta, 'P-2', 'situacao.json'), '{quebrado');
    const s = lerSituacoes(['P-1', 'P-2', 'P-3'], pasta);
    assert.deepEqual(s.map(x => x.situacao), ['ok', 'erro', 'erro']);
    assert.equal(decidir(s).PIOR, 'erro');
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
});

test('Têmis: TEMIS_APROVADO_POR registra quem aprovou na esteira (o usuário do Jenkins)', async () => {
  const pasta = await mkdtemp(join(tmpdir(), 'esteira-'));
  const antes = process.env.TEMIS_APROVADO_POR;
  try {
    await mkdir(join(pasta, 'P-1'));
    await writeFile(join(pasta, 'P-1', 'revisao-temis.json'), JSON.stringify({ aprovado: true, hash: 'h', novos: 2 }));
    process.env.TEMIS_APROVADO_POR = '  maria.silva  ';
    const r = await aprovar('P-1', { saida: pasta });
    assert.equal(r.por, 'maria.silva');
    const salvo = JSON.parse(await readFile(join(pasta, 'P-1', 'aprovacao-temis.json'), 'utf8'));
    assert.equal(salvo.por, 'maria.silva');
    process.env.TEMIS_APROVADO_POR = 'x'.repeat(200);
    assert.equal((await aprovar('P-1', { saida: pasta })).por.length, 80);
  } finally {
    if (antes === undefined) delete process.env.TEMIS_APROVADO_POR;
    else process.env.TEMIS_APROVADO_POR = antes;
    await rm(pasta, { recursive: true, force: true });
  }
});

test('hostDoPainel: só esta máquina por padrão; 0.0.0.0 para o container; o resto é recusado', () => {
  assert.equal(hostDoPainel(undefined), '127.0.0.1');
  assert.equal(hostDoPainel(''), '127.0.0.1');
  assert.equal(hostDoPainel('0.0.0.0'), '0.0.0.0');
  assert.equal(hostDoPainel(' ::1 '), '::1');
  for (const ruim of ['192.168.0.10', 'meu-pc', 'exemplo.com']) {
    assert.throws(() => hostDoPainel(ruim), e => e.categoria === 'configuracao' && /PAINEL_HOST/.test(e.acao));
  }
  assert.throws(() => criarPainel({ host: '10.0.0.1', banco: '' }), /PAINEL_HOST/);
});

test('Jenkinsfile: lista todos os provedores de IA e só pega segredos por credencial', () => {
  const jf = ler('infra/jenkins/Jenkinsfile');
  const escolha = jf.match(/name: 'IA_PROVIDER', choices: \[([^\]]*)\]/);
  assert.ok(escolha, 'parâmetro IA_PROVIDER');
  const opcoes = [...escolha[1].matchAll(/'([^']*)'/g)].map(m => m[1]);
  assert.equal(opcoes[0], '', 'o padrão é IA desligada');
  assert.deepEqual(opcoes.slice(1).sort(), Object.keys(PROVEDORES).sort());
  // provedores sem chave no catálogo são os mesmos que a esteira dispensa de credencial
  const semChave = Object.entries(PROVEDORES).filter(([, p]) => p.chave === null).map(([k]) => k).sort();
  const dispensados = [...jf.match(/def iaLocal = params\.IA_PROVIDER in \[([^\]]*)\]/)[1].matchAll(/'([^']*)'/g)].map(m => m[1]).sort();
  assert.deepEqual(dispensados, semChave);
  for (const v of ['IA_MODELO', 'IA_URL', 'JIRA_AUTH', 'TAREFAS', 'EXECUTOR', 'MNEMOSINE_BUGS', 'APROVADORES']) assert.ok(jf.includes(`name: '${v}'`), v);
  // segredo nunca como parâmetro nem no environment: só withCredentials
  assert.doesNotMatch(jf, /name: '[A-Z_]*(TOKEN|KEY|SENHA|PASS|WEBHOOK)[A-Z_]*'/);
  assert.doesNotMatch(jf, /^\s*[A-Z_]*(TOKEN|API_KEY)\s*=/m);
  assert.match(jf, /withCredentials\(creds\)/);
  assert.match(jf, /submitterParameter: 'APROVADOR'/);
  assert.match(jf, /TEMIS_APROVADO_POR=/);
  assert.match(jf, /unstable\(/);
  assert.doesNotMatch(jf, /NODE_TLS_REJECT_UNAUTHORIZED/);
});

test('Dockerfile e compose: sem root, sem .env, saida em volume, painel só para esta máquina', () => {
  const df = ler('infra/docker/Dockerfile');
  assert.match(df, /^USER node$/m);
  assert.match(df, /VOLUME \["\/app\/saida"\]/);
  assert.match(df, /PAINEL_HOST=0\.0\.0\.0/);
  assert.match(df, /HEALTHCHECK/);
  assert.match(df, /scripts\/situacao-esteira\.mjs/);
  assert.doesNotMatch(df, /COPY[^\n]*\.env/);
  assert.doesNotMatch(df, /COPY \. /, 'copiar tudo levaria .env e saida para a imagem');
  const di = ler('infra/docker/Dockerfile.dockerignore');
  assert.match(di, /^\.env$/m);
  assert.match(di, /^\.env\.\*$/m);
  const dc = ler('infra/docker/docker-compose.yml');
  const portas = [...dc.matchAll(/^\s*- "([^"]+:\d+:\d+)"/gm)].map(m => m[1]);
  assert.ok(portas.length >= 2);
  for (const p of portas) assert.ok(p.startsWith('127.0.0.1:'), `porta publicada só no loopback: ${p}`);
  assert.match(dc, /init: true/);
  assert.match(dc, /env_file: \.\.\/env\/\.env/);
  assert.match(dc, /^name: agentes\b/m, 'mesmos nomes de container e volume de antes da pasta infra');
  assert.match(dc, /context: \.\.\/\.\./);
  assert.match(di, /^infra\/env\/$/m, 'os .env da pasta infra nunca entram no contexto');
  assert.doesNotMatch(dc, /^\s*[A-Z_]*TOKEN: (?!token-do-mock)/m, 'só o token fictício do mock aparece no compose');
});

test('cenariosAprovados: com IA, a rodada depois da aprovação usa os cenários aprovados, e só eles', () => {
  const gerado = { origem: 'ia:x', cenarios: [{ id: 'c1', nome: 'Login' }] };
  assert.equal(cenariosAprovados({ hash: 'h1', gerado }, { hash: 'h1', por: 'maria' }), gerado);
  assert.equal(cenariosAprovados({ hash: 'h1', gerado }, { hash: 'h2' }), null, 'aprovação de outros cenários');
  assert.equal(cenariosAprovados({ hash: 'h1', gerado }, null), null, 'sem aprovação');
  assert.equal(cenariosAprovados(null, { hash: 'h1' }), null);
  assert.equal(cenariosAprovados({ hash: 'h1', gerado: { cenarios: [] } }, { hash: 'h1' }), null);
});

test('Jenkinsfile: APROVAR_CENARIOS desligado por padrão e só aprova quem clicou em Build', () => {
  const jf = ler('infra/jenkins/Jenkinsfile');
  assert.match(jf, /booleanParam\(name: 'APROVAR_CENARIOS', defaultValue: false/);
  // a causa do build tem de ser uma pessoa: agendamento e webhook voltam a pedir o clique
  assert.match(jf, /getBuildCauses\('hudson\.model\.Cause\$UserIdCause'\)/);
  assert.match(jf, /if \(!quem\) \{[\s\S]*?return null/);
  assert.match(jf, /if \(lista && !\(quem in lista\)\) \{[\s\S]*?return null/);
  // story com bloqueio não é aprovada: o retorno do aprovar decide quem segue
  assert.match(jf, /returnStatus: true, script: "node src\/cli\/index\.js temis aprovar/);
});
