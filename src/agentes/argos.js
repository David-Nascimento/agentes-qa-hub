// Argos: monitor contínuo e SOMENTE LEITURA (ADR 0010).
// De tempos em tempos consulta, sem ninguém pedir:
//   - Jenkins: builds de cada job (resultado e duração), o tempo de cada cenário (testReport) e, numa falha
//     sem relatório, a linha de erro do final do log do console;
//   - GitHub Actions: execuções de cada workflow na branch acompanhada (sem PRs) e o job/passo que falhou;
//   - Zephyr: resultados lançados nos ciclos, com o tempo de execução de cada caso.
// Olha todas as execuções desde a rodada anterior e avisa: pipeline que falhou (com o porquê), voltou, ficou lenta
// ou travou; cenário lento ou instável (alterna entre passar e falhar); fonte fora do ar (com o que fazer).
// Grava saida/argos/estado.json e resumo.md e emite eventos para o painel. Nunca escreve no Jira, Jenkins ou GitHub.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { logger } from '../core/log.js';
import { emitir } from '../core/eventos.js';
import { sleep } from '../core/http.js';
import { erroCom, orientar, resumirErro } from '../core/erros.js';
import { criarClienteJenkins, linhaDeErroDoLog } from '../integracoes/jenkins.js';
import { classificar, frase } from './mnemosine.js';
import { criarClienteGitHub } from '../integracoes/github.js';
import { criarClienteJira } from '../integracoes/jira-zephyr.js';

const HISTORICO = 20;
// estado.json com centenas de jobs não cresce para sempre: os cenários mais antigos saem do arquivo
export const MAX_CENARIOS = 3000;
const FALHAS = new Set(['FAILURE', 'UNSTABLE', 'failure', 'timed_out', 'startup_failure']);
const SUCESSOS = new Set(['SUCCESS', 'success']);
// cancelado, pulado, neutro: não é falha da pipeline; fica fora do % de sucesso e da média
const NEUTROS = new Set(['ABORTED', 'NOT_BUILT', 'cancelled', 'skipped', 'neutral', 'stale', 'action_required']);
const MAX_NOVOS = 5; // builds novos lidos por rodada (o resto entra no resumo, sem relatório por cenário)

// ------------------------------------------------------------------ funções puras (testadas em test/unit/argos.test.js)
export const media = nums => (nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0);

export function formatarDuracao(s) {
  if (!Number.isFinite(s)) return '—';
  const br = n => n.toFixed(1).replace('.', ',');
  return s < 90 ? `${br(s)} s` : `${br(s / 60)} min`;
}

// Lento: acima de média × fator e pelo menos minDelta segundos a mais (evita alarme por milissegundos)
export function avaliarDuracao(anteriores, atual, fator = 1.5, minDelta = 1) {
  const validos = anteriores.filter(n => Number.isFinite(n) && n > 0);
  if (validos.length < 2 || !(atual > 0)) return { lento: false, media: media(validos), razao: 0 };
  const m = media(validos);
  return { lento: atual > m * fator && atual - m >= minDelta, media: m, razao: atual / m };
}

export const normalizarStatus = s => {
  const t = String(s || '').toLowerCase();
  if (['pass', 'passed', 'success', 'fixed'].includes(t)) return 'pass';
  if (['fail', 'failed', 'failure', 'regression'].includes(t)) return 'fail';
  return 'outro';
};

// Instável: nos últimos 6 resultados conclusivos alternou entre passar e falhar pelo menos 2 vezes
export function instavel(statuses, janela = 6) {
  const s = statuses.map(normalizarStatus).filter(x => x !== 'outro').slice(-janela);
  let trocas = 0;
  for (let i = 1; i < s.length; i++) if (s[i] !== s[i - 1]) trocas++;
  return trocas >= 2;
}

