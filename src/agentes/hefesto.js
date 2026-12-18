// Hefesto: executa os testes e devolve o resultado de cada um. Decide o que rodar (DRY_RUN, parâmetros)
// e onde (EXECUTOR, ADR 0014):
//   jenkins  dispara o job e lê o testReport (padrão);
//   github   dispara um workflow do GitHub Actions e lê o JUnit do artefato;
//   local    roda um comando na máquina (npx playwright test, rspec, pytest…) e lê o JUnit gerado;
//   junit    só lê um JUnit já gerado por qualquer pipeline.
// As chamadas à API ficam em src/integracoes/; o formato JUnit em src/core/junit.js.
import { spawn } from 'node:child_process';
import { readFile, readdir, stat } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { criarClienteJenkins, caminhoJob, extrairCicloDoLog, motivo } from '../integracoes/jenkins.js';
import { criarExecucaoGitHub } from '../integracoes/github-execucao.js';
import { lerVariosJUnit, passouDoTeto } from '../core/junit.js';
import { lerZip } from '../core/zip.js';
import { ehPastaDoJenkins } from '../integracoes/jenkins.js';
import { jobNaPasta } from './iris.js';
import { logger } from '../core/log.js';
import { erroCom } from '../core/erros.js';
import { ambienteDoFilho } from '../core/ambiente-filho.js';

export { caminhoJob, motivo };

export const EXECUTORES = ['jenkins', 'github', 'local', 'junit'];

// Como o executor aparece no log, nos comentários do Zephyr e na etapa 4
export function descreverExecutor(cfg) {
  const ex = cfg.executor || { tipo: 'jenkins' };
  switch (ex.tipo) {
    case 'github': return { rotulo: `GitHub ${ex.github.repo} · ${ex.github.workflow}`, acao: `rodar o workflow ${ex.github.workflow || '(EXECUTOR_GITHUB_WORKFLOW vazio)'} no GitHub Actions`, onde: 'GitHub Actions' };
    case 'local': return { rotulo: `local · ${ex.local.comando}`, acao: `rodar "${ex.local.comando || '(EXECUTOR_LOCAL_COMANDO vazio)'}" na máquina`, onde: 'máquina local' };
    case 'junit': return { rotulo: `JUnit · ${basename(ex.junit || '?')}`, acao: `ler o JUnit em ${ex.junit || '(EXECUTOR_JUNIT vazio)'}`, onde: 'JUnit' };
    default: return { rotulo: `Jenkins ${cfg.jenkins.job}`, acao: `executar o job ${cfg.jenkins.job || '(JENKINS_JOB vazio)'} no Jenkins`, onde: 'Jenkins' };
  }
}

// Configuração de uma camada (api, web, app…) no formato que o resto do Hefesto já entende
export function cfgDaCamada(cfg, camada) {
  if (!camada) return cfg;
  return {
    ...cfg,
    executor: { tipo: camada.tipo, github: camada.github, local: camada.local, junit: camada.junit, prefixo: `EXECUTOR_${camada.nome.toUpperCase().replace(/[^A-Z0-9]/g, '_')}` },
    jenkins: { ...cfg.jenkins, job: camada.jenkinsJob },
  };
}

// Resultado geral a partir dos casos (o JUnit não diz "UNSTABLE"; o Jenkins diz)
export function resultadoGeral(casos, sucesso = true) {
  if (!casos.length) return 'FAILURE'; // sem testes executados não é evidência de sucesso
  // teste reprovado = amarelo, mesmo quando o workflow ou o comando sai com erro por causa dele (ADR 0034)
  if (casos.some(c => c.status === 'fail')) return 'UNSTABLE';
  if (!sucesso) return 'FAILURE'; // saiu com erro sem nenhum teste reprovado: a esteira quebrou
  if (casos.some(c => !['pass'].includes(c.status))) return 'UNSTABLE'; // skip, blocked ou status desconhecido
  return 'SUCCESS';
}

// Jenkins: o resultado do build conferido pelos casos publicados (ADR 0034). SUCCESS sem teste ou com
// teste pendente não é aprovação; FAILURE causado só por teste reprovado é UNSTABLE, como nos outros
// executores; UNSTABLE sem relatório de testes é FAILURE (nada prova o que rodou). ABORTED e NOT_BUILT ficam.
export function resultadoDoJenkins(resultado, casos = []) {
  if (resultado === 'SUCCESS') return resultadoGeral(casos, true);
  if (resultado === 'UNSTABLE') return casos.length ? 'UNSTABLE' : 'FAILURE';
  if (resultado === 'FAILURE') return resultadoGeral(casos, false);
  return resultado;
}

