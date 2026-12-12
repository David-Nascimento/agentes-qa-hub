// Leitor de JUnit XML sem dependências: o formato que quase todo executor de testes sabe gerar.
// Testado com a saída de Playwright, Cypress (mocha-junit-reporter), RSpec (rspec_junit_formatter),
// Karate, pytest (--junitxml) e k6 (jUnit do jslib). Função pura: recebe o texto, devolve os casos.
//
//   <testsuites><testsuite name="Login">
//     <testcase name="PROJ-T12 Login com sucesso" classname="login.spec.ts" time="1.2"/>
//     <testcase name="PROJ-T13 Senha errada" time="0.8"><failure message="expected 401">…</failure></testcase>
//     <testcase name="PROJ-T14 Bloqueio"><skipped/></testcase>
//   </testsuite></testsuites>

// Tetos para ler JUnit em memória (ADR 0036): um relatório real tem de KB a poucos MB.
// Acima disso é arquivo errado (log, vídeo, dump) e vira erro claro, sem encher a memória.
export const LIMITES_JUNIT = { arquivos: 500, porArquivo: 50 * 1024 * 1024, total: 200 * 1024 * 1024 };
const mb = n => `${Math.round(n / 1024 / 1024)} MB`;
// lista [{ nome, bytes }] → mensagem do primeiro teto estourado, ou null
export function passouDoTeto(lista, limites = {}) {
  const t = { ...LIMITES_JUNIT, ...limites };
  if (lista.length > t.arquivos) return `${lista.length} arquivos .xml (o teto é ${t.arquivos}): aponte o EXECUTOR_JUNIT para a pasta do relatório, não para a pasta do projeto`;
  const grande = lista.find(a => a.bytes > t.porArquivo);
  if (grande) return `${grande.nome} tem ${mb(grande.bytes)} (o teto por arquivo é ${mb(t.porArquivo)})`;
  const soma = lista.reduce((n, a) => n + a.bytes, 0);
  if (soma > t.total) return `os .xml somam ${mb(soma)} (o teto é ${mb(t.total)})`;
  return null;
}

const ENTIDADES = { lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" };
export function decodificar(texto = '') {
  return String(texto).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (inteiro, e) => {
    if (e[0] === '#') {
      const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : inteiro;
    }
    return ENTIDADES[e.toLowerCase()] ?? inteiro;
  });
}

function atributos(texto = '') {
  const attrs = {};
  for (const m of texto.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) attrs[m[1]] = decodificar(m[2] ?? m[3]);
  return attrs;
}

// "1.234", "1,234.5" (milhar) ou "0,8" (vírgula decimal) → segundos
function segundos(valor) {
  if (valor == null || valor === '') return 0;
  let t = String(valor).trim();
  t = t.includes('.') ? t.replace(/,/g, '') : t.replace(',', '.');
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

// a linha que explica a falha: a mensagem, ou a linha útil do texto (Error: …, expected …), com Expected/Received
const GENERICA = /^(failed|failure|error|erro|match failed)$|^\S+:\d+:\d+\b/i; // "failed", ou só a posição (Playwright)
function motivoDaFalha(falha) {
  const msg = (falha.attrs.message || '').replace(/\s*\r?\n\s*/g, ' ').trim();
  const linhas = falha.texto.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const util = linhas.find(l => /(Exception|Error)\b.*:|expected|esperad|assert|status code|mismatch|falhou|failed|timed out/i.test(l)) || linhas[0] || '';
  let base = msg && !GENERICA.test(msg) ? msg : util || msg || falha.attrs.type || falha.tag;
  // Selenium/Appium: a mensagem não diz o tipo; "NoSuchElementException: …" ajuda a achar a causa
  const tipo = String(falha.attrs.type || '').split(/[.:]+/).pop();
  if (/(Exception|Error)$/.test(tipo) && !/Assert|Expectation/.test(tipo) && !base.includes(tipo)) base = `${tipo}: ${base}`;
  // Playwright e Jest explicam em linhas separadas: junta "Expected …" e "Received …"
  const detalhes = linhas.filter(l => /^(Expected|Received)( string| value)?:/i.test(l) && !base.includes(l)).slice(0, 2);
  if (detalhes.length) base += ` · ${detalhes.join(' · ')}`;
  return base.slice(0, 300);
}

const TOKEN = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)([A-Za-z_][\w:.-]*)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>/g;

export function lerJUnit(xml = '', { arquivo = '' } = {}) {
  const texto = String(xml).replace(/^﻿/, '');
  if (!/<testsuites?\b|<testcase\b/.test(texto)) {
    throw Object.assign(new Error(`${arquivo || 'O arquivo'} não parece um JUnit XML (sem <testsuite> nem <testcase>)`), {
      categoria: 'dados',
      acao: 'Confira o caminho em EXECUTOR_JUNIT e se o executor está com o reporter JUnit ligado.',
    });
  }
  const casos = [];
  const suites = [];
  let caso = null; // testcase aberto
  let filho = null; // failure/error/skipped aberto dentro do testcase
  let ultimo = 0;

  const fecharCaso = () => {
    const falha = caso.filhos.find(f => f.tag === 'failure' || f.tag === 'error');
    const pulado = caso.filhos.some(f => f.tag === 'skipped' || f.tag === 'disabled');
    const status = falha ? 'fail' : pulado ? 'skip' : /^(skipped|disabled|ignored|pending)$/i.test(caso.attrs.status || '') ? 'skip' : /^(failed|failure|error)$/i.test(caso.attrs.status || '') ? 'fail' : 'pass';
    casos.push({
      nome: (caso.attrs.name || '').trim(),
      classe: caso.attrs.classname || caso.attrs.class || suites.at(-1) || '',
      status,
      duracao: segundos(caso.attrs.time),
      erro: falha ? motivoDaFalha(falha) : '',
      ...(arquivo ? { arquivo } : {}),
    });
    caso = null;
  };

  for (const m of texto.matchAll(TOKEN)) {
    const intervalo = texto.slice(ultimo, m.index);
    ultimo = m.index + m[0].length;
    if (filho) filho.texto += decodificar(intervalo);
    if (m[1] !== undefined) { // CDATA
      if (filho) filho.texto += m[1];
      continue;
    }
    const [, , fecha, tagBruta, attrsTexto, autoFecha] = m;
    if (!tagBruta) continue; // comentário, <?xml?>, DOCTYPE
    const tag = tagBruta.toLowerCase();
    if (!fecha) {
      const attrs = atributos(attrsTexto);
      if (tag === 'testsuite') {
        if (!autoFecha) suites.push(attrs.name || '');
      } else if (tag === 'testcase') {
        if (caso) fecharCaso(); // testcase sem fechamento: fecha o anterior
        caso = { attrs, filhos: [] };
        if (autoFecha) fecharCaso();
      } else if (caso && ['failure', 'error', 'skipped', 'disabled'].includes(tag)) {
        const f = { tag, attrs, texto: '' };
        caso.filhos.push(f);
        if (!autoFecha) filho = f;
      }
    } else if (tag === 'testsuite') {
      suites.pop();
    } else if (tag === 'testcase' && caso) {
      fecharCaso();
    } else if (filho && tag === filho.tag) {
      filho = null;
    }
  }
  if (caso) fecharCaso();
  return casos.filter(c => c.nome);
}

// Vários arquivos (ex.: um por spec no Cypress) viram uma lista só
export function lerVariosJUnit(arquivos) {
  return arquivos.flatMap(({ nome, texto }) => lerJUnit(texto, { arquivo: nome }));
}
