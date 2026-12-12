// Eventos dos agentes: uma linha JSON por evento em saida/eventos.jsonl e em cada destino registrado
// (o CLI registra o banco, ADR 0026: o painel lê de lá). Só liga quando cfg.eventos.arquivo está definido
// ou há destino registrado (o CLI liga; os testes, não).
// Nunca grava segredo: todo texto passa pela mesma máscara dos logs.
import { AsyncLocalStorage } from 'node:async_hooks';
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { mascarar } from './config.js';

const LIMITE_TEXTO = 300;
// o arquivo de eventos não cresce para sempre (escritório de pé por meses): passou do limite, vira
// eventos.1.jsonl (o anterior é substituído) e um novo começa. O banco guarda os eventos dos últimos 30 dias.
export const LIMITE_ARQUIVO = 20 * 1024 * 1024;
let escritasDesdeConferir = 0;
export function girarSePreciso(arquivo, limite = LIMITE_ARQUIVO) {
  try {
    if (statSync(arquivo).size < limite) return false;
    renameSync(arquivo, arquivo.replace(/(\.jsonl)?$/, '.1.jsonl'));
    return true;
  } catch {
    return false; // sem arquivo ou sem permissão: segue escrevendo no mesmo
  }
}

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

// Destinos extras do evento já limpo (o banco, ADR 0026). O núcleo não conhece o banco: quem monta
// o processo (CLI, escritório) registra o destino. Devolve a função que remove o destino.
const destinos = new Set();
export function adicionarDestino(fn) { destinos.add(fn); return () => destinos.delete(fn); }

export function emitir(cfg, evento) {
  const arquivo = cfg?.eventos?.arquivo;
  if (!arquivo && !destinos.size) return;
  const story = evento.story ?? storyAtual();
  const limpo = limpar({ ts: new Date().toISOString(), ...(story ? { story } : {}), ...evento }, cfg);
  if (arquivo) {
    try {
      mkdirSync(dirname(arquivo), { recursive: true });
      if (++escritasDesdeConferir >= 200) { escritasDesdeConferir = 0; girarSePreciso(arquivo); }
      appendFileSync(arquivo, JSON.stringify(limpo) + '\n');
    } catch {
      // o painel é acessório: falha ao gravar evento nunca derruba o fluxo
    }
  }
  for (const d of destinos) {
    try { d(limpo); } catch { /* idem: destino com problema não derruba o fluxo */ }
  }
}
