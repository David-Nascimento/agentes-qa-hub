// Jano, o porteiro (ADR 0025): deixa agentes de fora entrarem no fluxo sem mexer no núcleo.
// Cada agente se descreve num arquivo registro/<nome>.json: em que ponto do fluxo entra, para quais
// stories (quando) e como é chamado (um comando que lê JSON no stdin e escreve JSON no stdout, ou uma URL
// que recebe POST com JSON). O Zeus pergunta ao Jano quem entra em cada ponto e junta o parecer no relatório.
// Regras puras: validarDefinicao, agentesDoPonto, planoDoRegistro, montarEntrada, normalizarSaida.
import { spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ambienteDoFilho, ehCredencialDoProjeto } from '../core/ambiente-filho.js';
import { erroCom } from '../core/erros.js';
import { mascararDados } from '../integracoes/ia.js';

// pontos do fluxo onde um agente registrado pode entrar, na ordem, com a etapa em que acontecem
export const PONTOS = {
  leitura: { etapa: 1, depois: 'a story ser lida no Jira', de: 'Hermes' },
  cenarios: { etapa: 2, depois: 'os cenários ficarem prontos (antes do portão da Têmis)', de: 'Atena' },
  casos: { etapa: 3, depois: 'os casos serem criados no Zephyr', de: 'Hermes' },
  execucao: { etapa: 4, depois: 'os testes rodarem', de: 'Hefesto' },
  fim: { etapa: 5, depois: 'os resultados serem gravados', de: 'Zeus' },
};
export const RESERVADOS = ['Zeus', 'Atena', 'Hermes', 'Hefesto', 'Argos', 'Têmis', 'Íris', 'Mnemósine', 'Jano'];
const NOME = /^[\p{L}][\p{L}\d _-]{0,19}$/u;
const ehLocal = u => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i.test(u || '');

