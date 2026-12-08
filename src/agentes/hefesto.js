// Hefesto: agente do Jenkins. Decide o que rodar (job, parâmetros, DRY_RUN) e devolve o resultado de cada teste.
// As chamadas à API ficam em src/integracoes/jenkins.js.
import { criarClienteJenkins, caminhoJob, motivo } from '../integracoes/jenkins.js';
import { logger } from '../core/log.js';

export { caminhoJob, motivo };

export function criarHefesto(cfg) {
  const log = logger('Hefesto', cfg);
  const jenkins = criarClienteJenkins(cfg, log);

  async function executar(job = cfg.jenkins.job, extras = {}) {
    if (!job) throw new Error('Hefesto: defina JENKINS_JOB');
    const params = { ...(cfg.jenkins.params || {}), ...extras };
    if (cfg.dryRun) {
      const q = Object.keys(params).length ? '?' + new URLSearchParams(params) : '';
      log(`[dry-run] dispararia ${job}${q}`);
      return { simulado: true, job, casos: [] };
    }
    const fila = await jenkins.disparar(job, params);
    const numero = await jenkins.aguardarInicio(fila);
    const build = await jenkins.aguardarFim(job, numero);
    const casos = await jenkins.lerResultados(job, numero);
    return { job, numero, resultado: build.result, duracaoMs: build.duration, url: build.url, casos };
  }

  return { executar, listarJobs: jenkins.listarJobs };
}
