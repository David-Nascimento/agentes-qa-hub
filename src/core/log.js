// Log curto, com o nome do agente na frente. Cada linha também vira evento para o painel.
import { emitir, storyAtual, varias } from './eventos.js';
import { mascarar } from './config.js';

const cores = { Atena: 35, Hermes: 36, Hefesto: 33, Zeus: 32, Argos: 34, 'Têmis': 95 };

export function logger(agente, cfg) {
  const c = cores[agente] || 37;
  const tag = process.stdout.isTTY ? `\x1b[${c}m[${agente}]\x1b[0m` : `[${agente}]`;
  return (...msg) => {
    let linha = msg.join(' ');
    if (cfg) linha = mascarar(linha, cfg);
    const s = varias() ? storyAtual() : null; // várias stories em paralelo: diz de qual é a linha
    console.log(...(s ? [`${s}`, tag] : [tag]), linha);
    emitir(cfg, { agente, tipo: 'log', msg: linha });
  };
}
