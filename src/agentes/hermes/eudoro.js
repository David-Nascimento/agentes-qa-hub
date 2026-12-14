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

  // liga o ciclo à story (issueKey do ciclo). O PUT do Zephyr Server exige projectKey e name no corpo
  // (sem eles responde 500), então lê o ciclo antes. Já ligado à mesma story: não escreve de novo.
  async function vincularCiclo(storyKey, ciclo = cfg.zephyr.cycle) {
    if (!ciclo) return { vinculado: false, motivo: 'sem ciclo' };
    if (cfg.dryRun) {
      log(`[dry-run] ligaria o ciclo ${ciclo} à ${storyKey}`);
      return { simulado: true };
    }
    const atual = await jira.lerCiclo(ciclo);
    if (atual?.issueKey === storyKey) {
      log(`Ciclo ${ciclo} já ligado à ${storyKey}`);
      return { vinculado: true, jaEstava: true };
    }
    await jira.atualizarCiclo(ciclo, { projectKey: atual?.projectKey || cfg.jira.project, name: atual?.name || ciclo, issueKey: storyKey });
    log(`Ciclo ${ciclo} ligado à ${storyKey}`);
    return { vinculado: true };
  }

  return { gravarResultado, vincularCiclo };
}
