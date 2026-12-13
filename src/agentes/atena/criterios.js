// Atena · avaliação dos critérios de aceite, antes de gerar qualquer cenário.
// Critério vago gera cenário vago: aqui a ambiguidade aparece ainda no refinamento da story.
// Determinístico e local (nada sai da máquina). Funções puras.

const VAGOS = [
  ['rápido', 'rapido', 'rapidamente', 'lento', 'devagar', 'ágil', 'performático', 'instantâneo', 'em tempo hábil'],
  ['adequado', 'adequada', 'adequadamente', 'apropriado', 'apropriada', 'corretamente', 'correto', 'correta', 'devidamente'],
  ['fácil', 'facilmente', 'intuitivo', 'intuitiva', 'amigável', 'simples', 'bonito', 'bonita', 'agradável', 'claro', 'clara'],
  ['bom', 'boa', 'melhor', 'eficiente', 'robusto', 'seguro', 'segura', 'confiável', 'otimizado', 'moderno'],
  ['etc', 'entre outros', 'dentre outros', 'e afins', 'e similares', 'e/ou'],
  ['se possível', 'quando necessário', 'quando aplicável', 'normalmente', 'geralmente', 'eventualmente', 'às vezes', 'talvez'],
  ['alguns', 'algumas', 'vários', 'várias', 'muitos', 'muitas', 'poucos', 'poucas', 'grande', 'pequeno', 'alto', 'baixo'],
].flat();

const SUGESTAO_VAGO = {
  rápido: 'defina o tempo esperado (ex.: "em até 2 segundos")',
  adequado: 'diga qual é o resultado esperado, com o valor ou a mensagem exata',
  corretamente: 'troque por o que exatamente deve acontecer (campo, valor, status)',
  fácil: 'descreva o comportamento observável (ex.: "em no máximo 3 cliques")',
  intuitivo: 'descreva o comportamento observável em vez da percepção',
  etc: 'liste todos os casos; "etc." deixa casos de fora do teste',
  'e/ou': 'separe em critérios diferentes: cada um com uma única combinação',
  'se possível': 'decida se é obrigatório; requisito opcional não vira teste',
  vários: 'informe a quantidade ou o limite exato',
  seguro: 'diga a regra de segurança concreta (ex.: "sem token → HTTP 401")',
};

const RESULTADO = /\bent[ãa]o\b|\bdeve(?:m|r[áa])?\b|\bexib[ea]|\bmostr[ae]|\bretorn[ae]|\bapresent[ae]|\bfica(?:m|r[áa])?\b|\bé\s+(?:exibid|redirecionad|bloquead|cread|salv|enviad)|\bstatus\b|\bmensagem\b|\bHTTP\s*\d{3}\b/i;
const LIMITE = /\b(limite|m[áa]ximo|m[íi]nimo|at[ée]|acima de|abaixo de|maior que|menor que|tamanho|quantidade|prazo|tempo)\b/i;
const NUMERO = /\d/;
// no começo, ou depois do título de um cenário em várias linhas ("Título:\nDado …")
const PROTOCOLO = /(?:^|\n)\s*dad[oa]s?\s+[\s\S]+?quando\s+[\s\S]+?ent[ãa]o\s+/i;
const esc = s => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const REGEX_VAGOS = VAGOS.map(t => ({ termo: t, re: new RegExp(`(^|[^\\p{L}])${esc(t)}(?=$|[^\\p{L}])`, 'iu') }));

export function avaliarCriterio(texto) {
  const t = String(texto || '').trim();
  const problemas = [];
  const add = (tipo, gravidade, detalhe, sugestao) => problemas.push({ tipo, gravidade, detalhe, sugestao });

  if (!RESULTADO.test(t)) {
    add('sem-resultado', 'alta', 'não diz o resultado esperado', 'complete com "então <o que o usuário vê ou o sistema retorna>"');
  }
  for (const { termo, re } of REGEX_VAGOS) {
    if (re.test(t)) {
      const base = Object.keys(SUGESTAO_VAGO).find(k => termo.startsWith(k.slice(0, 5))) || termo;
      add('termo-vago', 'alta', `termo vago: "${termo}"`, SUGESTAO_VAGO[base] || 'troque por um valor ou comportamento que dê para medir');
    }
  }
  if (LIMITE.test(t) && !NUMERO.test(t)) {
    add('limite-sem-valor', 'alta', 'fala de limite, tempo ou quantidade sem número', 'informe o valor exato (ex.: "até 3 tentativas")');
  }
  const quandos = (t.match(/\bquando\b/gi) || []).length;
  if (quandos > 1) add('varias-acoes', 'media', `${quandos} ações ("quando") no mesmo critério`, 'separe em um critério por ação');
  // cenário em várias linhas tem título e passos: o limite é maior que o de um critério de uma frase
  if (t.split(/\s+/).length > (t.includes('\n') ? 90 : 45)) add('longo', 'media', 'critério longo demais', 'quebre em critérios menores, um comportamento cada');
  if (!PROTOCOLO.test(t)) {
    add('fora-do-formato', 'baixa', 'não está no formato Dado/Quando/Então', 'reescreva como "Dado <contexto>, quando <ação>, então <resultado>"');
  }

  const altas = problemas.filter(p => p.gravidade === 'alta').length;
  const medias = problemas.filter(p => p.gravidade === 'media').length;
  const nota = altas ? 'vago' : medias || problemas.length ? 'atencao' : 'ok';
  return { criterio: t, nota, problemas };
}

export function avaliarCriterios(criterios = []) {
  const itens = criterios.map(avaliarCriterio);
  const conta = n => itens.filter(i => i.nota === n).length;
  const total = itens.length;
  // pontuação simples: ok vale 1, atenção 0,5, vago 0
  const pontos = total ? Math.round(((conta('ok') + conta('atencao') * 0.5) / total) * 100) : 0;
  return {
    total,
    ok: conta('ok'),
    atencao: conta('atencao'),
    vagos: conta('vago'),
    pontos,
    semCriterios: total === 0,
    itens,
  };
}

export function relatorioAvaliacao(story, av) {
  const icone = { ok: '✅', atencao: '⚠️', vago: '❌' };
  const linhas = [
    `# Avaliação dos critérios de aceite · ${story.key}`,
    '',
    `**${story.titulo}**`,
    '',
  ];
  if (av.semCriterios) {
    linhas.push('❌ A story não tem a seção **"Critérios de aceite"**. Sem ela, não há como gerar cenários confiáveis.');
    return linhas.join('\n') + '\n';
  }
  linhas.push(
    `Qualidade: **${av.pontos}/100** · ${av.ok} ok · ${av.atencao} com atenção · ${av.vagos} vago(s)`,
    '',
    '| # | Critério | Nota | O que melhorar |',
    '| --- | --- | --- | --- |',
    ...av.itens.map(
      (i, n) =>
        `| ${n + 1} | ${i.criterio.replace(/:\n/, ': ').replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|')} | ${icone[i.nota]} ${i.nota} | ${
          i.problemas.filter(p => p.gravidade !== 'baixa').map(p => `${p.detalhe}: ${p.sugestao}`).join('<br>') ||
          (i.problemas.length ? i.problemas[0].sugestao : '—')
        } |`
    ),
    '',
    av.vagos
      ? '> Critérios vagos geram cenários vagos. Ajuste a story no refinamento antes de automatizar.'
      : '> Critérios prontos para virar cenários.'
  );
  return linhas.join('\n') + '\n';
}
