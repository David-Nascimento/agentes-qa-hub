// Pacote da story para ferramentas de fora (ex.: QA Automation Kit): arquivos JSON simples em saida/<STORY>/.
//   story.json  → título, critérios de aceite e a avaliação de cada um (o kit projeta os testes a partir dele)
//   casos.json  → cenário → chave do caso no Zephyr (o kit põe a tag @PROJ-T… em cada teste automatizado)
// Funções puras: quem grava é o Zeus ou o CLI. Nada de descrição completa nem dados pessoais: só o necessário.

export const VERSAO_PACOTE = 1;

export function montarStoryJson(story, avaliacao) {
  return {
    versao: VERSAO_PACOTE,
    origem: 'agentes-qa-hub',
    story: story.key,
    titulo: story.titulo,
    tipo: story.tipo || null,
    criterios: (avaliacao?.itens || []).map((i, n) => ({
      n: n + 1,
      texto: i.criterio,
      nota: i.nota, // ok | atencao | vago
      problemas: (i.problemas || []).map(p => ({ gravidade: p.gravidade, detalhe: p.detalhe, sugestao: p.sugestao })),
    })),
    qualidade: avaliacao ? { pontos: avaliacao.pontos, ok: avaliacao.ok, atencao: avaliacao.atencao, vagos: avaliacao.vagos } : null,
    geradoEm: new Date().toISOString(),
  };
}

// chave criada em DRY_RUN ("PROJ-T(simulado-…)") não existe no Zephyr: nunca vira tag
export const chaveSimulada = chave => /\(simulado-/.test(String(chave || ''));

export function montarCasosJson(storyKey, ciclo, cenarios, chaves = {}, criadas = {}) {
  const casos = cenarios.map(c => {
    const chave = chaves[c.id] || null;
    const simulado = chaveSimulada(chave);
    return {
      id: c.id,
      cenario: c.nome,
      tipo: c.tipo || null,
      chave: simulado ? null : chave,
      // a tag que o teste automatizado deve levar é a própria chave: @PROJ-T12
      tag: chave && !simulado ? `@${chave}` : null,
      novo: Boolean(criadas[c.id]),
      simulado,
    };
  });
  return {
    versao: VERSAO_PACOTE,
    origem: 'agentes-qa-hub',
    story: storyKey,
    ciclo: ciclo || null,
    simulado: casos.some(c => c.simulado),
    casos,
    geradoEm: new Date().toISOString(),
  };
}
