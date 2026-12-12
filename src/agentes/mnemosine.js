// Mnemósine: a memória dos testes (ADR 0015 e 0017). Guarda o histórico de cada cenário e de cada erro e,
// a cada execução, faz a triagem das falhas:
//   nova        passava antes e falhou agora (ou é a primeira execução): olhar primeiro
//   recorrente  já falhava na execução anterior e não tem bug aberto: abrir um bug
//   conhecida   tem bug aberto: ligado ao caso no Zephyr, ou ao mesmo erro numa falha anterior (memória)
//   instável    alterna entre passar e falhar nas últimas execuções: tratar como flaky
//   voltou      (sem falha) passou depois de falhar: confirmar a correção
// Memória de erros: cada mensagem de erro vira uma assinatura (números, ids e URLs trocados por marcadores).
// O mesmo erro em outro cenário ou outro dia é reconhecido, com o bug que já foi ligado a ele. Sem bug,
// ela procura no Jira bugs abertos com as mesmas palavras e aponta o provável.
// Só leitura no Jira/Zephyr. Regras puras; arquivos em saida/historico/ (cenarios.json e erros.json).
import { readFile } from 'node:fs/promises';
import { gravarAtomico, gravarMesclado } from '../core/arquivos.js';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { criarClienteJira } from '../integracoes/jira-zephyr.js';
import { logger } from '../core/log.js';
import { emitir } from '../core/eventos.js';

export const TIPOS = ['nova', 'recorrente', 'conhecida', 'instavel'];
export const ROTULO = { nova: 'nova', recorrente: 'recorrente', conhecida: 'conhecida', instavel: 'instável', voltou: 'voltou' };
const MAX = 20;
const JANELA = 6;

const normalizar = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const chaveDoNome = nome => (String(nome).match(/\b([A-Z][A-Z0-9]*-T\d+)\b/) || String(nome).replace(/_/g, '-').match(/\b([A-Z][A-Z0-9]*-T\d+)\b/) || [])[1] || '';

// quantas vezes o status mudou entre passar e falhar (skip não conta)
export function trocas(statuses) {
  const v = statuses.filter(s => s === 'pass' || s === 'fail');
  let n = 0;
  for (let i = 1; i < v.length; i++) if (v[i] !== v[i - 1]) n++;
  return n;
}

// anteriores: status das execuções passadas, da mais antiga para a mais nova (sem a atual)
// bugs: [{ chave, aberto, status, resumo }] ligados ao caso
export function classificar(status, anteriores = [], bugs = []) {
  const validos = anteriores.filter(s => s === 'pass' || s === 'fail');
  const ultimo = validos.at(-1);
  if (status === 'pass') return ultimo === 'fail' ? { tipo: 'voltou', motivo: 'passou depois de falhar: confirme a correção' } : null;
  if (status !== 'fail') return null; // sem resultado ou bloqueado: nada a triar
  const aberto = bugs.find(b => b.aberto);
  if (aberto) return { tipo: 'conhecida', motivo: `bug ${aberto.chave} aberto${aberto.status ? ` (${aberto.status})` : ''}`, bug: aberto.chave };
  const janela = [...validos.slice(-(JANELA - 1)), 'fail'];
  if (trocas(janela) >= 3 && janela.includes('pass')) {
    return { tipo: 'instavel', motivo: `alternou ${trocas(janela)} vezes nas últimas ${janela.length} execuções: provável teste instável` };
  }
  if (ultimo === 'fail') {
    let seguidas = 1;
    for (let i = validos.length - 1; i >= 0 && validos[i] === 'fail'; i--) seguidas++;
    return { tipo: 'recorrente', motivo: `falha há ${seguidas} execuções seguidas e não tem bug aberto: abra um bug` };
  }
  return { tipo: 'nova', motivo: ultimo === 'pass' ? 'passava na execução anterior' : 'primeira execução registrada' };
}

