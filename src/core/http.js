// Cliente HTTP comum aos agentes: autenticação, nova tentativa segura (regra da Têmis) e erros sem segredos.
import { mascarar } from './config.js';
import { emitir } from './eventos.js';
import { esperaAntes, motivoCurto, podeTentarDeNovo } from './tentativas.js';

export const sleep = ms => new Promise(r => setTimeout(r, ms));

const b64 = s => Buffer.from(s).toString('base64');

export function cabecalhoAuth({ auth = 'basic', user, token }) {
  if (!token) return {};
  if (auth === 'bearer') return { Authorization: `Bearer ${token}` };
  return { Authorization: `Basic ${b64(`${user}:${token}`)}` };
}

export function criarCliente(nome, base, auth, cfg, { tentativas, esperaMs = 500, idempotente = false } = {}) {
  const maximo = tentativas ?? cfg?.temis?.tentativas ?? 3;
  // a Têmis registra cada nova tentativa: no terminal e no painel
  const avisar = (n, motivo, ms, method) => {
    const quando = `nova tentativa ${n + 1}/${maximo} em ${(ms / 1000).toFixed(1).replace('.', ',')} s`;
    const msg = /^HTTP/.test(motivo) ? `${nome} respondeu ${motivo} em ${method}; ${quando}` : `${nome} não respondeu (${motivo}); ${quando}`;
    if (cfg?.temis?.silenciosa !== true) console.error(`[Têmis] ${mascarar(msg, cfg)}`);
    if (cfg?.temis?.semEventos) return;
    emitir(cfg, { agente: 'Têmis', tipo: 'tentativa', sistema: nome, n: n + 1, de: maximo, motivo, msg });
  };
  async function req(caminho, { method = 'GET', body, headers = {}, raw = false } = {}) {
    const url = caminho.startsWith('http') ? caminho : base + caminho;
    let ultimoErro;
    for (let i = 1; i <= maximo; i++) {
      let res;
      try {
        res = await fetch(url, {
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
      } catch (e) {
        ultimoErro = e;
        e.tentativas = i;
        if (i < maximo && podeTentarDeNovo({ metodo: method, erro: e, idempotente })) {
          const ms = esperaAntes(i, { baseMs: esperaMs });
          avisar(i, motivoCurto({ erro: e }), ms, method);
          await sleep(ms);
          continue;
        }
        break;
      }
      if (!res.ok && i < maximo && podeTentarDeNovo({ metodo: method, status: res.status, idempotente })) {
        const ms = esperaAntes(i, { baseMs: esperaMs, retryAfter: res.headers.get('retry-after') });
        avisar(i, motivoCurto({ status: res.status }), ms, method);
        await res.body?.cancel().catch(() => {});
        await sleep(ms);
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
        e.tentativas = i;
        throw e;
      }
      if (raw) return res;
      const texto = await res.text();
      return texto ? JSON.parse(texto) : null;
    }
    // "fetch failed" não diz nada: mostra para onde tentou ir e por quê (sem caminho nem query, que podem ter dados)
    let mensagem = ultimoErro?.message || `${nome}: falha`;
    if (!ultimoErro?.status && /fetch failed|ECONN|ENOTFOUND|ETIMEDOUT|EAI_AGAIN|timeout|aborted/i.test(`${mensagem} ${ultimoErro?.cause?.code || ''}`)) {
      const origem = (() => { try { return new URL(url).origin; } catch { return base; } })();
      const codigo = ultimoErro?.cause?.code || ultimoErro?.cause?.errors?.[0]?.code || ultimoErro?.cause?.message || ultimoErro?.name || 'sem resposta';
      mensagem = `${nome}: sem conexão com ${origem} (${codigo})`;
    }
    const erro = new Error(mascarar(mensagem, cfg));
    erro.status = ultimoErro?.status;
    erro.rede = !ultimoErro?.status;
    erro.tentativas = ultimoErro?.tentativas;
    erro.escrita = !['GET', 'HEAD', 'OPTIONS'].includes(String(method).toUpperCase());
    throw erro;
  }
  return req;
}
