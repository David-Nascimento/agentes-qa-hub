// Eventos dos agentes: uma linha JSON por evento em saida/eventos.jsonl, lida pelo painel.
// Só liga quando cfg.eventos.arquivo está definido (o CLI liga; os testes, não).
// Nunca grava segredo: todo texto passa pela mesma máscara dos logs.
import { appendFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { mascarar } from './config.js';

const LIMITE_TEXTO = 300;

function limpar(valor, cfg) {
  if (typeof valor === 'string') return mascarar(valor, cfg).slice(0, LIMITE_TEXTO);
  if (Array.isArray(valor)) return valor.slice(0, 50).map(v => limpar(v, cfg));
  if (valor && typeof valor === 'object') return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, limpar(v, cfg)]));
  return valor;
}

// tipo: log | fluxo_inicio | etapa | avaliacao | cenarios | casos | build | resultados | fluxo_fim | erro
export function emitir(cfg, evento) {
  const arquivo = cfg?.eventos?.arquivo;
  if (!arquivo) return;
  try {
    mkdirSync(dirname(arquivo), { recursive: true });
    appendFileSync(arquivo, JSON.stringify(limpar({ ts: new Date().toISOString(), ...evento }, cfg)) + '\n');
  } catch {
    // o painel é acessório: falha ao gravar evento nunca derruba o fluxo
  }
}
