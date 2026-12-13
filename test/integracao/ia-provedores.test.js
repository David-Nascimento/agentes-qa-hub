// IA: os provedores mais usados (ADR 0022). Cada um no seu formato, contra o mock, e o diagnóstico da Têmis.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { criarMock } from '../../mock/servidor.js';
import { carregarConfig } from '../../src/core/config.js';
import { criarIA, PROVEDORES, nomeDoProvedor, precisaDeChave, montarPedido, lerResposta } from '../../src/integracoes/ia.js';
import { gerarCenariosComIA } from '../../src/agentes/atena/index.js';
import { diagnosticarConexoes, conexoesTexto, faltasDaIA } from '../../src/agentes/temis.js';

const servidores = [];
async function subir(opcoes = { ia: 'ok' }) {
  const m = criarMock(opcoes);
  await new Promise(ok => m.servidor.listen(0, '127.0.0.1', ok));
  servidores.push(m.servidor);
  return { m, base: `http://127.0.0.1:${m.servidor.address().port}` };
}
after(() => servidores.forEach(s => s.close()));

const story = {
  key: 'PROJ-101',
  titulo: 'Login',
  descricao: 'Critérios de aceite:\n- Dado um usuário cadastrado, quando informar e-mail e senha válidos, então deve acessar a página inicial\n- Dado um usuário cadastrado, quando informar a senha errada, então deve ver uma mensagem de erro',
};
const CHAVE = 'chave-ficticia-123';

// caminho que cada provedor usa no mock (a base real de cada um termina em /v1, /openai/v1 etc.)
const BASE = { openai: '/v1', azure: '/openai/v1', deepseek: '', mistral: '/v1', groq: '/openai/v1', xai: '/v1', openrouter: '/api/v1', ollama: '/local/v1', lmstudio: '/local/v1', compativel: '/v1' };

for (const provider of Object.keys(BASE)) {
  test(`${provider}: formato OpenAI gera os cenários`, async () => {
    const { m, base } = await subir();
    const local = PROVEDORES[provider].chave === null;
    const ia = criarIA(carregarConfig({ IA_PROVIDER: provider, IA_URL: base + BASE[provider], IA_MODELO: 'modelo-x', ...(local ? {} : { IA_API_KEY: CHAVE }) }));
    const g = await gerarCenariosComIA(story, ia);
    assert.equal(g.origem, `ia:${provider}/modelo-x`);
    assert.equal(g.cenarios.length, 3);
    const pedido = m.estado().ia.at(-1);
    assert.equal(pedido.provedor, 'openai');
    assert.equal(pedido.caminho, `${BASE[provider]}/chat/completions`);
    assert.equal(pedido.corpo.model, 'modelo-x');
    assert.equal(pedido.corpo.messages[0].role, 'system');
  });
}

test('cada provedor manda a chave no cabeçalho certo e nunca no corpo', async () => {
  const vistos = {};
  const { servidor } = criarMock({ ia: 'ok' });
  servidor.prependListener('request', req => { vistos[req.url] = { ...req.headers }; });
  await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
  servidores.push(servidor);
  const base = `http://127.0.0.1:${servidor.address().port}`;
  const casos = [['openai', '/v1', 'authorization', `Bearer ${CHAVE}`], ['azure', '/openai/v1', 'api-key', CHAVE], ['anthropic', '', 'x-api-key', CHAVE], ['gemini', '', 'x-goog-api-key', CHAVE]];
  for (const [provider, caminho, cabecalho, valor] of casos) {
    const ia = criarIA(carregarConfig({ IA_PROVIDER: provider, IA_URL: base + caminho, IA_API_KEY: CHAVE, IA_MODELO: 'modelo-x' }));
    await ia.gerarJSON('sistema', 'pedido');
    const url = Object.keys(vistos).find(u => u.startsWith(caminho || '/v1') && /messages|completions|generateContent/.test(u) && vistos[u][cabecalho]);
    assert.ok(url, `${provider} sem ${cabecalho}`);
    assert.equal(vistos[url][cabecalho], valor);
    delete vistos[url];
  }
});

test('pedidos: modelos novos sem temperature; limite de saída e JSON por provedor', () => {
  const o = montarPedido('openai', 'gpt-6.2-sol', 's', 'p').body;
  assert.equal(o.temperature, undefined);
  assert.equal(o.max_completion_tokens, 4096);
  assert.deepEqual(o.response_format, { type: 'json_object' });
  const g = montarPedido('gemini', 'gemini-3.7-flash', 's', 'p');
  assert.equal(g.caminho, '/v1beta/models/gemini-3.7-flash:generateContent');
  assert.equal(g.body.generationConfig.temperature, undefined);
  assert.equal(g.body.generationConfig.responseMimeType, 'application/json');
  const d = montarPedido('deepseek', 'deepseek-flash', 's', 'p').body;
  assert.equal(d.max_tokens, 4096);
  assert.equal(d.temperature, 0.2);
  assert.equal(montarPedido('openrouter', 'x', 's', 'p').body.response_format, undefined);
  assert.equal(montarPedido('anthropic', 'claude-sonnet-5-5', 's', 'p').body.system, 's');
});

