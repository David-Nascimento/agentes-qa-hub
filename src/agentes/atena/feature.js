// Atena · leitura de um .feature revisado (pelo QA ou pelo agente da IDE, como o Antigravity).
// O arquivo revisado passa a ser a fonte da verdade: o Zeus executa o que está nele em vez de gerar de novo.
// Funções puras.

// Texto do caso no Zephyr (script BDD): os passos e, num Esquema do Cenário, a tabela de Exemplos.
export function scriptDoCenario(c) {
  const linhas = [...c.passos];
  if (c.esquema && c.exemplos?.linhas?.length) {
    const tabela = [c.exemplos.cabecalho, ...c.exemplos.linhas];
    const larg = c.exemplos.cabecalho.map((_, k) => Math.max(...tabela.map(l => String(l[k] ?? '').length)));
    linhas.push('', 'Exemplos:', ...tabela.map(l => `  | ${l.map((x, k) => String(x ?? '').padEnd(larg[k])).join(' | ')} |`));
  }
  return linhas.join('\n');
}

// Zephyr que só aceita Gherkin em inglês (HTTP 400 "Invalid BDD Script"): as palavras-chave do começo de
// cada linha viram Given/When/Then/And/But (e Examples); o resto do texto fica em português. Puro.
const EM_INGLES = [[/^(\s*)Dado\b/i, 'Given'], [/^(\s*)Dada\b/i, 'Given'], [/^(\s*)Dados\b/i, 'Given'], [/^(\s*)Dadas\b/i, 'Given'],
  [/^(\s*)Quando\b/i, 'When'], [/^(\s*)Ent[ãa]o\b/i, 'Then'], [/^(\s*)E\b/, 'And'], [/^(\s*)Mas\b/i, 'But'], [/^(\s*)Exemplos:/i, 'Examples:']];
export function passosParaBddIngles(texto = '') {
  return String(texto).split('\n').map(l => {
    for (const [re, en] of EM_INGLES) if (re.test(l)) return l.replace(re, `$1${en}`);
    return l;
  }).join('\n');
}

const CENARIO = /^\s*(?:Cen[áa]rio|Exemplo|Scenario):\s*(.+?)\s*$/i;
const ESQUEMA = /^\s*(?:Esquema do Cen[áa]rio|Delinea[çc][ãa]o do Cen[áa]rio|Scenario Outline|Scenario Template):\s*(.+?)\s*$/i;
const FUNC = /^\s*(?:Funcionalidade|Caracter[íi]stica|Feature):\s*(.+?)\s*$/i;
const PASSO = /^\s*(Dad[oa]s?|Quando|Ent[ãa]o|E|Mas|Given|When|Then|And|But|\*)\s+\S/;
const EXEMPLOS = /^\s*(?:Exemplos|Cen[áa]rios|Examples):/i;
const BLOCO = /^\s*(?:Contexto|Cen[áa]rio de Fundo|Background|Regra|Rule):/i;
const CHAVE_CASO = /^@([A-Z][A-Z0-9_]*-T\d+)$/;
const CAMADA_TAG = { '@api': 'api', '@web': 'web', '@app': 'app', '@mobile': 'app' };

