// Hermes: fala com o Jira e o Zephyr Scale (Server/Data Center, API ATM /rest/atm/1.0).
// Lê a story, cria os casos de teste, liga ao ciclo e grava o resultado de cada caso.
//
// Endpoints usados (confirme na documentação da sua versão do Zephyr Scale Server/DC):
//   GET  /rest/api/2/issue/{key}
//   POST {ZEPHYR_API}/testcase
//   POST {ZEPHYR_API}/testrun/{ciclo}/testcase/{caso}/testresult
import { criarCliente } from '../lib/http.js';
import { logger } from '../lib/log.js';

const STATUS = { pass: 'Pass', fail: 'Fail', blocked: 'Blocked', skip: 'Not Executed' };

export function criarHermes(cfg) {
  const log = logger('Hermes', cfg);
  const jira = criarCliente('Jira', cfg.jira.url, cfg.jira, cfg);

  async function lerStory(key) {
    const d = await jira(`/rest/api/2/issue/${encodeURIComponent(key)}?fields=summary,description,issuetype,status`);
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
    const d = await jira(`${cfg.zephyr.api}/testcase`, {
      method: 'POST',
      body: {
        projectKey: cfg.jira.project,
        name: cenario.nome,
        objective: cenario.criterio,
        status: 'Draft',
        labels: ['agentes-ia', cenario.id],
        issueLinks: [storyKey],
        testScript: { type: 'BDD', text: cenario.passos.join('\n') },
      },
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
    await jira(`${cfg.zephyr.api}/testrun/${encodeURIComponent(ciclo)}/testcase/${encodeURIComponent(caso)}/testresult`, {
      method: 'POST',
      body: {
        status,
        executionTime: Math.round((resultado.duracao || 0) * 1000),
        comment: comentario,
      },
    });
    log(`${caso} → ${status} no ciclo ${ciclo}`);
    return { status };
  }

  return { lerStory, criarCasos, gravarResultado };
}
