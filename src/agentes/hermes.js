// Hermes: agente do Jira e do Zephyr Scale. Lê a story, cria os casos de teste e grava o resultado de cada caso.
// Decide o conteúdo dos casos e o DRY_RUN; as chamadas à API ficam em src/integracoes/jira-zephyr.js.
import { criarClienteJira, STATUS_ZEPHYR as STATUS } from '../integracoes/jira-zephyr.js';
import { logger } from '../core/log.js';

export function criarHermes(cfg) {
  const log = logger('Hermes', cfg);
  const jira = criarClienteJira(cfg);

  async function lerStory(key) {
    const d = await jira.lerIssue(key);
    const f = d.fields || {};
    log(`Story ${d.key}: ${f.summary}`);
    return { key: d.key, titulo: f.summary || d.key, descricao: f.description || '', tipo: f.issuetype?.name };
  }

  async function criarCaso(cenario, storyKey) {
    if (cfg.dryRun) {
      const key = `${cfg.jira.project}-T(simulado-${cenario.id})`;
      log(`[dry-run] criaria ${key}: ${cenario.nome}`);
      return key;
    }
    const d = await jira.criarCasoTeste({
      projectKey: cfg.jira.project,
      name: cenario.nome,
      objective: cenario.criterio,
      status: 'Draft',
      labels: ['agentes-ia', cenario.id],
      issueLinks: [storyKey],
      testScript: { type: 'BDD', text: cenario.passos.join('\n') },
    });
    log(`Caso ${d.key} criado: ${cenario.nome}`);
    return d.key;
  }

  async function criarCasos(cenarios, storyKey) {
    const chaves = {};
    for (const c of cenarios) chaves[c.id] = await criarCaso(c, storyKey); // em série: respeita o limite do Jira
    return chaves;
  }

  async function gravarResultado(caso, resultado, { ciclo = cfg.zephyr.cycle, comentario = '' } = {}) {
    const status = STATUS[resultado.status] || 'Not Executed';
    if (!ciclo) throw new Error('Hermes: defina ZEPHYR_CYCLE para gravar resultados');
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

  return { lerStory, criarCasos, gravarResultado };
}
