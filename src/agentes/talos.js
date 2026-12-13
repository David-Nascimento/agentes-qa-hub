// Talos, o gigante de bronze que fazia a ronda de Creta (ADR 0037). Compara duas execuções da mesma suíte,
// caso a caso, e diz o que mudou:
//   regressões   passava e agora falha (o principal: olhar primeiro)
//   pulados      passava e agora foi pulado (cobertura perdida sem falha)
//   sumiram      existia na base e não rodou agora (cobertura perdida sem ninguém perceber)
//   corrigidos   falhava e agora passa
//   novos        não existia na base
//   mais lentos  tempo acima de TALOS_FATOR_LENTO vezes o da base (e acima de TALOS_MINIMO_S, para ignorar ruído)
// A base é o build anterior do job ou uma linha de base marcada (ex.: a última release), em saida/talos/bases.json.
// Também compara dois JUnit de qualquer executor. Só leitura no Jenkins; escreve só em saida/talos/.
// Regras puras: idsDosCasos, compararExecucoes, escolherBuilds, talosMarkdown, linhaDoTalos.
import { mkdir, readFile, stat } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { gravarAtomico, lerJsonOu } from '../core/arquivos.js';
import { emitir } from '../core/eventos.js';
import { erroCom } from '../core/erros.js';
import { lerVariosJUnit, passouDoTeto } from '../core/junit.js';
import { logger } from '../core/log.js';
import { criarClienteJenkins } from '../integracoes/jenkins.js';
import { arquivosJUnit } from './hefesto.js';

export const CATEGORIAS = ['regressoes', 'pulados', 'sumiram', 'corrigidos', 'novos', 'maisLentos'];
export const ROTULOS = { regressoes: 'Regressões', pulados: 'Passavam e foram pulados', sumiram: 'Sumiram', corrigidos: 'Corrigidos', novos: 'Novos', maisLentos: 'Mais lentos' };
const SEM_RESULTADO = new Set(['ABORTED', 'NOT_BUILT']);
const MAX_LISTA = 200; // por categoria, no relatório: o total continua certo

// ------------------------------------------------------------------ regras puras (test/unit/talos.test.js)

// id de cada caso: classe + nome. Casos com o mesmo id na mesma execução (Esquema do Cenário, testes
// parametrizados) ganham #2, #3… pela ordem em que aparecem, para não se anularem na comparação.
export function idsDosCasos(casos = []) {
  const vistos = new Map();
  const mapa = new Map();
  for (const c of casos) {
    if (!c || !c.nome) continue;
    const base = `${String(c.classe || '').trim()}::${String(c.nome).trim()}`;
    const n = (vistos.get(base) || 0) + 1;
    vistos.set(base, n);
    mapa.set(n === 1 ? base : `${base} #${n}`, c);
  }
  return mapa;
}

const item = (id, c, extra = {}) => ({ id, nome: c.nome, classe: c.classe || '', ...extra });

// base e atual: [{ nome, classe, status: pass|fail|skip, duracao (s), erro }]
export function compararExecucoes(base = [], atual = [], { fatorLento = 2, minimoS = 1 } = {}) {
  const antes = idsDosCasos(base);
  const agora = idsDosCasos(atual);
  const r = { regressoes: [], pulados: [], sumiram: [], corrigidos: [], novos: [], maisLentos: [], iguais: { pass: 0, fail: 0, skip: 0 } };
  for (const [id, c] of agora) {
    const b = antes.get(id);
    if (!b) { r.novos.push(item(id, c, { status: c.status })); continue; }
    if (b.status === 'pass' && c.status === 'fail') r.regressoes.push(item(id, c, { erro: String(c.erro || '').split('\n').find(l => l.trim())?.trim().slice(0, 300) || '' }));
    else if (b.status === 'pass' && c.status === 'skip') r.pulados.push(item(id, c));
    else if (b.status === 'fail' && c.status === 'pass') r.corrigidos.push(item(id, c));
    else if (b.status === c.status) r.iguais[c.status] = (r.iguais[c.status] || 0) + 1;
    // lento: só entre execuções que passaram, para um erro rápido não esconder nem inventar lentidão
    if (b.status === 'pass' && c.status === 'pass') {
      const de = Number(b.duracao) || 0, para = Number(c.duracao) || 0;
      if (para >= minimoS && de > 0 && para >= de * fatorLento) r.maisLentos.push(item(id, c, { antes: de, depois: para, fator: Math.round((para / de) * 10) / 10 }));
    }
  }
  for (const [id, b] of antes) if (!agora.has(id)) r.sumiram.push(item(id, b, { status: b.status }));
  r.maisLentos.sort((a, b) => b.fator - a.fator);
  r.totais = { base: antes.size, atual: agora.size, ...Object.fromEntries(CATEGORIAS.map(k => [k, r[k].length])) };
  r.veredito = r.regressoes.length ? 'regressao' : r.pulados.length || r.sumiram.length ? 'atencao' : 'ok';
  return r;
}