// ---------------------------------------------------------------- histórico (Zeus + Argos)
// entrada: { status, ref, origem, ts }. A mesma execução (origem + ref) vista pelos dois conta uma vez.
export function juntarHistoricos(...listas) {
  const vistos = new Map();
  for (const e of listas.flat()) {
    if (!e?.status) continue;
    const id = e.ref ? `${normalizar(e.origem)}|${e.ref}` : `${e.ts}|${Math.random()}`;
    if (!vistos.has(id)) vistos.set(id, e);
  }
  return [...vistos.values()].sort((a, b) => String(a.ts || '').localeCompare(String(b.ts || ''))).slice(-MAX);
}

// do estado do Argos, as execuções do mesmo cenário (pela chave PROJ-T12 ou pelo nome)
export function historicoDoArgos(estadoArgos, { chave, nome }) {
  const alvo = normalizar(nome);
  const lista = [];
  for (const c of Object.values(estadoArgos?.cenarios || {})) {
    // o que o Argos lê do Zephyr é, quase sempre, o próprio resultado que o Zeus gravou: contaria duas vezes
    if (/^Zephyr\b/.test(c.origem || '')) continue;
    const mesmo = (chave && chaveDoNome(c.nome) === chave) || (alvo && normalizar(c.nome).endsWith(alvo));
    if (!mesmo) continue;
    for (const h of c.historico || []) lista.push({ status: STATUS_ARGOS[String(h.status).toLowerCase()] || h.status, ref: h.ref, origem: c.origem, ts: h.ts || '' });
  }
  return lista;
}
const STATUS_ARGOS = { passed: 'pass', pass: 'pass', fixed: 'pass', failed: 'fail', fail: 'fail', regression: 'fail', skipped: 'skip', skip: 'skip' };

export function idDoCenario({ chave, nome }) {
  return chave || `nome:${normalizar(nome)}`;
}

// Triagem de um conjunto de resultados. Devolve os resultados com .triagem e o histórico atualizado.
// Com camadas (r.execucoes = [{ camada, status, origem, ref }]), cada camada é triada com o próprio histórico
// e o cenário fica com a triagem mais urgente (nova > recorrente > instável > conhecida > voltou).
const URGENCIA = ['nova', 'recorrente', 'instavel', 'conhecida', 'voltou'];
export function triar(resultados, { historico = {}, estadoArgos = null, bugs = {}, origem = '', ref = '', ts = new Date().toISOString() } = {}) {
  const novo = structuredClone(historico);
  const triados = resultados.map(r => {
    const id = idDoCenario(r);
    // pela chave e pelo nome: sem o .feature revisado, cada execução cria casos novos (chaves novas) para o mesmo cenário
    const alvo = normalizar(r.nome);
    const doZeus = Object.entries(novo).filter(([k, v]) => k === id || (alvo && normalizar(v.nome) === alvo)).flatMap(([, v]) => v.execucoes);
    const execs = r.execucoes || [{ camada: '', status: r.status, origem, ref }];
    const porCamada = execs.map(ex => {
      const camada = ex.camada || '';
      const argos = historicoDoArgos(estadoArgos, r).filter(e => !camada || normalizar(e.origem) === normalizar(ex.origem));
      const anteriores = juntarHistoricos(doZeus.filter(e => (e.camada || '') === camada), argos)
        .filter(e => !(ex.ref && e.ref === ex.ref && normalizar(e.origem) === normalizar(ex.origem))) // a execução atual não é "anterior"
        .map(e => e.status);
      const t = classificar(ex.status, anteriores, bugs[r.chave] || []);
      return t && { ...t, ...(camada && execs.length > 1 ? { camada } : {}) };
    }).filter(Boolean);
    const triagem = porCamada.sort((a, b) => URGENCIA.indexOf(a.tipo) - URGENCIA.indexOf(b.tipo))[0] || null;
    for (const ex of execs) {
      if (ex.status !== 'pass' && ex.status !== 'fail') continue;
      const atual = novo[id] || { nome: r.nome, chave: r.chave || '', execucoes: [] };
      atual.execucoes = juntarHistoricos(atual.execucoes, [{ status: ex.status, ref: ex.ref, origem: ex.origem, ts, ...(ex.camada ? { camada: ex.camada } : {}) }]);
      novo[id] = atual;
    }
    return triagem ? { ...r, triagem } : r;
  });
  return { resultados: triados, historico: novo };
}

