// Cliente mínimo de modelos de IA (Gemini ou Claude), sem dependências.
// Desligado por padrão: só liga com IA_PROVIDER=gemini|anthropic e IA_API_KEY no .env.
import { criarCliente } from '../core/http.js';
import { erroCom } from '../core/erros.js';

const PADRAO = {
  gemini: { url: 'https://generativelanguage.googleapis.com', modelo: 'gemini-3.6-flash' },
  anthropic: { url: 'https://api.anthropic.com', modelo: 'claude-sonnet-5-5' },
};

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

export function criarIA(cfg) {
  const { provider, key, modelo, url } = cfg.ia || {};
  if (!provider) return null;
  if (!PADRAO[provider]) throw erroCom(`IA_PROVIDER inválido: ${provider}`, 'configuracao', 'Use IA_PROVIDER=gemini ou anthropic, ou deixe vazio para gerar por regras.');
  if (!key) throw erroCom('IA_API_KEY vazia', 'configuracao', 'Defina IA_API_KEY no .env ou deixe IA_PROVIDER vazio para gerar por regras.');
  const base = url || PADRAO[provider].url;
  const nomeModelo = modelo || PADRAO[provider].modelo;
  const http = criarCliente('IA', base, {}, cfg, { tentativas: 2, esperaMs: 1500, idempotente: true });

  async function gerarJSON(sistema, pedido) {
    if (provider === 'gemini') {
      const d = await http(`/v1beta/models/${encodeURIComponent(nomeModelo)}:generateContent`, {
        method: 'POST',
        headers: { 'x-goog-api-key': key },
        body: {
          systemInstruction: { parts: [{ text: sistema }] },
          contents: [{ role: 'user', parts: [{ text: pedido }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
        },
      });
      const texto = (d?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
      return extrairJSON(texto);
    }
    const d = await http('/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      body: { model: nomeModelo, max_tokens: 4096, temperature: 0.2, system: sistema, messages: [{ role: 'user', content: pedido }] },
    });
    const texto = (d?.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
    return extrairJSON(texto);
  }

  return { provider, modelo: nomeModelo, gerarJSON };
}
