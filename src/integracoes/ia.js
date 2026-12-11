// Cliente de modelos de IA, sem dependências (ADR 0022).
// Desligado por padrão: só liga com IA_PROVIDER no .env. Três formatos cobrem os provedores mais usados:
//   anthropic (Claude) · gemini (Google) · openai (Chat Completions), que também atende Azure OpenAI, DeepSeek,
//   Mistral, Groq, xAI, OpenRouter, Ollama, LM Studio e qualquer serviço "compatível com OpenAI".
import { criarCliente } from '../core/http.js';
import { erroCom } from '../core/erros.js';

// formato: como pedir e ler a resposta · url: base padrão · modelo: padrão (vazio = IA_MODELO obrigatório)
// chave: 'bearer' | 'api-key' | 'x-api-key' | 'goog' | null (local, sem chave) · json: aceita response_format json_object
// tokens: nome do limite de saída · temperatura: manda 0.2 (os modelos novos da OpenAI e do Gemini recusam ou ignoram)
export const PROVEDORES = {
  anthropic:  { nome: 'Claude (Anthropic)', formato: 'anthropic', url: 'https://api.anthropic.com', modelo: 'claude-sonnet-5-5', chave: 'x-api-key', temperatura: true },
  gemini:     { nome: 'Gemini (Google)', formato: 'gemini', url: 'https://generativelanguage.googleapis.com', modelo: 'gemini-3.7-flash', chave: 'goog', temperatura: false },
  openai:     { nome: 'OpenAI', formato: 'openai', url: 'https://api.openai.com/v1', modelo: 'gpt-6.2-sol', chave: 'bearer', json: true, tokens: 'max_completion_tokens', temperatura: false },
  azure:      { nome: 'Azure OpenAI', formato: 'openai', url: '', modelo: '', chave: 'api-key', json: true, tokens: 'max_completion_tokens', temperatura: false, dica: 'IA_URL=https://<recurso>.openai.azure.com/openai/v1 e IA_MODELO=<nome da implantação>' },
  deepseek:   { nome: 'DeepSeek', formato: 'openai', url: 'https://api.deepseek.com', modelo: 'deepseek-flash', chave: 'bearer', json: true, tokens: 'max_tokens', temperatura: true },
  mistral:    { nome: 'Mistral', formato: 'openai', url: 'https://api.mistral.ai/v1', modelo: 'mistral-large-latest', chave: 'bearer', json: true, tokens: 'max_tokens', temperatura: true },
  groq:       { nome: 'Groq', formato: 'openai', url: 'https://api.groq.com/openai/v1', modelo: '', chave: 'bearer', json: true, tokens: 'max_tokens', temperatura: true, dica: 'IA_MODELO com um dos modelos da sua conta Groq' },
  xai:        { nome: 'xAI (Grok)', formato: 'openai', url: 'https://api.x.ai/v1', modelo: '', chave: 'bearer', json: false, tokens: 'max_tokens', temperatura: true, dica: 'IA_MODELO com um dos modelos Grok da sua conta' },
  openrouter: { nome: 'OpenRouter', formato: 'openai', url: 'https://openrouter.ai/api/v1', modelo: 'openrouter/auto', chave: 'bearer', json: false, tokens: 'max_tokens', temperatura: true },
  ollama:     { nome: 'Ollama (local)', formato: 'openai', url: 'http://localhost:11434/v1', modelo: '', chave: null, json: true, tokens: 'max_tokens', temperatura: true, dica: 'IA_MODELO com um modelo baixado (ollama list)' },
  lmstudio:   { nome: 'LM Studio (local)', formato: 'openai', url: 'http://localhost:1234/v1', modelo: '', chave: null, json: false, tokens: 'max_tokens', temperatura: true, dica: 'IA_MODELO com o modelo carregado no LM Studio' },
  compativel: { nome: 'compatível com OpenAI', formato: 'openai', url: '', modelo: '', chave: 'bearer', json: false, tokens: 'max_tokens', temperatura: true, dica: 'IA_URL com a base da API (ex.: https://servidor/v1) e IA_MODELO' },
};
// nomes que as pessoas costumam usar
const APELIDOS = { claude: 'anthropic', google: 'gemini', 'azure-openai': 'azure', azureopenai: 'azure', 'lm-studio': 'lmstudio', grok: 'xai', 'openai-compativel': 'compativel', 'openai-compatible': 'compativel', custom: 'compativel' };
export const nomeDoProvedor = p => { const n = String(p || '').trim().toLowerCase(); return APELIDOS[n] || n; };
const ehLocal = u => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(u || '');
// a chave é obrigatória, menos nos provedores locais e em qualquer IA_URL da própria máquina
export const precisaDeChave = (provider, url) => { const p = PROVEDORES[nomeDoProvedor(provider)]; return !!p && p.chave !== null && !ehLocal(url); };