export function contarTriagem(resultados) {
  const n = { nova: 0, recorrente: 0, conhecida: 0, instavel: 0, voltou: 0 };
  for (const r of resultados) if (r.triagem) n[r.triagem.tipo]++;
  return n;
}

// "2 falha (1 nova, 1 conhecida)"
export function frase(n) {
  const partes = TIPOS.filter(t => n[t]).map(t => `${n[t]} ${ROTULO[t]}`);
  return partes.join(', ');
}

export function triagemMarkdown(resultados) {
  const falhas = resultados.filter(r => r.triagem && r.triagem.tipo !== 'voltou');
  const voltaram = resultados.filter(r => r.triagem?.tipo === 'voltou');
  if (!falhas.length && !voltaram.length) return '';
  const icone = { nova: '🆕', recorrente: '🔁', conhecida: '📌', instavel: '🎲' };
  const ordem = t => TIPOS.indexOf(t);
  const linhas = ['', '## Triagem das falhas', '', '| Caso | Cenário | Triagem | Por quê |', '| --- | --- | --- | --- |'];
  for (const r of [...falhas].sort((a, b) => ordem(a.triagem.tipo) - ordem(b.triagem.tipo))) {
    linhas.push(`| ${r.chave || '—'} | ${r.nome} | ${icone[r.triagem.tipo]} ${ROTULO[r.triagem.tipo]} | ${r.triagem.motivo} |`);
  }
  for (const r of voltaram) linhas.push(`| ${r.chave || '—'} | ${r.nome} | ✅ voltou | ${r.triagem.motivo} |`);
  linhas.push('', 'Olhe primeiro as **novas**; **recorrente** sem bug pede um bug; **conhecida** já tem bug aberto; **instável** é candidato a teste flaky.');
  return linhas.join('\n');
}

// ---------------------------------------------------------------- arquivos
export async function lerJson(arquivo, padrao) {
  try {
    return JSON.parse(await readFile(arquivo, 'utf8'));
  } catch {
    return padrao;
  }
}

export async function gravarHistorico(saida, historico) {
  await gravarAtomico(join(saida, 'historico', 'cenarios.json'), JSON.stringify(historico, null, 2));
}

// ---------------------------------------------------------------- memória de erros (puro)
const VAZIAS = new Set(('a o e de do da dos das em no na nos nas um uma para por com sem que nao mas foi ser era the and but was were with from this that '
  + 'expected expect esperava esperado received recebido actual error erro errors exception failed failure falhou assert assertion message mensagem '
  + 'to be is of in on at not null undefined true false http https www com br').split(' '));
const semAcento = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

// "Esperava 401 em https://x/y/123, id 9f1c…" → "esperava # em <url>, id <id>"
export function normalizarErro(msg = '') {
  return semAcento(msg)
    .replace(/https?:\/\/[^\s,;)"']+/g, '<url>')
    .replace(/\b[0-9a-f]{8}-[0-9a-f-]{27,}\b/g, '<id>')
    .replace(/\b(?=[0-9a-f]*\d)[0-9a-f]{8,}\b/g, '<id>')
    .replace(/[\w./\\-]+\.(java|js|ts|py|rb|feature|kt)(:\d+)+/g, '<local>')
    .replace(/\d+([.,]\d+)?/g, '#')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 300);
}

export const assinaturaDoErro = msg => createHash('sha1').update(normalizarErro(msg)).digest('hex').slice(0, 12);

// palavras que identificam o erro, pelo radical (6 letras: "bloqueada" e "bloqueia" contam igual)
export function palavras(texto = '') {
  return new Set(semAcento(texto).split(/[^a-z0-9]+/).filter(w => w.length >= 4 && !/^\d+$/.test(w) && !VAZIAS.has(w)).map(w => w.slice(0, 6)));
}

export function semelhanca(a, b) {
  const pa = a instanceof Set ? a : palavras(a);
  const pb = b instanceof Set ? b : palavras(b);
  if (!pa.size || !pb.size) return 0;
  let comum = 0;
  for (const w of pa) if (pb.has(w)) comum++;
  return comum / (pa.size + pb.size - comum);
}