// valida um arquivo do registro: devolve { def } ou { erros }
export function validarDefinicao(d, arquivo = '') {
  const erros = [];
  const onde = arquivo ? `${arquivo}: ` : '';
  if (!d || typeof d !== 'object' || Array.isArray(d)) return { erros: [`${onde}não é um objeto JSON`] };
  if (!NOME.test(d.nome || '')) erros.push(`${onde}"nome" precisa começar com letra e ter até 20 caracteres`);
  else if (RESERVADOS.some(n => n.toLowerCase() === d.nome.toLowerCase())) erros.push(`${onde}"${d.nome}" já é um agente do núcleo: escolha outro nome`);
  if (!PONTOS[d.ponto]) erros.push(`${onde}"ponto" precisa ser um destes: ${Object.keys(PONTOS).join(', ')}`);
  if (!!d.comando === !!d.url) erros.push(`${onde}use "comando" ou "url" (um dos dois)`);
  if (d.url) {
    if (!/^https?:\/\//.test(d.url)) erros.push(`${onde}"url" precisa começar com http:// ou https://`);
    else if (!ehLocal(d.url) && !d.url.startsWith('https://')) erros.push(`${onde}"url" fora da máquina local precisa ser https://`);
  }
  if (d.tokenEnv != null && !/^[A-Z][A-Z0-9_]*$/.test(d.tokenEnv)) erros.push(`${onde}"tokenEnv" é o NOME de uma variável do .env (ex.: ARES_TOKEN), nunca o token`);
  else if (d.tokenEnv != null && ehCredencialDoProjeto(d.tokenEnv)) erros.push(`${onde}"tokenEnv" não pode ser ${d.tokenEnv}: as credenciais do projeto nunca vão para um agente de fora (crie um token só para ele, ex.: ${String(d.nome || 'ARES').toUpperCase().replace(/[^A-Z0-9]/g, '_')}_TOKEN)`);
  if (d.quando != null && (typeof d.quando !== 'object' || Array.isArray(d.quando))) erros.push(`${onde}"quando" precisa ser um objeto { labels, componentes, palavras }`);
  if (erros.length) return { erros };
  const lista = v => (Array.isArray(v) ? v : v ? [v] : []).map(x => String(x).trim()).filter(Boolean);
  return {
    def: {
      nome: d.nome,
      papel: String(d.papel || 'agente registrado').slice(0, 60),
      ponto: d.ponto,
      comando: d.comando || null,
      url: d.url || null,
      tokenEnv: d.tokenEnv || null,
      quando: { labels: lista(d.quando?.labels), componentes: lista(d.quando?.componentes), palavras: lista(d.quando?.palavras) },
      tempoLimiteS: Math.max(1, Math.min(3600, Number(d.tempoLimiteS) || 120)),
      bloqueia: d.bloqueia === true,
      ligado: d.ligado !== false,
      cor: /^#[0-9a-f]{6}$/i.test(d.cor || '') ? d.cor : null,
      acaoNaFalha: d.acaoNaFalha ? String(d.acaoNaFalha).slice(0, 200) : null,
      arquivo,
    },
  };
}

// lê registro/*.json (a pasta exemplos/ fica de fora). Arquivo inválido vira aviso e não entra.
export async function lerRegistro(pasta = 'registro') {
  let nomes = [];
  try { nomes = (await readdir(pasta)).filter(n => n.endsWith('.json')).sort(); } catch { return { agentes: [], avisos: [], pasta }; }
  const agentes = [], avisos = [];
  for (const n of nomes) {
    let bruto;
    try { bruto = JSON.parse(await readFile(join(pasta, n), 'utf8')); } catch (e) { avisos.push(`${n}: JSON inválido (${e.message.slice(0, 80)})`); continue; }
    const { def, erros } = validarDefinicao(bruto, n);
    if (erros) { avisos.push(...erros); continue; }
    if (agentes.some(a => a.nome.toLowerCase() === def.nome.toLowerCase())) { avisos.push(`${n}: o nome ${def.nome} já está em outro arquivo`); continue; }
    agentes.push(def);
  }
  return { agentes, avisos, pasta };
}

const sem = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// a story pede este agente? sem "quando", sempre; com "quando", basta um sinal (label, componente ou palavra)
export function combina(def, story = {}) {
  const q = def.quando || {};
  if (!q.labels?.length && !q.componentes?.length && !q.palavras?.length) return { sim: true, motivo: 'todas as stories' };
  const labels = (story.labels || []).map(sem), comps = (story.componentes || []).map(sem);
  const texto = sem(`${story.titulo || ''} ${story.descricao || ''}`);
  const l = q.labels.find(x => labels.includes(sem(x)));
  if (l) return { sim: true, motivo: `label ${l}` };
  const c = q.componentes.find(x => comps.includes(sem(x)));
  if (c) return { sim: true, motivo: `componente ${c}` };
  const p = q.palavras.find(x => texto.includes(sem(x)));
  if (p) return { sim: true, motivo: `palavra "${p}"` };
  return { sim: false, motivo: 'nenhum sinal da story bate com o "quando"' };
}
export const agentesDoPonto = (registro, ponto, story) => (registro?.agentes || []).filter(d => d.ligado && d.ponto === ponto && combina(d, story).sim);

// o plano: quem entra em cada ponto para esta story e quem fica de fora (com o motivo)
export function planoDoRegistro(registro, story) {
  const entram = [], fora = [];
  for (const d of registro?.agentes || []) {
    const c = combina(d, story);
    if (!d.ligado) fora.push({ nome: d.nome, motivo: 'desligado ("ligado": false)' });
    else if (c.sim) entram.push({ nome: d.nome, papel: d.papel, ponto: d.ponto, etapa: PONTOS[d.ponto].etapa, motivo: c.motivo, bloqueia: d.bloqueia });
    else fora.push({ nome: d.nome, motivo: c.motivo });
  }
  entram.sort((a, b) => a.etapa - b.etapa);
  return { entram, fora };
}
export function planoTexto(plano, story) {
  const linhas = [`Jano · agentes registrados para a ${story}`];
  if (!plano.entram.length) linhas.push('  nenhum entra no fluxo desta story');
  for (const e of plano.entram) linhas.push(`  ${e.etapa}/5 depois de ${PONTOS[e.ponto].depois}: ${e.nome} (${e.papel}) · ${e.motivo}${e.bloqueia ? ' · bloqueia o fluxo se falhar' : ''}`);
  for (const f of plano.fora) linhas.push(`  fora: ${f.nome} · ${f.motivo}`);
  return linhas.join('\n');
}

// o que o agente recebe: só o necessário, com e-mails, tokens, números longos e URLs mascarados
export function montarEntrada(def, ponto, { story, cenarios, casos, execucoes, resultados, totais, dryRun, pasta } = {}) {
  const e = {
    versao: 1,
    agente: def.nome,
    ponto,
    dryRun: !!dryRun,
    pasta: pasta || null,
    story: story ? { key: story.key, titulo: mascararDados(story.titulo || ''), descricao: mascararDados(story.descricao || '').slice(0, 8000), labels: story.labels || [], componentes: story.componentes || [] } : null,
  };
  if (cenarios) e.cenarios = cenarios.map(c => ({
    id: c.id,
    titulo: mascararDados(c.titulo || c.nome || ''),
    tipo: c.tipo || 'positivo',
    passos: (c.passos || []).map(p => mascararDados(String(p))),
    chave: c.chave || null,
  }));
  if (casos) e.casos = casos;
  if (execucoes) e.execucoes = execucoes;
  if (resultados) e.resultados = resultados.map(r => ({ chave: r.chave || null, nome: r.nome, status: r.status, erro: r.erro ? mascararDados(r.erro).slice(0, 500) : null }));
  if (totais) e.totais = totais;
  return e;
}

// aceita a resposta do agente dentro de limites: status ok | alerta | falha, resumo curto, até 50 itens
export function normalizarSaida(bruto) {
  const o = bruto && typeof bruto === 'object' ? bruto : {};
  const status = ['ok', 'alerta', 'falha'].includes(o.status) ? o.status : 'falha';
  const resumo = String(o.resumo || (status === 'falha' ? 'o agente não disse o que houve' : 'sem resumo')).replace(/\s+/g, ' ').slice(0, 200);
  const itens = (Array.isArray(o.itens) ? o.itens : []).slice(0, 50).map(i => ({ nome: String(i?.nome || '').slice(0, 120), status: ['ok', 'alerta', 'falha'].includes(i?.status) ? i.status : 'alerta', detalhe: String(i?.detalhe || '').slice(0, 300) }));
  const arquivos = (Array.isArray(o.arquivos) ? o.arquivos : []).slice(0, 20).map(String);
  return { status, resumo, itens, arquivos };
}
// a última linha com JSON da saída (o agente pode escrever logs antes)
export function lerJSONDaSaida(texto) {
  const t = String(texto || '').trim();
  try { return JSON.parse(t); } catch { /* tenta a última linha */ }
  for (const linha of t.split('\n').reverse()) { const l = linha.trim(); if (l.startsWith('{')) { try { return JSON.parse(l); } catch { /* segue */ } } }
  return null;
}

function rodarComando(def, entrada) {
  return new Promise(res => {
    const filho = spawn(def.comando, { shell: true, stdio: ['pipe', 'pipe', 'pipe'], env: ambienteDoAgente(def) });
    let out = '', err = '', acabou = false;
    const fim = r => { if (!acabou) { acabou = true; clearTimeout(relogio); res(r); } };
    const relogio = setTimeout(() => { filho.kill('SIGKILL'); fim({ status: 'falha', resumo: `passou do tempo-limite de ${def.tempoLimiteS}s` }); }, def.tempoLimiteS * 1000);
    filho.stdout.on('data', d => { if (out.length < 1_000_000) out += d; });
    filho.stderr.on('data', d => { err = (err + d).slice(-2000); });
    filho.on('error', e => fim({ status: 'falha', resumo: `não consegui rodar o comando: ${e.message}` }));
    filho.on('close', codigo => {
      const json = lerJSONDaSaida(out);
      if (json) return fim(json);
      fim({ status: 'falha', resumo: codigo ? `o comando terminou com código ${codigo}${err.trim() ? `: ${err.trim().split('\n').pop()}` : ''}` : 'o comando não devolveu JSON no stdout' });
    });
    filho.stdin.on('error', () => {});
    filho.stdin.end(JSON.stringify(entrada));
  });
}

async function chamarURL(def, entrada) {
  const token = def.tokenEnv ? process.env[def.tokenEnv] : null;
  if (def.tokenEnv && !token) return { status: 'falha', resumo: `${def.tokenEnv} vazio no .env` };
  try {
    const res = await fetch(def.url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(entrada),
      signal: AbortSignal.timeout(def.tempoLimiteS * 1000),
    });
    const texto = await res.text();
    if (!res.ok) return { status: 'falha', resumo: `a URL respondeu HTTP ${res.status}` };
    return lerJSONDaSaida(texto) || { status: 'falha', resumo: 'a URL não devolveu JSON' };
  } catch (e) {
    // a mensagem nunca leva o token: só o tipo da falha
    return { status: 'falha', resumo: e.name === 'TimeoutError' ? `passou do tempo-limite de ${def.tempoLimiteS}s` : `não consegui falar com a URL (${e.cause?.code || e.name})` };
  }
}

