// Triagem das falhas (ADR 0015): separa o que olhar primeiro do que já se sabe.
//   nova        passava antes e falhou agora (ou é a primeira execução): olhar primeiro
//   recorrente  já falhava na execução anterior e não tem bug aberto: abrir um bug
//   conhecida   tem bug aberto ligado ao caso no Zephyr: acompanhar o bug
//   instável    alterna entre passar e falhar nas últimas execuções: tratar como flaky
//   voltou      (sem falha) passou depois de falhar: confirmar a correção
// O histórico de cada cenário junta as execuções do Zeus (saida/historico/cenarios.json) com as que o Argos
// já viu (saida/argos/estado.json), sem contar a mesma execução duas vezes. As regras são funções puras.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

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
export function triar(resultados, { historico = {}, estadoArgos = null, bugs = {}, origem = '', ref = '', ts = new Date().toISOString() } = {}) {
  const novo = structuredClone(historico);
  const triados = resultados.map(r => {
    const id = idDoCenario(r);
    // pela chave e pelo nome: sem o .feature revisado, cada execução cria casos novos (chaves novas) para o mesmo cenário
    const alvo = normalizar(r.nome);
    const doZeus = Object.entries(novo).filter(([k, v]) => k === id || (alvo && normalizar(v.nome) === alvo)).flatMap(([, v]) => v.execucoes);
    const anteriores = juntarHistoricos(doZeus, historicoDoArgos(estadoArgos, r))
      .filter(e => !(ref && e.ref === ref && normalizar(e.origem) === normalizar(origem))) // a execução atual não é "anterior"
      .map(e => e.status);
    const triagem = classificar(r.status, anteriores, bugs[r.chave] || []);
    if (r.status === 'pass' || r.status === 'fail') {
      const atual = novo[id] || { nome: r.nome, chave: r.chave || '', execucoes: [] };
      atual.execucoes = juntarHistoricos(atual.execucoes, [{ status: r.status, ref, origem, ts }]);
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
  await mkdir(join(saida, 'historico'), { recursive: true });
  await writeFile(join(saida, 'historico', 'cenarios.json'), JSON.stringify(historico, null, 2));
}
