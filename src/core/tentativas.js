// Política de nova tentativa (regra da Têmis): tentar de novo só quando é seguro.
//   - Leitura (GET/HEAD) ou chamada marcada como idempotente: 429, 502, 503, 504 e falhas de rede.
//   - Escrita (POST/PUT/DELETE): só quando o servidor com certeza não fez nada:
//       429 (recusou por excesso) e falha ANTES de conectar (ECONNREFUSED, ENOTFOUND, EAI_AGAIN).
//     Um 502/503/504 ou timeout no meio de uma escrita pode já ter criado o caso no Zephyr:
//     repetir duplicaria. Nesses casos a Têmis para e escala.
//   - 400, 401, 403, 404, 409: nunca. Tentar de novo não muda a resposta; precisa de alguém.

const PASSAGEIRO = new Set([429, 502, 503, 504]);
const NAO_CONECTOU = /ECONNREFUSED|ENOTFOUND|EAI_AGAIN/;
const REDE = /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|ETIMEDOUT|UND_ERR|fetch failed|timeout|aborted|socket/i;

const codigoDeRede = e => `${e?.cause?.code || ''} ${e?.cause?.errors?.[0]?.code || ''} ${e?.name || ''} ${e?.message || ''}`;

export function podeTentarDeNovo({ metodo = 'GET', status, erro, idempotente = false }) {
  const leitura = idempotente || ['GET', 'HEAD', 'OPTIONS'].includes(String(metodo).toUpperCase());
  if (status) {
    if (status === 429) return true;
    return leitura && PASSAGEIRO.has(status);
  }
  const rede = codigoDeRede(erro);
  if (NAO_CONECTOU.test(rede)) return true;
  return leitura && REDE.test(rede);
}

// espera antes da tentativa n (1 = primeira repetição): exponencial, respeita Retry-After, com teto
export function esperaAntes(n, { baseMs = 500, tetoMs = 30000, retryAfter } = {}) {
  const pedido = Number(retryAfter);
  if (Number.isFinite(pedido) && pedido >= 0) return Math.min(tetoMs, pedido * 1000);
  return Math.min(tetoMs, baseMs * 2 ** (n - 1));
}

export function motivoCurto({ status, erro }) {
  if (status) return `HTTP ${status}`;
  const m = codigoDeRede(erro).match(/E[A-Z_]{3,}/);
  return m ? m[0] : 'sem resposta';
}