// o comando recebe só o ambiente mínimo do sistema e o token declarado em tokenEnv (ADR 0036)
export const ambienteDoAgente = (def, origem = process.env) => ambienteDoFilho({ origem, extras: def.tokenEnv ? [def.tokenEnv] : [] });

// chama o agente e devolve o parecer normalizado (nunca lança: falha vira status "falha")
export async function chamarAgente(def, entrada) {
  const t0 = Date.now();
  const bruto = def.comando ? await rodarComando(def, entrada) : await chamarURL(def, entrada);
  return { ...normalizarSaida(bruto), ms: Date.now() - t0 };
}

// erro de fluxo quando um agente que bloqueia falha
export const erroDoAgente = (def, r) => erroCom(`${def.nome}: ${r.resumo}`, 'dados', def.acaoNaFalha || `Veja o parecer do ${def.nome} no resumo.md da story; corrija e rode de novo (ou ponha "bloqueia": false no ${def.arquivo}).`);

export function agentesMarkdown(lista) {
  if (!lista?.length) return '';
  const icone = { ok: '✅', alerta: '⚠️', falha: '❌' };
  const linhas = ['', '## Agentes registrados (Jano)', '', '| Agente | Ponto | Parecer | Resumo |', '| --- | --- | --- | --- |',
    ...lista.map(a => `| ${a.agente} (${a.papel}) | ${PONTOS[a.ponto].etapa}/5 ${a.ponto} | ${icone[a.status]} ${a.status} | ${a.resumo.replace(/\|/g, '/')} |`)];
  for (const a of lista) if (a.itens.length) linhas.push('', `### ${a.agente}`, '', ...a.itens.map(i => `- ${icone[i.status]} ${i.nome}${i.detalhe ? `: ${i.detalhe}` : ''}`));
  return linhas.join('\n');
}
