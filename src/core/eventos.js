// Eventos dos agentes: uma linha JSON por evento em saida/eventos.jsonl, lida pelo painel.
// Só liga quando cfg.eventos.arquivo está definido (o CLI liga; os testes, não).
// Nunca grava segredo: todo texto passa pela mesma máscara dos logs.
import { AsyncLocalStorage } from 'node:async_hooks';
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

// tipos: fluxo (fluxo_inicio, incidente_resolvido, etapa, story, avaliacao, cenarios, casos, build, fluxo_fim, erro, log),
// Argos (monitor_inicio, monitor, alerta) e Têmis (revisao, aguardando_aprovacao, aprovacao, tentativa, prazo, lenta, escalada)
// Story em andamento neste trecho de código (ADR 0024): com várias stories no mesmo processo,
// cada evento e cada log sai com a story certa, sem passar a chave de função em função.
const contexto = new AsyncLocalStorage();
export const comStory = (story, fn, extra = {}) => contexto.run({ story, ...extra }, fn);
export const storyAtual = () => contexto.getStore()?.story || null;
export const varias = () => !!contexto.getStore()?.varias;

export function emitir(cfg, evento) {
  const arquivo = cfg?.eventos?.arquivo;
  if (!arquivo) return;
  try {
    mkdirSync(dirname(arquivo), { recursive: true });
    const story = evento.story ?? storyAtual();
    appendFileSync(arquivo, JSON.stringify(limpar({ ts: new Date().toISOString(), ...(story ? { story } : {}), ...evento }, cfg)) + '\n');
  } catch {
    // o painel é acessório: falha ao gravar evento nunca derruba o fluxo
  }
}
