// Pã, subagente do Hermes (ADR 0039): lê a story no Jira (campos, critérios e sinais de camada).
// Só leitura. Quem chama é o Hermes; as chamadas à API ficam em src/integracoes/jira-zephyr.js.
import { criteriosDoCampo } from '../atena/index.js';
import { logDoSubagente } from '../subagentes.js';

export function criarPa(cfg, jira) {
  const log = logDoSubagente('Pã', cfg);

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

  return { lerStory, listarCampos };
}

// campo próprio do Jira: texto, lista de textos ou opções ({ value } / { name })
export function valoresDoCampo(v) {
  if (v == null) return [];
  const lista = Array.isArray(v) ? v : [v];
  return lista.flatMap(x => (typeof x === 'string' ? x.split(/[,;]/) : [x?.value ?? x?.name ?? ''])).map(x => String(x).trim()).filter(Boolean);
}
