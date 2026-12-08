// Atena com IA: provedores, validação da resposta, cobertura dos critérios, plano B e dados mascarados.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { criarIA, mascararDados, extrairJSON } from '../../src/integracoes/ia.js';
import { gerarCenariosComIA, validarRespostaIA, montarFeature } from '../../src/agentes/atena/index.js';
import { executarFluxo } from '../../src/agentes/zeus.js';

const servidores = [];
async function subir(opcoes) {
  const m = criarMock(opcoes);
  await new Promise(ok => m.servidor.listen(0, '127.0.0.1', ok));
  servidores.push(m.servidor);
  return { m, base: `http://127.0.0.1:${m.servidor.address().port}` };
}
const cfgCom = (base, extra = {}) =>
  carregarConfig({
    JIRA_URL: base,
    JIRA_TOKEN: 'segredo-jira-123',
    ZEPHYR_CYCLE: 'PROJ-C1',
    JENKINS_URL: base,
    JENKINS_USER: 'admin',
    JENKINS_TOKEN: 'segredo-jenkins-456',
    JENKINS_JOB: 'karate',
    POLL_MS: '10',
    IA_URL: base,
    IA_API_KEY: 'chave-ia-789',
    ...extra,
  });

const story = {
  key: 'PROJ-101',
  titulo: 'Login',
  descricao:
    'Critérios de aceite:\n- Dado um usuário cadastrado, quando informar e-mail e senha válidos, então deve acessar a página inicial\n- Dado um usuário cadastrado, quando informar a senha errada, então deve ver uma mensagem de erro',
};

let pasta;
before(async () => (pasta = await mkdtemp(join(tmpdir(), 'agentes-ia-'))));
after(async () => {
  servidores.forEach(s => s.close());
  await rm(pasta, { recursive: true, force: true });
});

test('sem IA_PROVIDER a IA fica desligada', () => {
  assert.equal(criarIA(carregarConfig({})), null);
});

test('provedor inválido ou sem chave dá erro claro', () => {
  assert.throws(() => criarIA(carregarConfig({ IA_PROVIDER: 'outro', IA_API_KEY: 'x' })), /IA_PROVIDER inválido/);
  assert.throws(() => criarIA(carregarConfig({ IA_PROVIDER: 'gemini' })), /IA_API_KEY/);
});

for (const provider of ['gemini', 'anthropic']) {
  test(`${provider}: cenários da IA cobrem os critérios e trazem um negativo`, async () => {
    const { m, base } = await subir({ ia: 'ok' });
    const ia = criarIA(cfgCom(base, { IA_PROVIDER: provider }));
    const g = await gerarCenariosComIA(story, ia);
    assert.equal(g.origem.startsWith(`ia:${provider}/`), true);
    assert.equal(g.cenarios.length, 3);
    assert.deepEqual(g.cenarios.map(c => c.tipo), ['positivo', 'positivo', 'negativo']);
    assert.deepEqual(g.cenarios.map(c => c.id), ['PROJ-101-CA01', 'PROJ-101-CA02', 'PROJ-101-CA03']);
    assert.equal(m.estado().ia[0].provedor, provider);
  });
}

test('critério que a IA esqueceu é completado pelas regras', async () => {
  const { base } = await subir({ ia: 'parcial' });
  const logs = [];
  const g = await gerarCenariosComIA(story, criarIA(cfgCom(base, { IA_PROVIDER: 'gemini' })), { log: l => logs.push(l) });
  assert.equal(g.cenarios.filter(c => c.origem === 'regras').length, 1);
  assert.equal(g.cenarios.at(-1).nome, 'Deve ver uma mensagem de erro');
  assert.match(logs.join(' '), /completado/);
});

test('resposta inválida ou IA fora do ar: volta para as regras sem quebrar', async () => {
  const { base } = await subir({ ia: 'quebrado' });
  const g = await gerarCenariosComIA(story, criarIA(cfgCom(base, { IA_PROVIDER: 'anthropic' })));
  assert.equal(g.origem, 'regras');
  const foraDoAr = criarIA(cfgCom('http://127.0.0.1:9', { IA_PROVIDER: 'gemini' }));
  assert.equal((await gerarCenariosComIA(story, foraDoAr)).origem, 'regras');
});

test('validação descarta passos fora do Gherkin e critério inexistente', () => {
  const { validos, descobertos } = validarRespostaIA(
    {
      cenarios: [
        { criterio: 1, nome: 'Ok', passos: ['Dado x', 'Quando y', 'Então z'] },
        { criterio: 2, nome: 'Sem Quando', passos: ['Dado x', 'Então z'] },
        { criterio: 9, nome: 'Critério que não existe', passos: ['Dado x', 'Quando y', 'Então z'] },
        { criterio: 2, nome: 'Passo inválido', passos: ['Abrir a tela', 'Quando y'] },
      ],
    },
    ['a', 'b'],
    12
  );
  assert.equal(validos.length, 1);
  assert.deepEqual(descobertos, [2]);
});

test('dados sensíveis da story não vão para a IA', async () => {
  const { m, base } = await subir({ ia: 'ok' });
  const sensivel = {
    ...story,
    descricao: story.descricao + '\nContato: maria.silva@empresa.com.br, CPF 123.456.789-01, token Bearer abcdefghijklmnop, https://jira.interno/x',
  };
  await gerarCenariosComIA(sensivel, criarIA(cfgCom(base, { IA_PROVIDER: 'gemini' })));
  const enviado = m.estado().ia[0].pedido;
  for (const s of ['maria.silva@', '123.456.789-01', 'abcdefghijklmnop', 'jira.interno']) assert.ok(!enviado.includes(s), s);
  assert.match(mascararDados('x a@b.co y'), /\[e-mail\]/);
});

test('extrai JSON puro ou de bloco markdown', () => {
  assert.deepEqual(extrairJSON('{"a":1}'), { a: 1 });
  assert.deepEqual(extrairJSON('aqui está:\n```json\n{"a":2}\n```'), { a: 2 });
});

test('feature marca origem IA e tags de tipo', async () => {
  const { base } = await subir({ ia: 'ok' });
  const g = await gerarCenariosComIA(story, criarIA(cfgCom(base, { IA_PROVIDER: 'gemini' })));
  const f = montarFeature(g);
  assert.match(f, /# Cenários sugeridos por IA \(gemini\//);
  assert.match(f, /@PROJ-101-CA03 @negativo/);
});

test('Zeus com IA: fluxo completo, chave da IA fora do relatório', async () => {
  const { m, base } = await subir({ ia: 'ok', falhar: '' });
  const r = await executarFluxo(cfgCom(base, { IA_PROVIDER: 'gemini' }), 'PROJ-101', { saida: pasta });
  assert.equal(m.estado().casos.length, 5); // 4 critérios + 1 negativo
  assert.equal(r.totais.pass, 5);
  assert.match(r.cenariosPor, /^ia:gemini/);
  const resumo = await readFile(join(pasta, 'PROJ-101', 'resumo.md'), 'utf8');
  assert.match(resumo, /negativo/);
  assert.ok(!resumo.includes('chave-ia-789') && !JSON.stringify(r).includes('chave-ia-789'));
});
