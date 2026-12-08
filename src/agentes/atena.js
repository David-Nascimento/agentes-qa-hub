// Atena: transforma os critérios de aceite de uma story em cenários BDD (Gherkin, pt-BR).
// Determinística de propósito: mesma story, mesmos cenários. A troca por um modelo de IA fica para o Antigravity.

const TITULO_CRITERIOS = /crit[ée]rios?\s+de\s+aceit/i;
const MARCADOR = /^\s*(?:[-*#•]+|\d+[.)])\s+/;
const TITULO_SECAO = /^\s*(?:h\d\.\s*)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ][^.!?]{2,60}:?\s*$/;

// Extrai os itens da seção "Critérios de aceite" (texto do Jira, wiki markup ou markdown simples).
export function extrairCriterios(descricao = '') {
  const linhas = String(descricao).split(/\r?\n/);
  const ini = linhas.findIndex(l => TITULO_CRITERIOS.test(l));
  if (ini < 0) return [];
  const itens = [];
  for (const linha of linhas.slice(ini + 1)) {
    if (!linha.trim()) continue;
    if (MARCADOR.test(linha)) {
      itens.push(linha.replace(MARCADOR, '').trim());
      continue;
    }
    if (TITULO_SECAO.test(linha) && itens.length) break; // começou outra seção
    if (itens.length) itens[itens.length - 1] += ' ' + linha.trim(); // continuação do item
  }
  return itens.filter(Boolean);
}

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const limpar = s => s.replace(/[.;]+$/, '').trim();

// "Dado X, quando Y, então Z" → passos Gherkin. Sem esse formato, vira um cenário genérico para revisão.
export function criterioParaPassos(criterio) {
  const m = criterio.match(/^\s*dad[oa]s?\s+(.+?)[,;]?\s+quando\s+(.+?)[,;]?\s+ent[ãa]o\s+(.+)$/i);
  if (m) {
    const [, dado, quando, entao] = m.map(limpar);
    const extras = entao.split(/\s+e\s+(?=(?:o|a|os|as|um|uma|deve|exibe|mostra)\b)/i);
    return {
      formatado: true,
      passos: [`Dado ${dado}`, `Quando ${quando}`, `Então ${extras[0]}`, ...extras.slice(1).map(x => `E ${x}`)],
      resumo: limpar(extras[0]),
    };
  }
  return {
    formatado: false,
    passos: [
      'Dado o contexto descrito na story',
      `Quando ${limpar(criterio).replace(/^./, ch => ch.toLowerCase())}`,
      'Então o comportamento esperado é atendido',
    ],
    resumo: limpar(criterio),
  };
}

const encurtar = (s, n = 70) => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);

export function gerarCenarios(story) {
  const criterios = extrairCriterios(story.descricao);
  const cenarios = criterios.map((c, i) => {
    const { passos, resumo, formatado } = criterioParaPassos(c);
    return {
      id: `${story.key}-CA${String(i + 1).padStart(2, '0')}`,
      nome: cap(encurtar(resumo)),
      criterio: c,
      passos,
      revisar: !formatado,
    };
  });
  return { story: story.key, titulo: story.titulo, cenarios };
}

// Monta o .feature. Com as chaves do Zephyr (depois do Hermes), cada cenário ganha a tag e a chave no nome,
// o que permite casar o resultado do Jenkins com o caso certo.
export function montarFeature({ story, titulo, cenarios }, chaves = {}) {
  const out = [`# language: pt`, `@${story}`, `Funcionalidade: ${titulo}`, ''];
  for (const c of cenarios) {
    const chave = chaves[c.id];
    if (c.revisar) out.push('  # REVISAR: critério fora do formato Dado/Quando/Então');
    out.push(`  ${chave ? `@${chave} ` : ''}@${c.id}`);
    out.push(`  Cenário: ${chave ? `${chave} ` : ''}${c.nome}`);
    for (const p of c.passos) out.push(`    ${p}`);
    out.push('');
  }
  return out.join('\n');
}
