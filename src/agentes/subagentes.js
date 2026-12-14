// Subagentes (ADR 0039): peças leves dentro de um agente titular, cada uma no seu arquivo.
// Não são agentes: não têm npm run, skill nem guia próprios, não entram no Jano e não aprovam nada.
// O titular monta os subagentes, expõe a mesma interface de sempre e responde pelo resultado.
// Os eventos continuam com o nome do titular; o campo `subagente` só diz quem fez a parte.
import { logger } from '../core/log.js';

export const SUBAGENTES = Object.freeze([
  { nome: 'Métis', titular: 'Atena', papel: 'avalia os critérios de aceite', arquivo: 'src/agentes/atena/metis.js' },
  { nome: 'Nice', titular: 'Atena', papel: 'escreve os cenários', arquivo: 'src/agentes/atena/nice.js' },
  { nome: 'Pã', titular: 'Hermes', papel: 'lê a story no Jira', arquivo: 'src/agentes/hermes/pa.js' },
  { nome: 'Autólico', titular: 'Hermes', papel: 'cria os casos no Zephyr', arquivo: 'src/agentes/hermes/autolico.js' },
  { nome: 'Eudoro', titular: 'Hermes', papel: 'grava os resultados no ciclo', arquivo: 'src/agentes/hermes/eudoro.js' },
].map(Object.freeze));

export const subagentesDe = titular => SUBAGENTES.filter(s => s.titular === titular);

// o log do subagente: sai com o titular na frente ("[Hermes › Pã]")
export function logDoSubagente(nome, cfg) {
  const s = SUBAGENTES.find(x => x.nome === nome);
  if (!s) throw new Error(`Subagente desconhecido: ${nome}`);
  return logger(s.titular, cfg, { subagente: s.nome });
}