// Analisa as execuções de uma pipeline (mais nova primeiro) contra o que foi visto na rodada anterior.
// Considera TODAS as execuções que terminaram desde a última rodada (não só a mais nova): uma falha no meio não se perde.
export function analisarPipeline(chave, rotulo, execucoes, anterior, fator, { agora = Date.now(), fatorTravada = 3, minTravadaS = 600 } = {}) {
  const concluidas = execucoes.filter(e => !e.rodando);
  const ultima = concluidas[0];
  const rodando = execucoes.find(e => e.rodando);
  const contam = concluidas.filter(e => !NEUTROS.has(e.resultado));
  const sucessosAntes = concluidas.slice(1).filter(e => SUCESSOS.has(e.resultado)).map(e => e.duracaoS).filter(n => n > 0);
  const alertas = [];
  const resumo = {
    chave,
    nome: rotulo,
    numero: ultima?.numero ?? null,
    resultado: ultima?.resultado ?? null,
    duracaoS: ultima?.duracaoS ?? 0,
    url: ultima?.url || '',
    rodando: rodando ? rodando.numero : null,
    sucesso: contam.length ? Math.round((contam.filter(e => SUCESSOS.has(e.resultado)).length / contam.length) * 100) : null,
    // média só de execuções que passaram: uma falha rápida não puxa a média para baixo
    mediaS: Math.round(media(sucessosAntes) * 10) / 10,
    travadaAvisada: anterior?.travadaAvisada ?? null,
  };

  // travada: rodando bem além do normal (avisa uma vez por execução)
  if (rodando?.inicio && resumo.mediaS > 0) {
    const rodandoS = (agora - Date.parse(rodando.inicio)) / 1000;
    const limite = Math.max(resumo.mediaS * fatorTravada, minTravadaS);
    if (rodandoS > limite && anterior?.travadaAvisada !== rodando.numero) {
      alertas.push({ nivel: 'aviso', tipo: 'pipeline_travada', chave, numero: rodando.numero, msg: `${rotulo} #${rodando.numero} rodando há ${formatarDuracao(rodandoS)} (normal: ${formatarDuracao(resumo.mediaS)}): travada?` });
      resumo.travadaAvisada = rodando.numero;
    }
  }

  // começou: um build novo está rodando (avisa uma vez por execução)
  if (rodando && anterior?.rodando !== rodando.numero && !(anterior?.numero >= rodando.numero) && resumo.travadaAvisada !== rodando.numero) {
    alertas.push({ nivel: 'info', tipo: 'pipeline_comecou', chave, numero: rodando.numero, msg: `${rotulo} #${rodando.numero} começou${resumo.mediaS ? ` (costuma levar ${formatarDuracao(resumo.mediaS)})` : ''}` });
  }

  // job já visto sem nenhuma execução concluída (ex.: o #1 estava rodando): tudo que terminou é novo
  const visto = anterior ? (anterior.numero ?? 0) : null;
  const novas = !ultima ? [] : visto == null ? [ultima] : concluidas.filter(e => e.numero > visto).reverse(); // mais antiga primeiro
  if (!novas.length) return { resumo, alertas, novas };

  const falhas = novas.filter(e => FALHAS.has(e.resultado));
  if (falhas.length === 1) {
    const f = falhas[0];
    alertas.push({ nivel: 'erro', tipo: 'pipeline_falhou', chave, numero: f.numero, id: f.id, msg: `${rotulo} #${f.numero} terminou ${f.resultado}` });
  } else if (falhas.length > 1) {
    const f = falhas.at(-1);
    alertas.push({ nivel: 'erro', tipo: 'pipeline_falhou', chave, numero: f.numero, id: f.id, msg: `${rotulo}: ${falhas.length} execuções falharam desde a última rodada (${falhas.map(x => `#${x.numero}`).join(', ')})` });
  }
  // voltou: a mais nova passou e antes dela (nesta rodada ou na anterior) havia falha
  const antesDaUltima = novas.length > 1 ? novas.at(-2).resultado : anterior?.resultado;
  if (SUCESSOS.has(ultima.resultado) && FALHAS.has(antesDaUltima)) {
    alertas.push({ nivel: 'ok', tipo: 'pipeline_voltou', chave, msg: `${rotulo} #${ultima.numero} voltou a passar` });
  } else if (visto != null) {
    // terminou sem falha: fecha o "começou" de cada execução nova (a falha já tem o alerta dela)
    for (const e of novas.filter(x => !FALHAS.has(x.resultado))) {
      alertas.push({ nivel: SUCESSOS.has(e.resultado) ? 'ok' : 'info', tipo: 'pipeline_terminou', chave, numero: e.numero, msg: `${rotulo} #${e.numero} terminou ${e.resultado || 'sem resultado'}${e.duracaoS ? ` em ${formatarDuracao(e.duracaoS)}` : ''}` });
    }
  }
  if (SUCESSOS.has(ultima.resultado)) {
    const d = avaliarDuracao(sucessosAntes, ultima.duracaoS, fator, 10);
    if (d.lento) alertas.push({ nivel: 'aviso', tipo: 'pipeline_lenta', chave, msg: `${rotulo} #${ultima.numero} levou ${formatarDuracao(ultima.duracaoS)} (média ${formatarDuracao(d.media)})` });
  }
  return { resumo, alertas, novas };
}

// Junta execuções novas de cenários ao histórico e avisa sobre lentidão e instabilidade
export function registrarCenarios(cenarios, novos, fator, avisar = true) {
  const alertas = [];
  for (const n of novos) {
    const c = (cenarios[n.chave] ||= { nome: n.nome, origem: n.origem, historico: [], instavel: false });
    if (c.historico.some(h => h.ref === n.ref)) continue;
    c.visto = n.ts || c.visto || null;
    const anteriores = c.historico.map(h => h.duracaoS);
    c.historico.push({ ref: n.ref, status: normalizarStatus(n.status), duracaoS: n.duracaoS, ...(n.ts ? { ts: n.ts } : {}) });
    c.historico = c.historico.slice(-HISTORICO);
    const d = avaliarDuracao(anteriores, n.duracaoS, fator, 1);
    if (avisar && d.lento) alertas.push({ nivel: 'aviso', tipo: 'cenario_lento', chave: n.chave, msg: `Cenário "${n.nome}" levou ${formatarDuracao(n.duracaoS)} (média ${formatarDuracao(d.media)})` });
    const agora = instavel(c.historico.map(h => h.status));
    if (avisar && agora && !c.instavel) alertas.push({ nivel: 'aviso', tipo: 'cenario_instavel', chave: n.chave, msg: `Cenário "${n.nome}" está instável: alterna entre passar e falhar` });
    c.instavel = agora;
  }
  return alertas;
}

// Puro: deixa só os MAX_CENARIOS vistos por último (sem data de execução contam como os mais antigos)
export function podarCenarios(cenarios, max = MAX_CENARIOS) {
  const chaves = Object.keys(cenarios);
  if (chaves.length <= max) return 0;
  const velhos = chaves.sort((a, b) => String(cenarios[a].visto || '').localeCompare(String(cenarios[b].visto || ''))).slice(0, chaves.length - max);
  for (const k of velhos) delete cenarios[k];
  return velhos.length;
}

// "PROJ-T903" (Zephyr) vira "PROJ-T903 Conta bloqueada" quando o Jenkins conhece o título
export function nomeCompleto(cenarios) {
  const titulos = {};
  for (const c of Object.values(cenarios)) {
    const m = String(c.nome).match(/^([A-Z][A-Z0-9]*-T\d+)\s+(.+)$/);
    if (m) titulos[m[1]] = c.nome;
  }
  return nome => titulos[nome] || nome;
}

export function maisLentos(cenarios, n = 5) {
  const nome = nomeCompleto(cenarios);
  return Object.values(cenarios)
    .map(c => ({ nome: nome(c.nome), origem: c.origem, duracaoS: c.historico.at(-1)?.duracaoS ?? 0, mediaS: Math.round(media(c.historico.map(h => h.duracaoS)) * 10) / 10, instavel: c.instavel }))
    .sort((a, b) => b.duracaoS - a.duracaoS)
    .slice(0, n);
}

export function resumoMarkdown(estado, alertas) {
  const linhas = [`# Argos · monitoramento`, '', `Última rodada: ${estado.ultimaRodada} · rodada ${estado.rodadas}`, ''];
  linhas.push('## Pipelines', '', '| Pipeline | Última | Resultado | Duração | Média | Sucesso | Rodando |', '| --- | --- | --- | --- | --- | --- | --- |');
  for (const p of Object.values(estado.pipelines)) {
    const semBuild = !p.numero;
    linhas.push(`| ${p.nome} | ${semBuild ? '—' : `#${p.numero}`} | ${p.resultado ?? '—'} | ${semBuild ? '—' : formatarDuracao(p.duracaoS)} | ${p.mediaS ? formatarDuracao(p.mediaS) : '—'} | ${p.sucesso == null ? '—' : `${p.sucesso}%`} | ${p.rodando ? `#${p.rodando}` : ''} |`);
  }
  linhas.push('', '## Cenários mais lentos', '', '| Cenário | Origem | Último | Média | Instável |', '| --- | --- | --- | --- | --- |');
  for (const c of maisLentos(estado.cenarios, 10)) linhas.push(`| ${c.nome} | ${c.origem} | ${formatarDuracao(c.duracaoS)} | ${formatarDuracao(c.mediaS)} | ${c.instavel ? 'sim' : ''} |`);
  linhas.push('', '## Alertas desta rodada', '');
  linhas.push(...(alertas.length ? alertas.map(a => `- **${a.nivel}** ${a.msg}`) : ['- nenhum']));
  const fora = Object.entries(estado.fontes).filter(([, f]) => !f.ok);
  if (fora.length) {
    linhas.push('', '## Fontes com erro', '', ...fora.map(([k, f]) => `- ${k}: ${f.erro}`));
    const acoes = [...new Set(fora.map(([, f]) => f.acao).filter(Boolean))];
    if (acoes.length) linhas.push('', '**O que fazer**', '', ...acoes.map(a => `- ${a}`));
  }
  return linhas.join('\n') + '\n';
}

// ------------------------------------------------------------------ rodada e laço
export function estadoVazio() {
  return { versao: 1, rodadas: 0, ultimaRodada: null, fontes: {}, pipelines: {}, cenarios: {} };
}

export async function rodada(cfg, estado = estadoVazio(), clientes = {}) {
  // a Têmis não fala durante o monitoramento: o Argos resume as fontes com erro do jeito dele
  cfg = { ...cfg, temis: { ...(cfg.temis || {}), silenciosa: true, semEventos: true } };
  const log = clientes.log || logger('Argos', cfg);
  const jenkins = clientes.jenkins || criarClienteJenkins(cfg);
  const github = clientes.github || criarClienteGitHub(cfg);
  const jira = clientes.jira || criarClienteJira(cfg);
  const { fatorLento, builds } = cfg.argos;
  const agora = clientes.agora ? clientes.agora() : Date.now();
  const alertas = [];
  estado.repos ||= {};
  // na primeira rodada o histórico inteiro entra de uma vez: só registra, sem avisar de cada cenário
  const avisar = estado.rodadas > 0;

  // Cada fonte é independente: uma fora do ar não impede as outras
  async function fonte(chave, fn) {
    try {
      await fn();
      if (estado.fontes[chave] && !estado.fontes[chave].ok) alertas.push({ nivel: 'ok', tipo: 'fonte_voltou', chave, msg: `${chave} voltou a responder` });
      estado.fontes[chave] = { ok: true, erro: '' };
    } catch (e) {
      const { acao } = orientar(e, { cfg });
      if (estado.fontes[chave]?.ok !== false) alertas.push({ nivel: 'aviso', tipo: 'fonte_erro', chave, acao, msg: `Não consegui ler ${chave}: ${resumirErro(e)}` });
      estado.fontes[chave] = { ok: false, erro: resumirErro(e).slice(0, 200), acao };
    }
  }

  // o porquê de uma falha: no Jenkins, o cenário que falhou ou a linha de erro do log; no GitHub, o job e o passo
  async function porque(fn) {
    try {
      return (await fn()) || '';
    } catch {
      return ''; // explicar é extra: se não der, o alerta sai sem o motivo
    }
  }

  // * = todos os jobs do Jenkins, descobertos a cada rodada (um job novo entra sozinho)
  let jobs = cfg.argos.jobs.filter(j => j !== '*');
  if (cfg.argos.jobs.includes('*')) {
    await fonte('Jenkins (lista de jobs)', async () => {
      const achados = (await jenkins.listarJobs()).map(j => j.job);
      const conhecidos = estado.jobs || null;
      if (conhecidos) for (const j of achados.filter(x => !conhecidos.includes(x))) alertas.push({ nivel: 'info', tipo: 'job_novo', chave: `jenkins:${j}`, msg: `Jenkins ${j}: job novo, passo a vigiar` });
      estado.jobs = achados;
    });
    jobs = [...new Set([...jobs, ...(estado.jobs || [])])];
  }
  for (const job of jobs) {
    await fonte(`jenkins:${job}`, async () => {
      const lista = await jenkins.ultimosBuilds(job, builds);
      const chave = `jenkins:${job}`;
      const anterior = estado.pipelines[chave];
      const { resumo, alertas: a, novas } = analisarPipeline(chave, `Jenkins ${job}`, lista, anterior, fatorLento, { agora });
      // relatório por cenário de cada build novo (na 1ª rodada, dos últimos builds, para já ter média)
      const paraLer = (anterior ? novas : lista.filter(b => !b.rodando).slice(0, MAX_NOVOS).reverse()).slice(-MAX_NOVOS);
      const casosPorBuild = {};
      for (const b of paraLer) {
        const casos = await jenkins.lerResultados(job, b.numero);
        casosPorBuild[b.numero] = casos;
        alertas.push(...registrarCenarios(estado.cenarios, casos.map(c => ({ chave: `jenkins:${job}:${c.nome}`, nome: c.nome, origem: `Jenkins ${job}`, ref: `#${b.numero}`, ts: b.inicio || undefined, status: c.status, duracaoS: c.duracao })), fatorLento, avisar));
      }
      for (const al of a) {
        if (al.tipo === 'pipeline_falhou') {
          const casos = casosPorBuild[al.numero] || [];
          const falharam = casos.filter(c => c.status === 'fail');
          // triagem pelo histórico que o próprio Argos guarda: nova, recorrente ou instável
          const tipos = falharam.map(c => classificar('fail', (estado.cenarios[`jenkins:${job}:${c.nome}`]?.historico || []).filter(h => h.ref !== `#${al.numero}`).map(h => h.status))?.tipo);
          const porTipo = frase(Object.fromEntries(['nova', 'recorrente', 'conhecida', 'instavel'].map(t => [t, tipos.filter(x => x === t).length])));
          const motivo = falharam.length
            ? `${falharam.length} cenário(s) falharam${porTipo ? ` (${porTipo})` : ''}: "${falharam[0].nome}"${falharam[0].erro ? ` (${falharam[0].erro.slice(0, 120)})` : ''}`
            : await porque(async () => { const l = linhaDeErroDoLog(await jenkins.finalDoLog(job, al.numero)); return l && `log: ${l}`; });
          if (motivo) al.msg += ` · ${motivo}`;
        }
        alertas.push(al);
      }
      estado.pipelines[chave] = { fonte: 'jenkins', ...resumo };
    });
  }

  for (const repo of cfg.argos.repos) {
    await fonte(`github:${repo}`, async () => {
      // branch acompanhada: ARGOS_GITHUB_BRANCH, ou a padrão do repositório (guardada no estado)
      const branch = cfg.argos.branch || (estado.repos[repo] ||= {}).branch || (estado.repos[repo].branch = await github.branchPadrao(repo));
      const execucoes = await github.execucoes(repo, Math.max(builds * 2, 20), { branch });
      const porWorkflow = {};
      for (const e of execucoes) (porWorkflow[e.workflow] ||= []).push(e);
      for (const [wf, lista] of Object.entries(porWorkflow)) {
        const chave = `github:${repo}:${wf}`;
        const { resumo, alertas: a } = analisarPipeline(chave, `GitHub ${repo} · ${wf}${branch && branch !== '*' ? ` (${branch})` : ''}`, lista, estado.pipelines[chave], fatorLento, { agora });
        for (const al of a) {
          if (al.tipo === 'pipeline_falhou' && al.id) {
            const motivo = await porque(() => github.falhaDaExecucao(repo, al.id));
            if (motivo) al.msg += ` · ${motivo}`;
          }
          alertas.push(al);
        }
        estado.pipelines[chave] = { fonte: 'github', ...resumo };
      }
    });
  }

  for (const ciclo of cfg.argos.ciclos) {
    await fonte(`zephyr:${ciclo}`, async () => {
      const resultados = await jira.resultadosDoCiclo(ciclo);
      const ordenados = [...resultados].sort((a, b) => String(a.fim || '').localeCompare(String(b.fim || '')) || (a.id ?? 0) - (b.id ?? 0));
      alertas.push(...registrarCenarios(estado.cenarios, ordenados.map(r => ({ chave: `zephyr:${ciclo}:${r.caso}`, nome: r.caso, origem: `Zephyr ${ciclo}`, ref: `r${r.id ?? r.fim}`, status: r.status, duracaoS: r.duracaoS })), fatorLento, avisar));
    });
  }

  // cenário do Zephyr com o título do Jenkins nos alertas
  const nome = nomeCompleto(estado.cenarios);
  for (const al of alertas) if (al.tipo?.startsWith('cenario')) al.msg = al.msg.replace(/"([A-Z][A-Z0-9]*-T\d+)"/, (_, k) => `"${nome(k)}"`);

  // job apagado no Jenkins (modo "todos"): sai do resumo e do painel; cenários demais: ficam os mais recentes
  if (cfg.argos.jobs.includes('*') && estado.fontes['Jenkins (lista de jobs)']?.ok && estado.jobs) {
    const vivos = new Set([...jobs.map(j => `jenkins:${j}`)]);
    for (const k of Object.keys(estado.pipelines)) if (k.startsWith('jenkins:') && !vivos.has(k)) { delete estado.pipelines[k]; delete estado.fontes[k]; }
  }
  podarCenarios(estado.cenarios);
  estado.rodadas++;
  estado.ultimaRodada = new Date(agora).toISOString();
  for (const a of alertas) log(`${a.nivel === 'erro' ? '✗' : a.nivel === 'ok' ? '✓' : a.nivel === 'info' ? '•' : '!'} ${a.msg}`);
  for (const acao of new Set(alertas.map(a => a.acao).filter(Boolean))) log(`  → ${acao}`);
  return { estado, alertas };
}

async function carregarEstado(pasta) {
  try {
    return { ...estadoVazio(), ...JSON.parse(await readFile(join(pasta, 'estado.json'), 'utf8')) };
  } catch {
    return estadoVazio();
  }
}

async function salvar(pasta, estado, alertas) {
  await mkdir(pasta, { recursive: true });
  const tmp = join(pasta, 'estado.json.tmp');
  await writeFile(tmp, JSON.stringify(estado, null, 2));
  await rename(tmp, join(pasta, 'estado.json'));
  await writeFile(join(pasta, 'resumo.md'), resumoMarkdown(estado, alertas));
}

function eventoResumo(estado, alertas, proxima) {
  return {
    agente: 'Argos',
    tipo: 'monitor',
    rodada: estado.rodadas,
    proxima,
    pipelines: Object.values(estado.pipelines).slice(0, 20).map(p => ({ fonte: p.fonte, nome: p.nome, numero: p.numero, resultado: p.resultado, duracaoS: p.duracaoS, mediaS: p.mediaS, rodando: p.rodando, sucesso: p.sucesso })),
    lentos: maisLentos(estado.cenarios, 5),
    instaveis: Object.values(estado.cenarios).filter(c => c.instavel).slice(0, 10).map(c => c.nome),
    fora: Object.entries(estado.fontes).filter(([, f]) => !f.ok).map(([k]) => k),
    alertas: alertas.length,
  };
}

// Laço do agente fixo. uma=true faz uma rodada só (útil para agendador do sistema ou CI).
// intervaloMs / rodandoMs: só para a demonstração (npm run demo:argos); no uso normal valem os do .env
export async function vigiar(cfg, { uma = false, clientes = {}, parar = () => false, intervaloMs = null, rodandoMs = null } = {}) {
  const log = clientes.log || logger('Argos', cfg);
  const { pasta, intervaloMin, jobs, repos, ciclos } = cfg.argos;
  if (!jobs.length && !repos.length && !ciclos.length) {
    throw erroCom('Argos: nada para vigiar', 'configuracao', 'Defina ARGOS_JENKINS_JOBS (ou JENKINS_JOB), ARGOS_GITHUB_REPOS e/ou ARGOS_CICLOS (ou ZEPHYR_CYCLE) no .env.');
  }
  log(`Vigiando ${jobs.includes('*') ? 'todos os jobs' : `${jobs.length} job(s)`} do Jenkins, ${repos.length} repositório(s) do GitHub e ${ciclos.length} ciclo(s) do Zephyr${uma ? '' : intervaloMs ? `, a cada ${intervaloMs / 1000} s (demonstração)` : `, a cada ${intervaloMin} min`} (só leitura)`);
  let estado = await carregarEstado(pasta);
  let ultimo;
  let falhas = 0;
  do {
    emitir(cfg, { agente: 'Argos', tipo: 'monitor_inicio' });
    let r;
    try {
      r = await rodada(cfg, estado, { ...clientes, log });
      estado = r.estado;
      await salvar(pasta, estado, r.alertas);
      falhas = 0;
    } catch (e) {
      // na vigia contínua, um erro inesperado (arquivo travado pelo antivírus ou pelo OneDrive, disco cheio)
      // não para o Argos: avisa e tenta na próxima volta. Numa rodada só (npm run argos -- uma), o erro sobe.
      if (uma) throw e;
      falhas++;
      if (falhas === 1 || falhas % 20 === 0) log(`rodada não terminou (${resumirErro(e)}); tento de novo na próxima volta`);
      const fim = Date.now() + (intervaloMs ?? intervaloMin * 60000);
      while (Date.now() < fim && !parar()) await sleep(Math.min(1000, fim - Date.now()));
      continue;
    }
    // algo rodando: volta em intervaloRodandoS para acompanhar a execução até o fim
    const rodandoAgora = Object.values(estado.pipelines).some(p => p.rodando != null);
    const esperaMs = rodandoAgora ? (rodandoMs ?? (cfg.argos.intervaloRodandoS || 15) * 1000) : (intervaloMs ?? intervaloMin * 60000);
    const proxima = uma ? null : new Date(Date.now() + esperaMs).toISOString();
    for (const a of r.alertas) emitir(cfg, { agente: 'Argos', tipo: 'alerta', nivel: a.nivel, categoria: a.tipo, ...(a.chave ? { chave: a.chave } : {}), msg: a.msg });
    emitir(cfg, eventoResumo(estado, r.alertas, proxima));
    const pipes = Object.values(estado.pipelines);
    // rodadas rápidas (algo rodando) só aparecem no terminal quando trazem novidade
    if (r.alertas.length || estado.rodadas === 1 || esperaMs >= 60000 || uma) log(`Rodada ${estado.rodadas}: ${pipes.filter(p => SUCESSOS.has(p.resultado)).length}/${pipes.length} pipeline(s) ok, ${r.alertas.length} alerta(s) → ${join(pasta, 'resumo.md')}`);
    ultimo = r;
    if (uma) break;
    // espera em passos curtos para Ctrl+C e parar() responderem rápido
    const fim = Date.now() + esperaMs;
    while (Date.now() < fim && !parar()) await sleep(Math.min(1000, fim - Date.now()));
  } while (!parar());
  return ultimo;
}