// o mesmo erro (assinatura igual) ou um parecido (semelhança ≥ limite) já visto antes
export function procurarErro(memoria, erro, limite = 0.6) {
  if (!erro) return null;
  const sig = assinaturaDoErro(erro);
  if (memoria[sig]) return { ...memoria[sig], assinatura: sig, igual: true, semelhanca: 1 };
  let melhor = null;
  const p = palavras(erro);
  for (const [k, v] of Object.entries(memoria)) {
    const sem = semelhanca(p, v.texto);
    if (sem >= limite && (!melhor || sem > melhor.semelhanca)) melhor = { ...v, assinatura: k, igual: false, semelhanca: sem };
  }
  return melhor;
}

export function registrarErro(memoria, { erro, chave, nome, ts, bug, ref }) {
  const sig = assinaturaDoErro(erro);
  const e = (memoria[sig] ||= { texto: normalizarErro(erro), exemplo: String(erro).slice(0, 300), primeira: ts, ultima: ts, vezes: 0, cenarios: [], bugs: [] });
  e.vezes++;
  e.ultima = ts;
  const quem = chave || nome;
  if (quem && !e.cenarios.includes(quem)) e.cenarios = [...e.cenarios, quem].slice(-10);
  if (bug && !e.bugs.includes(bug)) e.bugs.push(bug);
  if (ref) e.ref = ref;
  return sig;
}

// palavras para a busca no Jira: as mais longas (mais específicas), sem repetir radical
export function palavrasChave(erro, n = 4) {
  const vistas = new Set();
  return semAcento(erro).split(/[^a-z0-9]+/)
    .filter(w => w.length >= 4 && !/^\d+$/.test(w) && !VAZIAS.has(w))
    .sort((a, b) => b.length - a.length)
    .filter(w => !vistas.has(w.slice(0, 6)) && vistas.add(w.slice(0, 6)))
    .slice(0, n);
}

// quanto do erro aparece no bug (resumo + descrição): 0 a 1, e quantas palavras em comum
export function pontuarBug(erro, issue) {
  const pe = palavras(erro);
  const pb = palavras(`${issue.resumo || ''} ${issue.descricao || ''}`);
  let comum = 0;
  for (const w of pe) if (pb.has(w)) comum++;
  return { pontos: pe.size ? comum / pe.size : 0, comum };
}

const dataCurta = ts => (ts ? `${ts.slice(8, 10)}/${ts.slice(5, 7)}` : '?');

// ---------------------------------------------------------------- o agente
// ------------------------------------------------------------------ bugs de falhas novas (ADR 0030)
// Só as falhas que pedem bug: nova ou recorrente, sem bug ligado e sem bug provável parecido no Jira.
export function candidatosABug(resultados) {
  return resultados.filter(r => r.status === 'fail' && r.erro && r.chave && r.triagem &&
    ['nova', 'recorrente'].includes(r.triagem.tipo) && !r.triagem.bug && !r.triagem.bugProvavel);
}

// rascunho do bug (puro): resumo curto, descrição em texto do Jira e o rótulo com a assinatura do erro,
// que é o que evita abrir o mesmo bug duas vezes
export function rascunhoDeBug(r, { story = '', origem = '', ref = '' } = {}) {
  const assinatura = assinaturaDoErro(r.erro);
  const primeira = String(r.erro).split('\n')[0].replace(/\s+/g, ' ').trim();
  const resumo = `[${r.chave}] ${r.nome}: ${primeira}`.slice(0, 200);
  const descricao = [
    `Falha ${ROTULO[r.triagem?.tipo] || 'nova'} encontrada pelos agentes de QA.`,
    '',
    `*Story:* ${story || '—'}`,
    `*Caso no Zephyr:* ${r.chave}`,
    `*Cenário:* ${r.nome}`,
    `*Execução:* ${origem || '—'}${ref ? ` (${ref})` : ''}`,
    ...(r.triagem?.camada ? [`*Camada:* ${r.triagem.camada}`] : []),
    ...(r.exemplos ? [`*Exemplos:* ${r.exemplos.fail} de ${r.exemplos.total} falharam`] : []),
    `*Triagem:* ${r.triagem?.motivo || '—'}`,
    '',
    '*Erro:*',
    '{noformat}',
    String(r.erro).slice(0, 3000),
    '{noformat}',
  ].join('\n');
  return { caso: r.chave, nome: r.nome, story, assinatura, resumo, descricao, rotulos: ['agentes-ia', `erro-${assinatura}`] };
}