// Puro (ADR 0043): os arquivos de JUnit que não são desta execução. Com `desde` (o comando local começou),
// é velho o arquivo gravado antes disso; com `idadeMaximaMs` (JUnit pronto), o que passou da idade.
// A folga cobre a diferença de relógio entre o comando e o disco.
export function arquivosVelhos(arquivos = [], { desde = null, idadeMaximaMs = 0, agora = Date.now(), folgaMs = 2000 } = {}) {
  return arquivos
    .filter(a => (desde != null && a.mtimeMs < desde - folgaMs) || (idadeMaximaMs > 0 && agora - a.mtimeMs > idadeMaximaMs))
    .map(a => a.nome);
}

// arquivo.xml | pasta (todos os .xml, recursivo até 3 níveis) | pasta/*.xml
export async function arquivosJUnit(caminho, base = process.cwd()) {
  let alvo = isAbsolute(caminho) ? caminho : resolve(base, caminho);
  let filtro = /\.xml$/i;
  if (/[*?]/.test(basename(alvo))) {
    const padrao = basename(alvo).replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
    filtro = new RegExp(`^${padrao}$`, 'i');
    alvo = dirname(alvo);
  }
  const info = await stat(alvo).catch(() => null);
  if (!info) throw erroCom(`Hefesto: ${caminho} não existe`, 'configuracao', 'Confira o EXECUTOR_JUNIT: o reporter JUnit do executor está ligado e grava nesse caminho?');
  if (info.isFile()) return [alvo];
  const achados = [];
  const andar = async (pasta, nivel) => {
    for (const nome of (await readdir(pasta)).sort()) {
      const p = join(pasta, nome);
      const s = await stat(p);
      if (s.isDirectory() && nivel < 3 && nome !== 'node_modules' && !nome.startsWith('.')) await andar(p, nivel + 1);
      else if (s.isFile() && filtro.test(nome)) achados.push(p);
    }
  };
  await andar(alvo, 0);
  return achados;
}

