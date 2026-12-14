// Eudoro, subagente do Hermes (ADR 0039): grava o resultado de cada caso no ciclo do Zephyr.
import { erroCom } from '../../core/erros.js';
import { STATUS_ZEPHYR as STATUS } from '../../integracoes/jira-zephyr.js';
import { logDoSubagente } from '../subagentes.js';

export function criarEudoro(cfg, jira) {
  const log = logDoSubagente('Eudoro', cfg);

  async function gravarResultado(caso, resultado, { ciclo = cfg.zephyr.cycle, comentario = '' } = {}) {
    const status = STATUS[resultado.status] || 'Not Executed';
    if (!ciclo) throw erroCom('Hermes: sem ciclo para gravar o resultado', 'configuracao', 'Defina ZEPHYR_CYCLE no .env (ou passe o ciclo no comando).');
    if (cfg.dryRun) {
      log(`[dry-run] ${caso} → ${status} no ciclo ${ciclo}`);
      return { simulado: true };
    }
    await jira.gravarResultado(ciclo, caso, {
      status,
      executionTime: Math.round((resultado.duracao || 0) * 1000),
      comment: comentario,
    });
    log(`${caso} → ${status} no ciclo ${ciclo}`);
    return { status };
  }

  return { gravarResultado };
}
