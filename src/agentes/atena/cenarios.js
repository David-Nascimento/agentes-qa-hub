// Atena: transforma os critérios de aceite de uma story em cenários BDD (Gherkin, pt-BR).
// Dois modos:
//   - regras (padrão): determinístico, mesma story → mesmos cenários. Funções puras, sem rede.
//   - IA (IA_PROVIDER no .env): um modelo sugere cenários, incluindo negativos e de borda. A resposta é validada,
//     cada critério precisa estar coberto, e qualquer falha volta para as regras. O cliente de IA é injetado.
import { mascararDados } from '../../integracoes/ia.js';
import { avaliarCriterio } from './criterios.js';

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

// Critérios da story: do campo próprio do Jira, se configurado (story.criterios), ou da seção da descrição.
export function criteriosDaStory(story) {
  return Array.isArray(story?.criterios) && story.criterios.length ? story.criterios : extrairCriterios(story?.descricao);
}

// Valor de um campo do Jira (texto, lista, objeto ou documento ADF) → lista de critérios
export function criteriosDoCampo(valor) {
  if (valor == null) return [];
  if (Array.isArray(valor)) return valor.flatMap(criteriosDoCampo);
  if (typeof valor === 'object') {
    if (valor.type === 'doc' || Array.isArray(valor.content)) {
      // ADF (Jira Cloud): cada parágrafo ou item de lista vira uma linha
      const linhas = [];
      const andar = n => {
        if (n.type === 'paragraph' || n.type === 'listItem') {
          const txt = JSON.stringify(n).match(/"text":"((?:[^"\\]|\\.)*)"/g)?.map(x => JSON.parse(x.slice(7))).join('') || '';
          if (txt.trim()) linhas.push(txt.trim());
          return;
        }
        (n.content || []).forEach(andar);
      };
      andar(valor);
      return linhas;
    }
    return criteriosDoCampo(valor.value ?? valor.name ?? valor.text ?? '');
  }
  return String(valor)
    .split(/\r?\n/)
    .map(l => l.replace(MARCADOR, '').trim())
    .filter(l => l && !TITULO_CRITERIOS.test(l));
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
  const criterios = criteriosDaStory(story);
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
  return { story: story.key, titulo: story.titulo, cenarios, origem: 'regras' };
}

// ---------------------------------------------------------------- IA

const TIPOS = new Set(['positivo', 'negativo', 'borda']);
const PASSO = /^(Dado|Dada|Dados|Dadas|Quando|Então|E|Mas)\s+\S/;

export const SISTEMA_ATENA = `Você é a Atena, analista de QA sênior. Escreve cenários de teste em Gherkin, em português do Brasil.
Regras:
- Cada critério de aceite precisa de pelo menos um cenário "positivo" que o cubra.
- Acrescente cenários "negativo" (entrada inválida, permissão, erro) e "borda" (limites, vazio, duplicado) quando fizerem sentido para a story.
- Não invente regra de negócio que não esteja na story: cenários negativos e de borda testam o que a story já diz.
- Nome do cenário: curto (até 80 caracteres), começa com verbo ou sujeito, sem a palavra "Cenário".
- Passos começam com Dado, Quando, Então, E ou Mas. Um "Quando" por cenário.
- Responda SOMENTE com JSON neste formato:
{"cenarios":[{"criterio":1,"tipo":"positivo","nome":"...","passos":["Dado ...","Quando ...","Então ..."]}]}
"criterio" é o número do critério coberto (1, 2, ...) ou 0 quando o cenário é extra (negativo ou de borda geral).`;

export function montarPedido(story, criterios, max) {
  const lista = criterios.map((c, i) => `${i + 1}. ${mascararDados(c)}`).join('\n');
  return [
    `Story ${story.key}: ${mascararDados(story.titulo)}`,
    '',
    'Contexto (resumo da descrição):',
    mascararDados(String(story.descricao || '').slice(0, 1500)),
    '',
    'Critérios de aceite:',
    lista,
    '',
    `Gere no máximo ${max} cenários no total.`,
  ].join('\n');
}