export function criarHefesto(cfg) {
  const log = logger('Hefesto', cfg);
  const tipo = cfg.executor?.tipo || 'jenkins';
  if (!EXECUTORES.includes(tipo)) {
    throw erroCom(`Hefesto: executor desconhecido "${tipo}"`, 'configuracao', `Use EXECUTOR=${EXECUTORES.join(', ')} no .env.`);
  }
  const jenkins = criarClienteJenkins(cfg, log);

  async function lerArquivos(caminho, base) {
    const arquivos = await arquivosJUnit(caminho, base);
    if (!arquivos.length) throw erroCom(`Hefesto: nenhum .xml em ${caminho}`, 'configuracao', 'Ligue o reporter JUnit do executor e confira o EXECUTOR_JUNIT.');
    const tamanhos = await Promise.all(arquivos.map(async f => { const s = await stat(f); return { nome: f, bytes: s.size, mtimeMs: s.mtimeMs }; }));
    const teto = passouDoTeto(tamanhos);
    if (teto) throw erroCom(`Hefesto: JUnit grande demais: ${teto}`, 'dados', 'Confira o EXECUTOR_JUNIT: ele deve apontar só para os .xml do relatório de testes.');
    const textos = await Promise.all(arquivos.map(async f => ({ nome: f, texto: await readFile(f, 'utf8') })));
    log(`JUnit: ${arquivos.length} arquivo(s) em ${caminho}`);
    return { casos: lerVariosJUnit(textos), arquivos: tamanhos };
  }
  // relatório velho (ADR 0043): avisa e devolve os nomes, para o Zeus não aprovar a execução
  function conferirIdade(arquivos, opcoes) {
    const velhos = arquivosVelhos(arquivos, opcoes).map(f => basename(f));
    if (velhos.length) log(`JUnit de outra execução: ${velhos.slice(0, 3).join(', ')}${velhos.length > 3 ? ` e mais ${velhos.length - 3}` : ''} ${opcoes.desde != null ? 'foi gravado antes de o comando começar' : `tem mais de ${cfg.evidencia?.idadeMaximaH ?? 24} h`}`);
    return velhos.length ? { relatorioVelho: velhos } : {};
  }

  // retomar: { job, numero } de um build disparado antes de o escritório cair. Em vez de disparar outro,
  // acompanha esse até o fim (ADR 0033). aoIniciar: avisa o número assim que o Jenkins tira o build da fila.
  // JENKINS_JOB que é pasta ou sigla: o WorkflowJob que roda dentro dela, pelos componentes da story ou pelo
  // nome da pasta (main e master primeiro). Disparar a pasta não roda nada e o Jenkins não devolve a fila.
  async function resolverJobAutomatico(job, story = {}) {
    let classe = '';
    try { classe = await jenkins.classeDoJob(job); } catch { return job; } // o disparo mostra o erro de verdade
    if (!ehPastaDoJenkins(classe)) return job;
    const r = jobNaPasta(job, story, { jobs: await jenkins.listarJobs(), mapa: cfg.jenkins.jobsComponentes, branches: cfg.jenkins.branches });
    if (r.erro) throw erroCom(`Hefesto: ${r.erro}`, 'configuracao', r.acao);
    if (r.itens.length > 1) throw erroCom(`Hefesto: a pasta ${job} tem um job por componente (${r.itens.map(i => i.job).join(', ')})`, 'configuracao', 'Rode pelo Zeus (ele roda um job por componente) ou aponte o JENKINS_JOB para um deles.');
    log(`${job} é uma pasta: rodando ${r.itens[0].job} (${r.itens[0].motivo})`);
    return r.itens[0].job;
  }

  async function viaJenkins(job, params, { retomar = null, aoIniciar = () => {}, story = {} } = {}) {
    if (!job) throw erroCom('Hefesto: nenhum job para rodar', 'configuracao', 'Defina JENKINS_JOB no .env (npm run hefesto -- jobs lista os nomes).');
    if (!cfg.dryRun && !retomar) job = await resolverJobAutomatico(job, story);
    if (cfg.dryRun) {
      const q = Object.keys(params).length ? '?' + new URLSearchParams(params) : '';
      log(`[dry-run] dispararia ${job}${q}`);
      return { simulado: true, job, casos: [] };
    }
    let numero = null, build = null;
    if (retomar?.job === job && retomar.numero != null) {
      try {
        log(`retomando: acompanhando ${job} #${retomar.numero}, disparado antes da queda (não dispara outro)`);
        build = await jenkins.aguardarFim(job, retomar.numero);
        numero = retomar.numero;
      } catch (e) {
        if (e.status !== 404) throw e;
        log(`${job} #${retomar.numero} não existe mais no Jenkins: disparo de novo`);
      }
    }
    if (numero == null) {
      const fila = await jenkins.disparar(job, params);
      numero = await jenkins.aguardarInicio(fila);
      try { aoIniciar({ job, numero }); } catch { /* ponto de controle é extra */ }
      build = await jenkins.aguardarFim(job, numero);
    }
    const casos = await jenkins.lerResultados(job, numero);
    // ZEPHYR_CYCLE=auto: o job criou o ciclo e imprimiu a chave no console
    let ciclo = null;
    if (cfg.zephyr?.cicloAuto) {
      try { ciclo = extrairCicloDoLog(await jenkins.finalDoLog(job, numero, 262144)); } catch (e) { log(`não li o console de ${job} #${numero} (${e.message})`); }
      log(ciclo ? `Ciclo ${ciclo} criado pelo job (ZEPHYR_CYCLE=auto)` : `${job} #${numero} não imprimiu "[TEST_CYCLE] [CHAVE]" no console`);
    }
    return { job, numero, resultado: resultadoDoJenkins(build.result, casos), duracaoMs: build.duration, url: build.url, casos, ...(cfg.zephyr?.cicloAuto ? { ciclo } : {}) };
  }

  async function viaGitHub(params) {
    const { repo, workflow, artefato } = cfg.executor.github;
    const job = `${repo} · ${workflow}`;
    if (cfg.dryRun) {
      log(`[dry-run] dispararia o workflow ${workflow} em ${repo} (${cfg.executor.github.ref})`);
      return { simulado: true, job, casos: [] };
    }
    const gh = criarExecucaoGitHub(cfg, log);
    const desde = await gh.disparar(params);
    const run = await gh.acharExecucao(desde);
    log(`${workflow} #${run.run_number} disparado${run.html_url ? `: ${run.html_url}` : ''}`);
    const fim = await gh.aguardarFim(run.id);
    const lista = await gh.artefatos(run.id);
    const escolhido = artefato ? lista.find(a => a.name === artefato) : lista.find(a => /junit|test|result|report/i.test(a.name)) || lista[0];
    let casos = [];
    if (!escolhido) {
      log(`${workflow} #${run.run_number} não publicou artefato${artefato ? ` "${artefato}"` : ''} com o JUnit (actions/upload-artifact)`);
    } else {
      const xmls = lerZip(await gh.baixar(escolhido), { filtro: nome => /\.xml$/i.test(nome) }); // fotos e vídeos do artefato nem são abertos
      casos = lerVariosJUnit(xmls.map(a => ({ nome: a.nome, texto: a.dados.toString('utf8') })));
      log(`JUnit: ${xmls.length} arquivo(s) no artefato "${escolhido.name}"`);
    }
    const sucesso = fim.conclusion === 'success';
    return {
      job, numero: run.run_number, url: fim.html_url || run.html_url || '',
      resultado: ['cancelled', 'timed_out'].includes(fim.conclusion) ? fim.conclusion.toUpperCase() : resultadoGeral(casos, sucesso),
      duracaoMs: Math.max(0, Date.parse(fim.updated_at) - Date.parse(fim.run_started_at || fim.created_at)) || 0,
      casos,
    };
  }

  function rodarComando(comando, pasta, variaveis = []) {
    return new Promise((ok, falha) => {
      const inicio = Date.now();
      const filho = spawn(comando, { cwd: pasta, shell: true, env: ambienteDoFilho({ extras: variaveis }), windowsHide: true });
      const fim = [];
      const guardar = d => { fim.push(String(d)); if (fim.length > 40) fim.shift(); };
      filho.stdout.on('data', guardar);
      filho.stderr.on('data', guardar);
      const relogio = setTimeout(() => filho.kill(), cfg.buildTimeoutMs);
      filho.on('error', e => { clearTimeout(relogio); falha(e); });
      filho.on('close', codigo => { clearTimeout(relogio); ok({ codigo, duracaoMs: Date.now() - inicio, saida: fim.join('').split(/\r?\n/).filter(Boolean).slice(-5) }); });
    });
  }

  async function viaLocal() {
    const { comando, pasta, variaveis = [] } = cfg.executor.local;
    const job = `local · ${comando}`;
    if (cfg.dryRun) {
      log(`[dry-run] rodaria "${comando}" em ${pasta}`);
      return { simulado: true, job, casos: [] };
    }
    log(`Rodando "${comando}" em ${resolve(pasta)}`);
    const inicio = Date.now();
    const r = await rodarComando(comando, pasta, variaveis);
    let casos, idade = {};
    try {
      const lidos = await lerArquivos(cfg.executor.junit, pasta);
      casos = lidos.casos;
      idade = conferirIdade(lidos.arquivos, { desde: inicio });
    } catch (e) {
      if (r.codigo !== 0) {
        throw erroCom(`Hefesto: o comando terminou com código ${r.codigo} e não gerou o JUnit${r.saida.length ? ` · ${r.saida.at(-1).slice(0, 160)}` : ''}`, 'fluxo', 'Rode o comando no terminal para ver o erro completo e confira o EXECUTOR_JUNIT.');
      }
      throw e;
    }
    return { job, numero: null, resultado: resultadoGeral(casos, r.codigo === 0), duracaoMs: r.duracaoMs, url: '', casos, ...idade };
  }

  // só lê: vale para o resultado de qualquer pipeline (baixado ou numa pasta compartilhada)
  async function viaJUnit(caminho = cfg.executor.junit) {
    const { casos, arquivos } = await lerArquivos(caminho);
    const idade = conferirIdade(arquivos, { idadeMaximaMs: (cfg.evidencia?.idadeMaximaH ?? 24) * 3600000 });
    return { job: `JUnit · ${basename(caminho)}`, numero: null, resultado: resultadoGeral(casos), duracaoMs: casos.reduce((a, c) => a + c.duracao * 1000, 0), url: '', casos, simulado: cfg.dryRun, ...idade };
  }

  async function executar(job = cfg.jenkins.job, extras = {}, opcoes = {}) {
    const params = { ...(cfg.jenkins.params || {}), ...extras };
    if (tipo === 'github') return viaGitHub(extras); // inputs do workflow: só os pedidos com --param
    if (tipo === 'local') return viaLocal();
    if (tipo === 'junit') return viaJUnit();
    return viaJenkins(job, params, opcoes);
  }

  return { executar, lerJUnit: viaJUnit, listarJobs: jenkins.listarJobs, classeDoJob: jenkins.classeDoJob };
}
