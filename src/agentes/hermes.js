// Hermes: agente do Jira e do Zephyr Scale. Lê a story, cria os casos de teste e grava o resultado de cada caso.
// Decide o conteúdo dos casos e o DRY_RUN; as chamadas à API ficam em src/integracoes/jira-zephyr.js.
import { scriptDoCenario } from './atena/feature.js';
import { erroCom } from '../core/erros.js';
import { criarClienteJira, STATUS_ZEPHYR as STATUS } from '../integracoes/jira-zephyr.js';
import { criteriosDoCampo } from './atena/index.js';
import { logger } from '../core/log.js';

export function criarHermes(cfg) {
  const log = logger('Hermes', cfg);
  const jira = criarClienteJira(cfg);

  async function lerStory(key) {
    const campo = cfg.jira.campoCriterios;
    const campoCamadas = cfg.iris?.campo;
    // componente, labels e o campo próprio são os sinais de camada que a Íris usa (ADR 0018)
    const d = await jira.lerIssue(key, ['components', 'labels', ...(campo ? [campo] : []), ...(campoCamadas ? [campoCamadas] : [])]);
    const f = d.fields || {};
    log(`Story ${d.key}: ${f.summary}`);
    const story = {
      key: d.key, titulo: f.summary || d.key, descricao: typeof f.description === 'string' ? f.description : '', tipo: f.issuetype?.name,
      componentes: (f.components || []).map(c => c?.name || c).filter(x => typeof x === 'string'),
      labels: Array.isArray(f.labels) ? f.labels.filter(x => typeof x === 'string') : [],
      campoCamadas: campoCamadas ? valoresDoCampo(f[campoCamadas]) : [],
    };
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
      testScript: { type: 'BDD', text: scriptDoCenario(cenario) },
    });
    log(`Caso ${d.key} criado: ${cenario.nome}`);
    return d.key;
  }

  // Só leitura: o caso deste cenário já está no Zephyr? (mesmo nome e o rótulo do cenário ou a story ligada)
  async function buscarCasoExistente(cenario, storyKey) {
    if (cfg.dryRun) return null;
    try {
      // aspas e barras do nome vão escapadas: trocar por espaço faria a busca não achar e o caso duplicar
      const tql = `projectKey = "${cfg.jira.project}" AND name = "${cenario.nome.replace(/["\\]/g, m => `\\${m}`)}"`;
      const lista = await jira.buscarCasos(tql);
      const achado = (Array.isArray(lista) ? lista : lista?.values || []).find(c =>
        c.name === cenario.nome && ((c.labels || []).includes(cenario.id) || [].concat(c.issueLinks || []).some(l => (l?.issueKey || l?.key || l) === storyKey)));
      return achado?.key || null;
    } catch (e) {
      log(`não consegui conferir no Zephyr se o caso de "${cenario.nome}" já existe (${e.message}); interrompendo para evitar duplicidade`);
      throw e;
    }
  }

  // jaCriadas: os que o ponto de controle já tem; aoCriar: avisa cada um na hora (o Zeus grava);
  // conferirAntes: procura no Zephyr antes de criar. O Zeus liga sempre (fora do DRY_RUN): a story que volta
  // para "Em teste" ou roda de novo sem o .feature revisado reaproveita os casos em vez de duplicar (ADR 0033).
  // aoAchar: avisa o que já existia, para o resumo contar como reaproveitado e não como novo.
  async function criarCasos(cenarios, storyKey, { jaCriadas = {}, aoCriar = () => {}, aoAchar = () => {}, conferirAntes = false } = {}) {
    const chaves = {};
    for (const c of cenarios) { // em série: respeita o limite do Jira
      if (jaCriadas[c.id]) { chaves[c.id] = jaCriadas[c.id]; continue; }
      const existente = conferirAntes ? await buscarCasoExistente(c, storyKey) : null;
      if (existente) { log(`Caso ${existente} já estava no Zephyr: ${c.nome} (não cria de novo)`); aoAchar(c.id, existente); }
      chaves[c.id] = existente || await criarCaso(c, storyKey);
      aoCriar(c.id, chaves[c.id]);
    }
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

  return { lerStory, listarCampos, criarCasos, buscarCasoExistente, gravarResultado };
}

// campo próprio do Jira: texto, lista de textos ou opções ({ value } / { name })
export function valoresDoCampo(v) {
  if (v == null) return [];
  const lista = Array.isArray(v) ? v : [v];
  return lista.flatMap(x => (typeof x === 'string' ? x.split(/[,;]/) : [x?.value ?? x?.name ?? ''])).map(x => String(x).trim()).filter(Boolean);
}
