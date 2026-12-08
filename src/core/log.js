// Log curto, com o nome do agente na frente. Cada linha também vira evento para o painel.
import { emitir } from './eventos.js';

const cores = { Atena: 35, Hermes: 36, Hefesto: 33, Zeus: 32 };

export function logger(agente, cfg) {
  const c = cores[agente] || 37;
  const tag = process.stdout.isTTY ? `\x1b[${c}m[${agente}]\x1b[0m` : `[${agente}]`;
  return (...msg) => {
    let linha = msg.join(' ');
    if (cfg) for (const s of [cfg.jira?.token, cfg.jenkins?.token, cfg.ia?.key]) if (s && s.length >= 4) linha = linha.split(s).join('***');
    console.log(tag, linha);
    emitir(cfg, { agente, tipo: 'log', msg: linha });
  };
}
