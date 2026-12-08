// Cliente HTTP comum aos agentes: autenticação, nova tentativa em erro passageiro e erros sem segredos.
import { mascarar } from './config.js';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

const b64 = s => Buffer.from(s).toString('base64');

export function cabecalhoAuth({ auth = 'basic', user, token }) {
  if (!token) return {};
  if (auth === 'bearer') return { Authorization: `Bearer ${token}` };
  return { Authorization: `Basic ${b64(`${user}:${token}`)}` };
}

const PASSAGEIRO = new Set([429, 502, 503, 504]);

export function criarCliente(nome, base, auth, cfg, { tentativas = 3, esperaMs = 500 } = {}) {
  async function req(caminho, { method = 'GET', body, headers = {}, raw = false } = {}) {
    const url = caminho.startsWith('http') ? caminho : base + caminho;
    let ultimoErro;
    for (let i = 1; i <= tentativas; i++) {
      try {
        const res = await fetch(url, {
          method,
          headers: {
            Accept: 'application/json',
            ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...cabecalhoAuth(auth),
            ...headers,
          },
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: AbortSignal.timeout(30000),
        });
        if (PASSAGEIRO.has(res.status) && i < tentativas) {
          await sleep(esperaMs * i);
          continue;
        }
        if (!res.ok) {
          const texto = await res.text().catch(() => '');
          // página HTML de erro (Jenkins/Jira) não ajuda no terminal: mostra só o título, se houver
          const corpo = /^\s*</.test(texto)
            ? (texto.match(/<title>([^<]*)<\/title>/i)?.[1] || '').trim()
            : texto.slice(0, 300);
          const e = new Error(`${nome}: HTTP ${res.status} em ${method} ${caminho} ${mascarar(corpo, cfg)}`.trim());
          e.status = res.status;
          throw e;
        }
        if (raw) return res;
        const texto = await res.text();
        return texto ? JSON.parse(texto) : null;
      } catch (e) {
        ultimoErro = e;
        if (e.status || i === tentativas) break;
        await sleep(esperaMs * i); // falha de rede: tenta de novo
      }
    }
    const erro = new Error(mascarar(ultimoErro?.message || `${nome}: falha`, cfg));
    erro.status = ultimoErro?.status;
    throw erro;
  }
  return req;
}