export function bugsMarkdown(story, rascunhos) {
  const linhas = [`# Bugs propostos · ${story}`, '', 'A Mnemósine encontrou falhas novas sem bug. Confira e, se fizer sentido, abra com:', '', '```', `npm run mnemosine -- abrir-bugs ${story}`, '```', ''];
  for (const b of rascunhos) linhas.push(`## ${b.caso} · ${b.nome}`, '', `**Resumo:** ${b.resumo}`, '', `Rótulos: ${b.rotulos.join(', ')}${b.bug ? ` · **aberto: ${b.bug}**` : ''}`, '', '```', b.descricao, '```', '');
  return linhas.join('\n');
}

export function criarMnemosine(cfg, { saida = 'saida' } = {}) {
  const log = logger('Mnemósine', cfg);
  const jira = criarClienteJira(cfg);
  const opcoes = { buscaJira: true, maxBuscas: 3, limite: 0.6, ...(cfg.mnemosine || {}) };
  const statusDeBug = {};

  async function lerBug(chave) {
    if (!statusDeBug[chave]) {
      const d = await jira.lerIssue(chave);
      const f = d.fields || {};
      statusDeBug[chave] = { chave, status: f.status?.name || '', resumo: f.summary || '', aberto: (f.status?.statusCategory?.key || '') !== 'done' };
    }
    return statusDeBug[chave];
  }

  // bugs ligados a cada caso no Zephyr (issueLinks). Só leitura; se não responder, segue sem.
  async function bugsDosCasos(chaves) {
    const saidaBugs = {};
    for (const caso of [...new Set(chaves.filter(Boolean))]) {
      try {
        const tc = await jira.lerCasoTeste(caso);
        const ligados = (tc.issueLinks || []).map(l => (typeof l === 'string' ? l : l.issueKey || l.key)).filter(Boolean);
        saidaBugs[caso] = [];
        for (const k of ligados) saidaBugs[caso].push(await lerBug(k));
      } catch (e) {
        log(`Não consegui ler os bugs ligados a ${caso} (${e.status ? `HTTP ${e.status}` : 'sem resposta'}): sigo sem essa informação`);
      }
    }
    return saidaBugs;
  }

  // bugs abertos no Jira com as mesmas palavras do erro (busca inteligente), do mais parecido para o menos
  async function buscarBugs(erro) {
    const termos = palavrasChave(erro);
    if (termos.length < 2) return [];
    const jql = `project = ${cfg.jira.project} AND issuetype = Bug AND statusCategory != Done AND text ~ "${termos.join(' ')}" ORDER BY updated DESC`;
    const d = await jira.buscarIssues(jql, ['summary', 'description', 'status'], 10);
    return (d.issues || [])
      .map(i => {
        const desc = typeof i.fields?.description === 'string' ? i.fields.description : '';
        const bug = { chave: i.key, resumo: i.fields?.summary || '', status: i.fields?.status?.name || '', descricao: desc };
        return { ...bug, ...pontuarBug(erro, bug) };
      })
      .filter(b => b.comum >= 2 && b.pontos >= 0.34)
      .sort((a, b) => b.pontos - a.pontos);
  }

  // Triagem completa: histórico, bugs ligados, memória de erros e busca no Jira
  async function triarExecucao(resultados, { origem = '', ref = '', simulado = false, story = '' } = {}) {
    const arqHistorico = join(saida, 'historico', 'cenarios.json');
    const arqErros = join(saida, 'historico', 'erros.json');
    const historico = await lerJson(arqHistorico, {});
    const memoria = await lerJson(arqErros, {});
    // o que estava no disco ao começar: na gravação só vai o que esta execução mudou (ADR 0033)
    const memoriaAntes = structuredClone(memoria);
    const estadoArgos = await lerJson(join(cfg.argos?.pasta || join(saida, 'argos'), 'estado.json'), null);
    const falhando = resultados.filter(r => r.status === 'fail');
    const bugs = falhando.length ? await bugsDosCasos(falhando.map(r => r.chave)) : {};
    const triado = triar(resultados, { historico, estadoArgos, bugs, origem, ref });
    const ts = new Date().toISOString();
    let buscas = 0;
    for (const r of triado.resultados) {
      if (r.status !== 'fail' || !r.triagem || !r.erro) continue;
      const t = r.triagem;
      const visto = procurarErro(memoria, r.erro, opcoes.limite);
      if (visto) {
        // o mesmo erro já tem bug: se continua aberto, é conhecida
        for (const b of visto.bugs || []) {
          if (t.tipo === 'conhecida') break;
          const bug = await lerBug(b).catch(() => null);
          if (bug?.aberto) Object.assign(t, { tipo: 'conhecida', bug: bug.chave, origemBug: 'memoria', motivo: `mesmo erro do bug ${bug.chave} (${bug.status}), visto em ${visto.cenarios.slice(-2).join(', ')} desde ${dataCurta(visto.primeira)}` });
        }
        if (t.tipo !== 'conhecida') {
          t.jaVisto = { vezes: visto.vezes, desde: visto.primeira, cenarios: visto.cenarios.slice(-3), igual: visto.igual };
          t.motivo += ` · ${visto.igual ? 'mesmo erro' : 'erro parecido'} já visto ${visto.vezes} vez(es) desde ${dataCurta(visto.primeira)} (${visto.cenarios.slice(-2).join(', ')})`;
        }
      }
      if (t.tipo !== 'conhecida' && opcoes.buscaJira && buscas < opcoes.maxBuscas) {
        buscas++;
        try {
          const [provavel] = await buscarBugs(r.erro);
          if (provavel) {
            t.bugProvavel = { chave: provavel.chave, resumo: provavel.resumo, pontos: Math.round(provavel.pontos * 100) / 100 };
            t.motivo += ` · possível bug ${provavel.chave} ("${provavel.resumo}")`;
          }
        } catch (e) {
          log(`Busca de bugs no Jira indisponível (${e.status ? `HTTP ${e.status}` : 'sem resposta'}): sigo sem ela`);
          buscas = opcoes.maxBuscas;
        }
      }
    }
    // aprende: cada erro desta execução entra na memória, com o bug quando há um ligado
    for (const r of triado.resultados) {
      if (r.status === 'fail' && r.erro) registrarErro(memoria, { erro: r.erro, chave: r.chave, nome: r.nome, ts, bug: r.triagem?.tipo === 'conhecida' ? r.triagem.bug : null, ref });
    }
    if (!simulado) {
      // várias stories em paralelo: relê, mescla e grava em fila; uma não apaga o aprendizado da outra
      await gravarMesclado(arqHistorico, historico, triado.historico);
      await gravarMesclado(arqErros, memoriaAntes, memoria);
    }
    const contagem = contarTriagem(triado.resultados);
    const itens = triado.resultados.filter(r => r.triagem && r.triagem.tipo !== 'voltou');
    if (itens.length) {
      log(`Triagem: ${itens.map(r => `${r.chave || r.nome} ${ROTULO[r.triagem.tipo]}${r.triagem.camada ? ` no ${r.triagem.camada}` : ''}${r.triagem.bug ? ` (${r.triagem.bug})` : r.triagem.bugProvavel ? ` (possível ${r.triagem.bugProvavel.chave})` : ''}`).join(' · ')}`);
      emitir(cfg, { agente: 'Mnemósine', tipo: 'triagem', story, contagem, itens: itens.slice(0, 6).map(r => ({ chave: r.chave, nome: r.nome, tipo: r.triagem.tipo, motivo: r.triagem.motivo, bug: r.triagem.bug || null, provavel: r.triagem.bugProvavel?.chave || null, camada: r.triagem.camada || null, jaVisto: r.triagem.jaVisto?.vezes || 0 })) });
    }
    return { resultados: triado.resultados, contagem };
  }

  // ligar um bug a um erro guardado (pela chave do caso ou pela assinatura): fica só na memória local
  async function ligar(alvo, bug) {
    const arq = join(saida, 'historico', 'erros.json');
    const memoria = await lerJson(arq, {});
    const antes = structuredClone(memoria);
    const achados = Object.entries(memoria).filter(([k, v]) => k === alvo || v.cenarios.includes(alvo));
    if (!achados.length) return [];
    for (const [, v] of achados) if (!v.bugs.includes(bug)) v.bugs.push(bug);
    await gravarMesclado(arq, antes, memoria);
    return achados.map(([k, v]) => ({ assinatura: k, exemplo: v.exemplo }));
  }

  async function erros() {
    const memoria = await lerJson(join(saida, 'historico', 'erros.json'), {});
    return Object.entries(memoria).map(([k, v]) => ({ assinatura: k, ...v })).sort((a, b) => b.vezes - a.vezes);
  }

  async function buscar(erro) {
    const memoria = await lerJson(join(saida, 'historico', 'erros.json'), {});
    return { memoria: procurarErro(memoria, erro, opcoes.limite), jira: opcoes.buscaJira ? await buscarBugs(erro).catch(() => []) : [] };
  }

  // Abre (ou só propõe) um bug por falha que pede bug. Antes de abrir, procura no Jira um bug aberto com o
  // mesmo rótulo de erro: se houver, só liga. Respeita DRY_RUN. Devolve os rascunhos com o bug de cada um.
  async function abrirBugs(story, rascunhos, { abrir = false } = {}) {
    const feitos = [];
    for (const b of rascunhos.slice(0, opcoes.maxBugs ?? 3)) {
      if (b.bug) { feitos.push(b); continue; }
      if (!abrir) { feitos.push(b); continue; }
      let existente = null;
      try {
        const d = await jira.buscarIssues(`project = ${cfg.jira.project} AND labels = "erro-${b.assinatura}" AND statusCategory != Done`, ['summary', 'status'], 1);
        existente = d.issues?.[0]?.key || null;
      } catch (e) {
        log(`Não consegui conferir se o bug de ${b.caso} já existe (${e.status ? `HTTP ${e.status}` : 'sem resposta'}): não abro para não duplicar`);
        feitos.push({ ...b, pulado: 'busca indisponível' });
        continue;
      }
      if (existente) {
        log(`${b.caso}: o mesmo erro já tem o bug ${existente} aberto (só liguei na memória)`);
        feitos.push({ ...b, bug: existente, jaExistia: true });
      } else if (cfg.dryRun) {
        log(`[dry-run] abriria o bug "${b.resumo}"`);
        feitos.push({ ...b, simulado: true });
        continue;
      } else {
        const d = await jira.criarIssue({ project: { key: cfg.jira.project }, issuetype: { name: opcoes.bugTipo || 'Bug' }, summary: b.resumo, description: b.descricao, labels: b.rotulos });
        log(`Bug ${d.key} aberto: ${b.resumo}`);
        if (story) await jira.ligarIssues(opcoes.bugLigacao || 'Relates', d.key, story).catch(e => log(`Bug ${d.key} aberto, mas não consegui ligar à ${story} (${e.status ? `HTTP ${e.status}` : 'sem resposta'}): ligue à mão`));
        feitos.push({ ...b, bug: d.key });
      }
      const f = feitos.at(-1);
      emitir(cfg, { agente: 'Mnemósine', tipo: 'bug', story, caso: b.caso, bug: f.bug, jaExistia: !!f.jaExistia, msg: `${f.jaExistia ? 'Bug já aberto' : 'Bug aberto'}: ${f.bug} para ${b.caso}` });
      await ligar(b.caso, f.bug); // a próxima falha igual já vira "conhecida"
    }
    if (rascunhos.length > (opcoes.maxBugs ?? 3)) log(`${rascunhos.length - opcoes.maxBugs} falha(s) a mais sem bug: limite de ${opcoes.maxBugs} por execução (MNEMOSINE_MAX_BUGS)`);
    return feitos;
  }

  return { triarExecucao, bugsDosCasos, buscarBugs, ligar, erros, buscar, abrirBugs };
}