// builds: do mais novo para o mais antigo ({ numero, resultado, rodando }), como o Jenkins devolve.
// para: o pedido, ou o mais novo que terminou com resultado. de: o pedido, ou a linha de base marcada
// (se for mais antiga que o para), ou o anterior que terminou. Devolve { de, para, motivo } ou { erro }.
export function escolherBuilds(builds = [], { de = null, para = null, base = null } = {}) {
  const terminou = b => !b.rodando && b.resultado && !SEM_RESULTADO.has(b.resultado);
  const existe = n => builds.some(b => b.numero === n);
  const alvo = para != null ? Number(para) : builds.find(terminou)?.numero;
  if (alvo == null) return { erro: 'nenhum build terminado no job' };
  if (para != null && !existe(alvo)) return { erro: `o build #${alvo} não está entre os últimos do job` };
  if (de != null) {
    if (Number(de) === alvo) return { erro: 'escolha dois builds diferentes' };
    return { de: Number(de), para: alvo, motivo: 'pedido' };
  }
  if (base != null && Number(base) < alvo) return { de: Number(base), para: alvo, motivo: 'linha de base' };
  const anterior = builds.find(b => b.numero < alvo && terminou(b));
  if (!anterior) return { erro: `não há build terminado antes do #${alvo} para comparar` };
  return { de: anterior.numero, para: alvo, motivo: 'build anterior' };
}

const seg = s => (s >= 60 ? `${Math.round(s / 6) / 10} min` : `${Math.round(s * 10) / 10} s`);
const nomeDoItem = i => `\`${i.nome}\`${i.classe ? ` (${i.classe})` : ''}`;

// uma linha para o terminal, o painel e o relatório da story
export function linhaDoTalos(c, { de = 'base', para = 'atual' } = {}) {
  const t = c.totais;
  const partes = [
    t.regressoes ? `${t.regressoes} regressão(ões)` : null,
    t.pulados ? `${t.pulados} pulado(s)` : null,
    t.sumiram ? `${t.sumiram} sumiu(ram)` : null,
    t.corrigidos ? `${t.corrigidos} corrigido(s)` : null,
    t.novos ? `${t.novos} novo(s)` : null,
    t.maisLentos ? `${t.maisLentos} mais lento(s)` : null,
  ].filter(Boolean);
  const icone = c.veredito === 'regressao' ? '✗' : c.veredito === 'atencao' ? '!' : '✓';
  return `${icone} ${de} → ${para}: ${partes.length ? partes.join(' · ') : 'nada mudou'} (${t.base} → ${t.atual} testes)`;
}

export function talosMarkdown(c, { titulo = 'Talos: o que mudou', de = 'base', para = 'atual', motivo = '', nivel = 1 } = {}) {
  const h = '#'.repeat(nivel);
  const linhas = [`${h} ${titulo}`, '', `${linhaDoTalos(c, { de, para })}${motivo ? ` · comparado com o ${motivo}` : ''}`];
  for (const k of CATEGORIAS) {
    const lista = c[k];
    if (!lista.length) continue;
    linhas.push('', `${h}# ${ROTULOS[k]} (${lista.length})`, '');
    for (const i of lista.slice(0, MAX_LISTA)) {
      if (k === 'regressoes') linhas.push(`- ${nomeDoItem(i)}${i.erro ? `: ${i.erro}` : ''}`);
      else if (k === 'maisLentos') linhas.push(`- ${nomeDoItem(i)}: ${seg(i.antes)} → ${seg(i.depois)} (${i.fator}x)`);
      else if (k === 'sumiram' || k === 'novos') linhas.push(`- ${nomeDoItem(i)}${i.status && i.status !== 'pass' ? ` · ${i.status}` : ''}`);
      else linhas.push(`- ${nomeDoItem(i)}`);
    }
    if (lista.length > MAX_LISTA) linhas.push(`- … e mais ${lista.length - MAX_LISTA}`);
  }
  if (c.veredito === 'regressao') linhas.push('', 'Olhe primeiro as regressões: passavam na base e falham agora. A Mnemósine diz se já há bug ligado ao erro.');
  else if (c.veredito === 'atencao') linhas.push('', 'Nada voltou a falhar, mas a cobertura mudou: confira se os testes pulados ou que sumiram foram tirados de propósito.');
  return linhas.join('\n') + '\n';
}

const slug = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x';