test('respostas: texto de cada formato, sem o raciocínio do Gemini', () => {
  assert.equal(lerResposta('openai', { choices: [{ message: { content: '{"a":1}' } }] }), '{"a":1}');
  assert.equal(lerResposta('mistral', { choices: [{ message: { content: [{ type: 'text', text: '{"b":2}' }] } }] }), '{"b":2}');
  assert.equal(lerResposta('gemini', { candidates: [{ content: { parts: [{ text: 'pensei', thought: true }, { text: '{"c":3}' }] } }] }), '{"c":3}');
  assert.equal(lerResposta('anthropic', { content: [{ type: 'thinking', thinking: 'x' }, { type: 'text', text: '{"d":4}' }] }), '{"d":4}');
  assert.equal(lerResposta('openai', {}), '');
});

test('apelidos, chave e padrões', () => {
  assert.equal(nomeDoProvedor('Claude'), 'anthropic');
  assert.equal(nomeDoProvedor('openai-compativel'), 'compativel');
  assert.equal(nomeDoProvedor('LM-Studio'), 'lmstudio');
  assert.equal(precisaDeChave('ollama', ''), false);
  assert.equal(precisaDeChave('openai', 'https://api.openai.com/v1'), true);
  assert.equal(precisaDeChave('openai', 'http://localhost:8089'), false);
  assert.equal(PROVEDORES.gemini.modelo, 'gemini-3.7-flash');
  assert.equal(PROVEDORES.openai.modelo, 'gpt-6.2-sol');
  assert.equal(criarIA(carregarConfig({ IA_PROVIDER: 'claude', IA_API_KEY: CHAVE })).provider, 'anthropic');
  assert.equal(criarIA(carregarConfig({ IA_PROVIDER: 'ollama', IA_MODELO: 'llama-local' })).url, 'http://localhost:11434/v1');
});

test('configuração incompleta: erro claro e a Têmis aponta o que falta', () => {
  assert.throws(() => criarIA(carregarConfig({ IA_PROVIDER: 'azure', IA_API_KEY: CHAVE })), /IA_URL vazia para Azure/);
  assert.throws(() => criarIA(carregarConfig({ IA_PROVIDER: 'ollama' })), /IA_MODELO vazio/);
  assert.throws(() => criarIA(carregarConfig({ IA_PROVIDER: 'openai' })), /IA_API_KEY vazia/);
  assert.throws(() => criarIA(carregarConfig({ IA_PROVIDER: 'chatbot', IA_API_KEY: 'x' })), e => /inválido/.test(e.message) && /ollama, lmstudio/.test(e.acao));
  assert.deepEqual(faltasDaIA(carregarConfig({})), []);
  assert.deepEqual(faltasDaIA(carregarConfig({ IA_PROVIDER: 'ollama', IA_MODELO: 'llama3' })), []);
  const f = faltasDaIA(carregarConfig({ IA_PROVIDER: 'azure' }));
  assert.equal(f.length, 3);
  assert.match(f.join('\n'), /IA_URL vazio[\s\S]*IA_MODELO vazio[\s\S]*IA_API_KEY vazio/);
  assert.match(faltasDaIA(carregarConfig({ IA_PROVIDER: 'xyz' }))[0], /desconhecido/);
});

test('temis conexoes: IA lista os modelos sem gerar texto e avisa modelo errado', async () => {
  const { m, base } = await subir();
  const cfg = carregarConfig({ IA_PROVIDER: 'openai', IA_URL: `${base}/v1`, IA_API_KEY: CHAVE, IA_MODELO: 'gpt-6.2-sol' });
  const ok = await diagnosticarConexoes(cfg, { ia: criarIA(cfg) });
  assert.equal(ok[0].ok, true);
  assert.match(ok[0].detalhe, /modelo gpt-6.2-sol disponível/);
  assert.equal(m.estado().ia.length, 0, 'diagnóstico não gera texto');

  const errado = carregarConfig({ IA_PROVIDER: 'gemini', IA_URL: base, IA_API_KEY: CHAVE, IA_MODELO: 'gemini-9' });
  const l = await diagnosticarConexoes(errado, { ia: criarIA(errado) });
  assert.equal(l[0].ok, false);
  assert.match(l[0].acao, /IA_MODELO/);

  const sem = carregarConfig({ IA_PROVIDER: 'openai', IA_URL: 'https://ia.invalido.example/v1', IA_MODELO: 'x' });
  let erro; try { criarIA(sem); } catch (e) { erro = e; }
  const t = conexoesTexto(await diagnosticarConexoes(sem, { ia: { erro } }));
  assert.match(t, /✗ IA/);
  assert.match(t, /IA_API_KEY/);
  assert.doesNotMatch(t, new RegExp(CHAVE));
});

test('temis conexoes no Jira Cloud: o Zephyr diz que o Cloud não é suportado, sem chamar o /rest/atm do site', async () => {
  let chamou = false;
  const cfgCloud = { ...carregarConfig({ JIRA_URL: 'https://exemplo.atlassian.net', JIRA_AUTH: 'basic', JIRA_USER: 'qa@exemplo.com', JIRA_TOKEN: 'fict-123' }) };
  const jira = { eu: async () => ({ displayName: 'QA' }), zephyrOk: async () => { chamou = true; } };
  const linhas = await diagnosticarConexoes(cfgCloud, { jira });
  const z = linhas.find(l => l.sistema === 'Zephyr');
  assert.equal(chamou, false);
  assert.equal(z.ok, false);
  assert.match(z.detalhe, /Zephyr Scale Cloud .* ainda não é suportado/);
  assert.match(z.acao, /--tarefas cenarios/);
  assert.equal(linhas.find(l => l.sistema === 'Jira').ok, true);
  assert.match(conexoesTexto(linhas), /✗ Zephyr/);
});
