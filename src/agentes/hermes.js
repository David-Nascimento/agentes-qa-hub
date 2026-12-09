// Hermes: agente do Jira e do Zephyr Scale. Lê a story, cria os casos de teste e grava o resultado de cada caso.
// Decide o conteúdo dos casos e o DRY_RUN; as chamadas à API ficam em src/integracoes/jira-zephyr.js.
import { erroCom } from '../core/erros.js';
import { criarClienteJira, STATUS_ZEPHYR as STATUS } from '../integracoes/jira-zephyr.js';
import { criteriosDoCampo } from './atena/index.js';
import { logger } from '../core/log.js';

export function criarHermes(cfg) {
  const log = logger('Hermes', cfg);
  const jira = criarClienteJira(cfg);

  async function lerStory(key) {
    const campo = cfg.jira.campoCriterios;
    const d = await jira.lerIssue(key, campo ? [campo] : []);
    const f = d.fields || {};
    log(`Story ${d.key}: ${f.summary}`);
    const story = { key: d.key, titulo: f.summary || d.key, descricao: typeof f.description === 'string' ? f.description : '', tipo: f.issuetype?.name };
    if (campo) {
      story.criterios = criteriosDoCampo(f[campo]);
      log(story.criterios.length ? `${story.criterios.length} critério(s) lidos do campo ${campo}` : `Campo ${campo} vazio ou inexistente nesta story`);
    }
    return story;
  }

  // Lista os campos preenchidos da story com o nome de exibição (para achar o id do campo de critérios)
  async function listarCampos(key) {
    const d = await jira.lerCampos(key);
    const nomes = d.names || {};
    const previa = v => {
      const t = typeof v === 'string' ? v : JSON.stringify(v);
      return t.replace(/\s+/g, ' ').slice(0, 60);
    };
    const campos = Object.entries(d.fields || {})
      .filter(([, v]) => v !== null && v !== '' && !(Array.isArray(v) && !v.length))
      .map(([id, v]) => ({ id, nome: nomes[id] || id, previa: previa(v) }));
    const provavel = c => /aceit|crit[ée]r|acceptance/i.test(c.nome);
    return [...campos.filter(provavel), ...campos.filter(c => !provavel(c))];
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

  // Triagem: bugs ligados a cada caso no Zephyr e se ainda estão abertos. Só leitura; se o Zephyr não
  // responder, a triagem segue sem a informação de bug (não derruba o fluxo).
  async function bugsDosCasos(chaves) {
    const saida = {};
    const status = {};
    for (const caso of [...new Set(chaves.filter(Boolean))]) {
      try {
        const tc = await jira.lerCasoTeste(caso);
        const ligados = (tc.issueLinks || []).map(l => (typeof l === 'string' ? l : l.issueKey || l.key)).filter(Boolean);
        saida[caso] = [];
        for (const k of ligados) {
          if (!status[k]) {
            const d = await jira.lerIssue(k);
            const f = d.fields || {};
            status[k] = { chave: k, status: f.status?.name || '', resumo: f.summary || '', tipo: f.issuetype?.name || '', aberto: (f.status?.statusCategory?.key || '') !== 'done' };
          }
          saida[caso].push(status[k]);
        }
      } catch (e) {
        log(`Não consegui ler os bugs ligados a ${caso} (${e.status ? `HTTP ${e.status}` : 'sem resposta'}): a triagem segue sem essa informação`);
      }
    }
    return saida;
  }

  return { lerStory, listarCampos, criarCasos, gravarResultado, bugsDosCasos };
}