// ------------------------------------------------------------------ agente
export function criarTalos(cfg, { saida = 'saida', jenkins = null } = {}) {
  const log = logger('Talos', cfg);
  const opcoes = { fatorLento: cfg.talos?.fatorLento ?? 2, minimoS: cfg.talos?.minimoS ?? 1 };
  const pasta = join(saida, 'talos');
  const arqBases = join(pasta, 'bases.json');
  let cliente = jenkins;
  const jk = () => (cliente ||= criarClienteJenkins(cfg, log));

  const lerBases = () => lerJsonOu(arqBases, {});

  async function marcarBase(job, numero, { por = process.env.USERNAME || process.env.USER || null } = {}) {
    if (!job || !/^\d+$/.test(String(numero))) throw erroCom('Talos: diga o job e o número do build', 'configuracao', 'Ex.: npm run talos -- base karate-api-tests 120');
    const builds = await jk().ultimosBuilds(job, 50);
    const b = builds.find(x => x.numero === Number(numero));
    if (!b) throw erroCom(`Talos: o build #${numero} não está entre os 50 últimos do ${job}`, 'dados', 'Confira o número no Jenkins.');
    const bases = await lerBases();
    bases[job] = { numero: Number(numero), resultado: b.resultado, por, em: new Date().toISOString() };
    await mkdir(pasta, { recursive: true });
    await gravarAtomico(arqBases, JSON.stringify(bases, null, 2));
    log(`${job}: linha de base agora é o build #${numero} (${b.resultado || 'sem resultado'})`);
    return bases[job];
  }

  async function guardar(nome, c, meta) {
    await mkdir(pasta, { recursive: true });
    const md = talosMarkdown(c, meta);
    await gravarAtomico(join(pasta, `${nome}.md`), md);
    await gravarAtomico(join(pasta, `${nome}.json`), JSON.stringify({ ...meta, ...c }, null, 2));
    return join(pasta, `${nome}.md`);
  }

  function avisar(c, meta) {
    emitir(cfg, {
      agente: 'Talos', tipo: 'comparacao', job: meta.job || null, de: meta.de, para: meta.para, veredito: c.veredito, totais: c.totais,
      regressoes: c.regressoes.slice(0, 5).map(i => i.nome), msg: linhaDoTalos(c, meta),
    });
  }

  // dois builds do mesmo job (só leitura no Jenkins)
  async function compararBuilds(job, { de = null, para = null, emitirEvento = true } = {}) {
    if (!job) throw erroCom('Talos: qual job?', 'configuracao', 'Ex.: npm run talos -- comparar karate-api-tests (ou defina JENKINS_JOB).');
    const bases = await lerBases();
    const builds = await jk().ultimosBuilds(job, 50);
    const escolha = escolherBuilds(builds, { de, para, base: bases[job]?.numero ?? null });
    if (escolha.erro) throw erroCom(`Talos: ${job}: ${escolha.erro}`, 'dados', 'Rode o job ao menos duas vezes, ou diga os números: npm run talos -- comparar JOB 120 125.');
    const [casosDe, casosPara] = await Promise.all([jk().lerResultados(job, escolha.de), jk().lerResultados(job, escolha.para)]);
    if (!casosPara.length) throw erroCom(`Talos: ${job} #${escolha.para} não tem relatório de testes`, 'dados', 'O job precisa publicar o JUnit (junit "**/*.xml" no Jenkinsfile).');
    if (!casosDe.length) log(`${job} #${escolha.de} não tem relatório de testes: todos aparecem como novos`);
    const c = compararExecucoes(casosDe, casosPara, opcoes);
    const meta = { job, de: `#${escolha.de}`, para: `#${escolha.para}`, motivo: escolha.motivo, titulo: `Talos · ${job}` };
    const arquivo = await guardar(`${slug(job)}-${escolha.de}-${escolha.para}`, c, meta);
    log(`${linhaDoTalos(c, meta)} · ${arquivo}`);
    if (emitirEvento) avisar(c, meta);
    return { ...c, ...meta, numeros: { de: escolha.de, para: escolha.para }, arquivo };
  }

  async function lerCasos(caminho) {
    const lista = await arquivosJUnit(caminho);
    if (!lista.length) throw erroCom(`Talos: nenhum .xml em ${caminho}`, 'configuracao', 'Aponte para um JUnit (arquivo, pasta ou pasta/*.xml).');
    const teto = passouDoTeto(await Promise.all(lista.map(async f => ({ nome: f, bytes: (await stat(f)).size }))));
    if (teto) throw erroCom(`Talos: JUnit grande demais: ${teto}`, 'dados', 'Aponte só para os .xml do relatório de testes.');
    return lerVariosJUnit(await Promise.all(lista.map(async f => ({ nome: f, texto: await readFile(f, 'utf8') }))));
  }

  // dois JUnit de qualquer executor (arquivo, pasta ou pasta/*.xml)
  async function compararArquivos(caminhoBase, caminhoAtual, { emitirEvento = true } = {}) {
    const [base, atual] = await Promise.all([lerCasos(caminhoBase), lerCasos(caminhoAtual)]);
    const c = compararExecucoes(base, atual, opcoes);
    const de = basename(caminhoBase), para = basename(caminhoAtual);
    const meta = { job: null, de, para, motivo: '', titulo: 'Talos · JUnit' };
    const arquivo = await guardar(`junit-${slug(de)}-${slug(para)}`, c, meta);
    log(`${linhaDoTalos(c, meta)} · ${arquivo}`);
    if (emitirEvento) avisar(c, meta);
    return { ...c, ...meta, arquivo };
  }

  return { compararBuilds, compararArquivos, marcarBase, lerBases };
}
