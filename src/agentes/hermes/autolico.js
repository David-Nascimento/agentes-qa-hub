// Autólico, subagente do Hermes (ADR 0039): cria os casos de teste no Zephyr, sem duplicar.
// Antes de criar, procura um caso igual da mesma story (ADR 0033); se a busca falhar, interrompe.
import { passosParaBddIngles, scriptDoCenario } from '../atena/feature.js';
import { logDoSubagente } from '../subagentes.js';

export function criarAutolico(cfg, jira) {
  const log = logDoSubagente('Autólico', cfg);

  async function criarCaso(cenario, storyKey) {
    if (cfg.dryRun) {
      const key = `${cfg.jira.project}-T(simulado-${cenario.id})`;
      log(`[dry-run] criaria ${key}: ${cenario.nome}`);
      return key;
    }
    const proprios = cfg.zephyr?.camposProprios || {};
    const corpo = texto => ({
      projectKey: cfg.jira.project,
      name: cenario.nome,
      objective: cenario.criterio,
      status: 'Draft',
      labels: ['agentes-ia', cenario.id],
      issueLinks: [storyKey],
      testScript: { type: 'BDD', text: texto },
      ...(Object.keys(proprios).length ? { customFields: proprios } : {}), // ZEPHYR_CUSTOM_FIELDS
    });
    const texto = scriptDoCenario(cenario);
    let d;
    try {
      d = await jira.criarCasoTeste(corpo(texto));
    } catch (e) {
      // Zephyr com o BDD só em inglês: repete uma vez com Given/When/Then (o texto dos passos não muda)
      if (e.status !== 400 || !/invalid\s*bdd|bdd\s*script|gherkin/i.test(e.message || '')) throw e;
      log(`o Zephyr recusou o BDD em português; mandando com as palavras-chave em inglês: ${cenario.nome}`);
      d = await jira.criarCasoTeste(corpo(passosParaBddIngles(texto)));
    }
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

  return { criarCasos, buscarCasoExistente };
}
