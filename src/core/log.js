// Log curto, com o nome do agente na frente. Cada linha também vira evento para o painel.
import { emitir, storyAtual, varias } from './eventos.js';
import { mascarar } from './config.js';

const cores = { Atena: 35, Hermes: 36, Hefesto: 33, Zeus: 32, Argos: 34, 'Têmis': 95 };

// subagente (ADR 0039): a linha sai como "[Hermes › Pã]" e o evento continua sendo do titular,
// com o nome do subagente num campo à parte (o painel usa para acender a mesa menor dele)
export function logger(agente, cfg, { subagente } = {}) {
  const c = cores[agente] || 37;
  const nome = subagente ? `${agente} › ${subagente}` : agente;
  const tag = process.stdout.isTTY ? `\x1b[${c}m[${nome}]\x1b[0m` : `[${nome}]`;
  return (...msg) => {
    let linha = msg.join(' ');
    if (cfg) linha = mascarar(linha, cfg);
    const s = varias() ? storyAtual() : null; // várias stories em paralelo: diz de qual é a linha
    console.log(...(s ? [`${s}`, tag] : [tag]), linha);
    emitir(cfg, { agente, ...(subagente ? { subagente } : {}), tipo: 'log', msg: linha });
  };
}