// Tira da story o que não precisa sair da empresa: e-mails, tokens, números longos (CPF, conta, telefone) e URLs internas.
export function mascararDados(texto = '') {
  return String(texto)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[e-mail]')
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 [token]')
    .replace(/\beyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '[token]')
    .replace(/\b(?:\d[\s.-]?){11,}\b/g, '[número]')
    .replace(/https?:\/\/[^\s)]+/g, '[url]');
}

// Aceita JSON puro ou dentro de bloco ```json ... ```
export function extrairJSON(texto) {
  const t = String(texto).trim();
  const bloco = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const bruto = bloco ? bloco[1] : t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1);
  return JSON.parse(bruto);
}

// Monta o pedido de cada formato (puro: dá para testar sem rede)
export function montarPedido(provider, modelo, sistema, pedido) {
  const p = PROVEDORES[nomeDoProvedor(provider)];
  if (p.formato === 'anthropic') {
    return { caminho: '/v1/messages', body: { model: modelo, max_tokens: 4096, ...(p.temperatura ? { temperature: 0.2 } : {}), system: sistema, messages: [{ role: 'user', content: pedido }] } };
  }
  if (p.formato === 'gemini') {
    return {
      caminho: `/v1beta/models/${encodeURIComponent(modelo)}:generateContent`,
      body: { systemInstruction: { parts: [{ text: sistema }] }, contents: [{ role: 'user', parts: [{ text: pedido }] }], generationConfig: { responseMimeType: 'application/json' } },
    };
  }
  return {
    caminho: '/chat/completions',
    body: {
      model: modelo,
      messages: [{ role: 'system', content: sistema }, { role: 'user', content: pedido }],
      [p.tokens || 'max_tokens']: 4096,
      ...(p.temperatura ? { temperature: 0.2 } : {}),
      ...(p.json ? { response_format: { type: 'json_object' } } : {}),
      stream: false,
    },
  };
}

// Lê o texto da resposta de cada formato
export function lerResposta(provider, d) {
  const p = PROVEDORES[nomeDoProvedor(provider)];
  if (p.formato === 'anthropic') return (d?.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  if (p.formato === 'gemini') return (d?.candidates?.[0]?.content?.parts || []).filter(x => !x.thought).map(x => x.text || '').join('');
  const c = d?.choices?.[0]?.message?.content;
  return Array.isArray(c) ? c.map(x => x.text || '').join('') : String(c ?? '');
}

function cabecalhos(p, key) {
  if (!key || !p.chave) return {};
  if (p.chave === 'x-api-key') return { 'x-api-key': key, 'anthropic-version': '2023-06-01' };
  if (p.chave === 'goog') return { 'x-goog-api-key': key };
  if (p.chave === 'api-key') return { 'api-key': key };
  return { Authorization: `Bearer ${key}` };
}

export function criarIA(cfg) {
  const { key, modelo, url } = cfg.ia || {};
  const provider = nomeDoProvedor(cfg.ia?.provider);
  if (!provider) return null;
  const p = PROVEDORES[provider];
  const lista = Object.keys(PROVEDORES).join(', ');
  if (!p) throw erroCom(`IA_PROVIDER inválido: ${provider}`, 'configuracao', `Use um destes: ${lista}; ou deixe vazio para gerar por regras.`);
  const base = (url || p.url).replace(/\/+$/, '');
  if (!base) throw erroCom(`IA_URL vazia para ${p.nome}`, 'configuracao', `Defina ${p.dica || 'IA_URL com a base da API'} no .env.`);
  const nomeModelo = modelo || p.modelo;
  if (!nomeModelo) throw erroCom(`IA_MODELO vazio para ${p.nome}`, 'configuracao', `Defina ${p.dica || 'IA_MODELO'} no .env.`);
  if (precisaDeChave(provider, base) && !key) throw erroCom('IA_API_KEY vazia', 'configuracao', `Defina IA_API_KEY no .env (chave de ${p.nome}) ou deixe IA_PROVIDER vazio para gerar por regras.`);
  const http = criarCliente('IA', base, {}, cfg, { tentativas: 2, esperaMs: 1500, idempotente: true });
  const headers = cabecalhos(p, key);

  async function gerarJSON(sistema, pedido) {
    const { caminho, body } = montarPedido(provider, nomeModelo, sistema, pedido);
    const d = await http(caminho, { method: 'POST', headers: { ...headers, ...(provider === 'openrouter' ? { 'X-Title': 'agentes-qa-hub' } : {}) }, body });
    return extrairJSON(lerResposta(provider, d));
  }

  // Diagnóstico (só leitura, sem gastar tokens): lista os modelos que a chave enxerga
  async function listarModelos() {
    if (p.formato === 'anthropic') return ((await http('/v1/models', { headers }))?.data || []).map(m => m.id);
    if (p.formato === 'gemini') return ((await http('/v1beta/models', { headers }))?.models || []).map(m => String(m.name || '').replace(/^models\//, ''));
    const d = await http('/models', { headers });
    return (d?.data || d?.models || []).map(m => m.id || m.name).filter(Boolean);
  }

  return { provider, nome: p.nome, modelo: nomeModelo, url: base, gerarJSON, listarModelos };
}