// Valida a resposta do modelo; devolve os cenários bons e quais critérios ficaram sem cobertura.
export function validarRespostaIA(resposta, criterios, max) {
  const lista = Array.isArray(resposta?.cenarios) ? resposta.cenarios : [];
  const validos = [];
  for (const c of lista.slice(0, max)) {
    const passos = Array.isArray(c?.passos) ? c.passos.map(p => String(p).trim()).filter(Boolean) : [];
    const nome = String(c?.nome || '').replace(/^cen[áa]rio:\s*/i, '').trim();
    const idx = Number.isInteger(c?.criterio) ? c.criterio : 0;
    const ok =
      nome && nome.length <= 120 && passos.length >= 2 && passos.every(p => PASSO.test(p)) &&
      passos.filter(p => p.startsWith('Quando')).length >= 1 && idx >= 0 && idx <= criterios.length;
    if (ok) validos.push({ nome, passos, criterio: idx, tipo: TIPOS.has(c.tipo) ? c.tipo : 'positivo' });
  }
  const cobertos = new Set(validos.filter(v => v.criterio > 0).map(v => v.criterio));
  const descobertos = criterios.map((_, i) => i + 1).filter(n => !cobertos.has(n));
  return { validos, descobertos };
}

// Gera com IA. Nunca quebra o fluxo: sem critérios, resposta inválida ou erro de rede → cenários por regras.
export async function gerarCenariosComIA(story, ia, { max = 12, log = () => {} } = {}) {
  const base = gerarCenarios(story);
  const criterios = criteriosDaStory(story);
  if (!ia || !criterios.length) return base;
  let resposta;
  try {
    resposta = await ia.gerarJSON(SISTEMA_ATENA, montarPedido(story, criterios, max));
  } catch (e) {
    log(`IA indisponível (${e.message}); usando as regras`);
    return base;
  }
  const { validos, descobertos } = validarRespostaIA(resposta, criterios, max);
  if (!validos.length) {
    log('Resposta da IA sem cenários válidos; usando as regras');
    return base;
  }
  // critério que a IA não cobriu entra pelas regras, para nenhum ficar de fora
  const complementos = descobertos.map(n => ({ ...base.cenarios[n - 1], tipo: 'positivo', origem: 'regras' }));
  if (complementos.length) log(`${complementos.length} critério(s) sem cenário da IA completado(s) pelas regras`);
  const todos = [
    ...validos.map(v => ({
      nome: cap(encurtar(v.nome, 90)),
      criterio: v.criterio ? criterios[v.criterio - 1] : '(cenário extra sugerido pela IA)',
      passos: v.passos,
      tipo: v.tipo,
      revisar: false,
      origem: 'ia',
    })),
    ...complementos,
  ];
  const cenarios = todos.map((c, i) => ({ ...c, id: `${story.key}-CA${String(i + 1).padStart(2, '0')}` }));
  return { story: story.key, titulo: story.titulo, cenarios, origem: `ia:${ia.provider}/${ia.modelo}` };
}

// Monta o .feature. Com as chaves do Zephyr (depois do Hermes), cada cenário ganha a tag e a chave no nome,
// o que permite casar o resultado do Jenkins com o caso certo.
export function montarFeature({ story, titulo, cenarios, origem }, chaves = {}) {
  const out = [`# language: pt`];
  if (origem?.startsWith('ia:')) out.push(`# Cenários sugeridos por IA (${origem.slice(3)}): revise antes de automatizar.`);
  out.push(`@${story}`, `Funcionalidade: ${titulo}`, '');
  for (const c of cenarios) {
    const chave = chaves[c.id];
    if (c.revisar) out.push('  # REVISAR: critério fora do formato Dado/Quando/Então');
    if (c.criterio && !c.criterio.startsWith('(')) {
      const av = avaliarCriterio(c.criterio);
      const graves = av.problemas.filter(p => p.gravidade === 'alta').map(p => p.detalhe);
      if (graves.length) out.push(`  # ATENÇÃO: critério vago (${graves.join('; ')}). Ajuste a story antes de automatizar.`);
    }
    const tipo = c.tipo && c.tipo !== 'positivo' ? ` @${c.tipo}` : '';
    out.push(`  ${chave ? `@${chave} ` : ''}@${c.id}${tipo}`);
    out.push(`  ${c.esquema ? 'Esquema do Cenário' : 'Cenário'}: ${chave ? `${chave} ` : ''}${c.nome}`);
    for (const p of c.passos) out.push(`    ${p}`);
    if (c.esquema && c.exemplos?.linhas?.length) {
      out.push('', '    Exemplos:');
      for (const l of [c.exemplos.cabecalho, ...c.exemplos.linhas]) out.push(`      | ${l.join(' | ')} |`);
    }
    out.push('');
  }
  return out.join('\n');
}