export function lerFeature(texto, storyKey) {
  const linhas = String(texto).replace(/\r\n/g, '\n').split('\n');
  const cenarios = [];
  const avisos = [];
  let titulo = '';
  let tagsPendentes = [];
  let linhaTags = -1;
  let atual = null;
  let tagsDaFeature = [];

  let lendoExemplos = false;
  let novoBloco = false;
  const fechar = () => {
    if (!atual) return;
    lendoExemplos = false;
    if (!atual.passos.length) avisos.push(`${atual.esquema ? 'Esquema do Cenário' : 'Cenário'} "${atual.nome}" sem passos: ignorado`);
    else if (atual.esquema && !atual.exemplos.linhas.length) avisos.push(`Esquema do Cenário "${atual.nome}" sem linhas de Exemplos: ignorado`);
    else {
      if (atual.esquema) {
        const usadas = new Set([...atual.passos.join(' ').matchAll(/<([^>]+)>/g)].map(x => x[1]));
        const faltam = [...usadas].filter(c => !atual.exemplos.cabecalho.includes(c));
        if (faltam.length) avisos.push(`Esquema "${atual.nome}": ${faltam.map(c => `<${c}>`).join(', ')} sem coluna nos Exemplos`);
      }
      cenarios.push(atual);
    }
    atual = null;
  };

  linhas.forEach((linha, i) => {
    const t = linha.trim();
    if (!t || t.startsWith('#')) return;
    if (t.startsWith('@')) {
      if (linhaTags === -1 || i !== linhaTags + 1 || !tagsPendentes.length) {
        tagsPendentes = [];
      }
      tagsPendentes.push(...t.split(/\s+/).filter(x => x.startsWith('@')));
      linhaTags = i;
      return;
    }
    let m;
    if ((m = t.match(FUNC))) {
      titulo = m[1];
      tagsDaFeature = tagsPendentes;
      tagsPendentes = [];
      linhaTags = -1;
      return;
    }
    const esquema = t.match(ESQUEMA);
    if ((m = esquema || t.match(CENARIO))) {
      fechar();
      const tags = tagsPendentes;
      const chave = tags.map(x => x.match(CHAVE_CASO)?.[1]).find(Boolean) || null;
      const nome = chave && m[1].startsWith(chave) ? m[1].slice(chave.length).trim() : m[1];
      const tipo = tags.includes('@negativo') ? 'negativo' : tags.includes('@borda') ? 'borda' : 'positivo';
      // cobertura esperada: @api, @web, @app (@mobile vale como app), no cenário ou na Funcionalidade
      const camadas = [...new Set([...tagsDaFeature, ...tags].map(x => CAMADA_TAG[x.toLowerCase()]).filter(Boolean))];
      const idTag = tags.find(x => x.startsWith(`@${storyKey}-`));
      atual = {
        id: idTag ? idTag.slice(1) : null,
        chave,
        nome,
        tipo,
        passos: [],
        criterio: '(cenário revisado)',
        revisar: false,
        origem: 'revisado',
        ...(camadas.length ? { camadas } : {}),
        linhaCenario: i,
        linhaTags: tagsPendentes.length ? linhaTags : -1,
        // Esquema do Cenário (ADR 0029): um caso no Zephyr com a tabela; cada linha é uma execução
        ...(esquema ? { esquema: true, exemplos: { cabecalho: [], linhas: [] } } : {}),
      };
      lendoExemplos = false;
      tagsPendentes = [];
      linhaTags = -1;
      return;
    }
    if (EXEMPLOS.test(t) && atual?.esquema) {
      lendoExemplos = true; // vários blocos de Exemplos se juntam (mesmo cabeçalho)
      novoBloco = true;
      return;
    }
    if (BLOCO.test(t) || EXEMPLOS.test(t)) {
      fechar();
      return;
    }
    if (lendoExemplos && atual?.esquema && t.startsWith('|')) {
      const celulas = t.replace(/^\||\|$/g, '').split('|').map(x => x.trim());
      const ex = atual.exemplos;
      if (novoBloco) {
        novoBloco = false;
        if (!ex.cabecalho.length) ex.cabecalho = celulas;
        else if (celulas.join('|') !== ex.cabecalho.join('|')) avisos.push(`Esquema "${atual.nome}": bloco de Exemplos com outras colunas (${celulas.join(', ')}): ignorado`), (lendoExemplos = false);
        return;
      }
      if (celulas.length !== ex.cabecalho.length) { avisos.push(`Esquema "${atual.nome}": linha de exemplo com ${celulas.length} coluna(s), esperado ${ex.cabecalho.length}: ignorada`); return; }
      ex.linhas.push(celulas);
      return;
    }
    if (atual && PASSO.test(t)) atual.passos.push(t);
  });
  fechar();

  // id estável para cenários novos que o revisor incluiu sem tag
  let n = 0;
  for (const c of cenarios) if (!c.id) c.id = `${storyKey}-RV${String(++n).padStart(2, '0')}`;

  const storyDaFeature = tagsDaFeature.map(x => x.slice(1)).find(x => /^[A-Z][A-Z0-9_]*-\d+$/.test(x));
  return { story: storyKey, storyDaFeature: storyDaFeature || null, titulo, cenarios, avisos, origem: 'revisado' };
}

// Escreve as chaves dos casos recém-criados no próprio arquivo revisado, sem mexer no resto.
// Assim a próxima execução reaproveita os casos em vez de criar duplicados.
export function anotarFeature(texto, cenarios, chaves) {
  const fimDeLinha = String(texto).includes('\r\n') ? '\r\n' : '\n';
  const linhas = String(texto).replace(/\r\n/g, '\n').split('\n');
  // de baixo para cima, para os índices continuarem válidos ao inserir linhas
  for (const c of [...cenarios].sort((a, b) => b.linhaCenario - a.linhaCenario)) {
    const chave = chaves[c.id];
    if (!chave || c.chave) continue;
    linhas[c.linhaCenario] = linhas[c.linhaCenario].replace(/(:\s*)(.+)$/, `$1${chave} $2`);
    if (c.linhaTags >= 0) {
      linhas[c.linhaTags] = linhas[c.linhaTags].replace(/^(\s*)/, `$1@${chave} `);
    } else {
      const recuo = linhas[c.linhaCenario].match(/^\s*/)[0];
      linhas.splice(c.linhaCenario, 0, `${recuo}@${chave} @${c.id}`);
    }
  }
  return linhas.join(fimDeLinha);
}
