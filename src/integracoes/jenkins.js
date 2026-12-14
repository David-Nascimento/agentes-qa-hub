// Integração com o Jenkins (API REST): dispara job, acompanha fila e build, lê o relatório JUnit (testReport).
// Sem regra de negócio nem DRY_RUN: isso fica no agente Hefesto (src/agentes/hefesto.js).
// Com usuário + API token o Jenkins dispensa o crumb (CSRF).
import { criarCliente, sleep } from '../core/http.js';
import { erroCom } from '../core/erros.js';
import { mascarar } from '../core/config.js';

export const caminhoJob = job =>
  job
    .split('/')
    .filter(Boolean)
    .map(p => `/job/${encodeURIComponent(p)}`)
    .join('');

// O Karate põe em errorDetails só a posição (">> classpath:...feature:10"); a causa fica no stack trace.
export function motivo(c) {
  const linhas = [c.errorDetails, c.errorStackTrace]
    .filter(Boolean)
    .join('\n')
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);
  // 1º: uma linha de exceção com mensagem (TypeError: ..., UnknownHostException: ...); 2º: palavra-chave
  const excecao = linhas.find(l => /\b\w*(Exception|Error)\b:\s*\S/.test(l) && !/KarateException:\s*$/.test(l));
  const util = excecao || linhas.find(l => !/^>>|^at |^\.\.\.|^-+$/.test(l) && !/:\s*$/.test(l) && /exception|error|erro|failed|refused|timeout|timed out|status|match|unknownhost|ssl|not found|expected|falh/i.test(l));
  const posicao = linhas.find(l => l.startsWith('>>'));
  return [util, posicao].filter(Boolean).join('  ') || linhas[0] || '';
}

// Linha que explica a falha no log do console (de trás para frente, antes do "Finished:"). Puro.
const RUIDO = /^\[Pipeline\]|^Finished:|^\+ |^\s*at |^\[INFO\]|^\[WARNING\]/;
const ERRO_LOG = [
  /\b\w*(Exception|Error)\b:\s*\S/,                 // java.net.UnknownHostException: x
  /status code was|expected:|mismatch|match failed/i, // Karate
  /^\[ERROR\](?!\s*(Tests run|Failures:|-|$|Re-run|To see|For more|Run \d))/, // Maven, sem o rodapé
  /\bERROR\b|\berro\b|\bfailed\b|FAILURE|exit code [1-9]|script returned exit code/i,
];
export function linhaDeErroDoLog(texto = '') {
  const linhas = String(texto)
    .replace(/\x1b\[[0-9;]*m/g, '')
    .split(/\r?\n/)
    .map(l => l.replace(/^\d{2}:\d{2}:\d{2}(\.\d+)?\s+/, '').trim())
    .filter(l => l && !RUIDO.test(l));
  for (const padrao of ERRO_LOG) {
    for (let i = linhas.length - 1; i >= 0; i--) if (padrao.test(linhas[i])) return linhas[i].slice(0, 200);
  }
  return '';
}

// ZEPHYR_CYCLE=auto: a chave do ciclo que o job criou, impressa como "[TEST_CYCLE] [PROJ-C12]". Puro; vale a última.
export function extrairCicloDoLog(texto = '') {
  const achados = [...String(texto).matchAll(/\[TEST_CYCLE\]\s*\[?\s*([A-Z][A-Z0-9_]*-C\d+)/g)];
  return achados.length ? achados.at(-1)[1] : null;
}

// pasta do Jenkins (Folder, organização, multibranch): tem jobs dentro e não roda
export const ehPastaDoJenkins = classe => /Folder|MultiBranchProject|OrganizationFolder/i.test(classe || '');

const STATUS_CASO = { PASSED: 'pass', FIXED: 'pass', FAILED: 'fail', REGRESSION: 'fail', SKIPPED: 'skip' };

export function criarClienteJenkins(cfg, log = () => {}) {
  const jenkins = criarCliente('Jenkins', cfg.jenkins.url, { auth: 'basic', ...cfg.jenkins }, cfg);
  const relativo = u => (u.startsWith(cfg.jenkins.url) ? u.slice(cfg.jenkins.url.length) : new URL(u).pathname);

  // O crumb vale para a sessão em que foi emitido: devolve também o cookie dela.
  async function crumb() {
    const res = await jenkins('/crumbIssuer/api/json', { raw: true }).catch(e => {
      throw erroCom(`Hefesto: o Jenkins pediu o crumb (CSRF) e não o entregou (${e.message})`, 'acesso', 'Use um API token no JENKINS_TOKEN em vez da senha: com token o Jenkins dispensa o crumb.');
    });
    const d = await res.json();
    const cookie = (res.headers.getSetCookie?.() || [])
      .map(c => c.split(';')[0])
      .join('; ');
    return { [d.crumbRequestField]: d.crumb, ...(cookie ? { Cookie: cookie } : {}) };
  }

  async function postar(rota) {
    try {
      return await jenkins(rota, { method: 'POST', raw: true });
    } catch (e) {
      // 403 com senha (ou sem login): o Jenkins exige o crumb (proteção CSRF). Com API token isso não acontece.
      if (e.status !== 403) throw e;
      log('Jenkins pediu o crumb (CSRF); tentando de novo com ele');
      return jenkins(rota, { method: 'POST', raw: true, headers: await crumb() });
    }
  }

  async function disparar(job, params = {}) {
    const temParams = Object.keys(params).length > 0;
    const q = temParams ? '?' + new URLSearchParams(params) : '';
    let res;
    try {
      res = await postar(`${caminhoJob(job)}/${temParams ? 'buildWithParameters' : 'build'}${q}`);
    } catch (e) {
      // job com parâmetros recusa o /build (HTTP 400): o /buildWithParameters roda com os valores padrão do job
      if (e.status !== 400 || temParams) throw e;
      log(`${job} tem parâmetros: disparando com os valores padrão do job (buildWithParameters)`);
      res = await postar(`${caminhoJob(job)}/buildWithParameters`);
    }
    const fila = res.headers.get('location');
    if (!fila) throw erroCom('Hefesto: o Jenkins não devolveu o item da fila (Location)', 'fluxo', 'Confira se o JENKINS_URL aponta para o Jenkins (e não para um proxy que remove cabeçalhos).');
    log(`Build de ${job} na fila`);
    return relativo(fila);
  }

  async function aguardarInicio(fila) {
    const limite = Date.now() + cfg.buildTimeoutMs;
    while (Date.now() < limite) {
      const q = await jenkins(`${fila.replace(/\/$/, '')}/api/json`);
      if (q.cancelled) throw erroCom('Hefesto: o build foi cancelado na fila do Jenkins', 'fluxo', 'Alguém (ou uma regra do Jenkins) cancelou o build: rode de novo.');
      if (q.executable?.number) return q.executable.number;
      await sleep(cfg.pollMs);
    }
    throw erroCom(`Hefesto: o build não saiu da fila em ${Math.round(cfg.buildTimeoutMs / 1000)} s`, 'instabilidade', 'Sem executor livre no Jenkins: veja a fila e os agentes, ou aumente o BUILD_TIMEOUT_S.');
  }

  async function aguardarFim(job, numero) {
    const limite = Date.now() + cfg.buildTimeoutMs;
    log(`Acompanhando ${job} #${numero}`);
    while (Date.now() < limite) {
      const b = await jenkins(`${caminhoJob(job)}/${numero}/api/json?tree=building,result,duration,url`);
      if (!b.building && b.result) {
        log(`${job} #${numero} terminou: ${b.result}`);
        return b;
      }
      await sleep(cfg.pollMs);
    }
    throw erroCom(`Hefesto: ${job} #${numero} não terminou em ${Math.round(cfg.buildTimeoutMs / 1000)} s`, 'instabilidade', `Veja o build #${numero} no Jenkins (travado?) ou aumente o BUILD_TIMEOUT_S. Nada foi gravado no ciclo.`);
  }

  async function lerResultados(job, numero) {
    try {
      const r = await jenkins(
        `${caminhoJob(job)}/${numero}/testReport/api/json?tree=suites[cases[name,className,status,duration,errorDetails,errorStackTrace]]`
      );
      return (r.suites || []).flatMap(s =>
        (s.cases || []).map(c => ({
          nome: c.name,
          classe: c.className,
          status: STATUS_CASO[c.status] || 'fail',
          duracao: c.duration || 0,
          erro: motivo(c),
        }))
      );
    } catch (e) {
      if (e.status === 404) {
        log(`${job} #${numero} não publicou relatório JUnit (testReport)`);
        return [];
      }
      throw e;
    }
  }

  // Lista os jobs (entra nas pastas até 3 níveis), com o nome no formato que o JENKINS_JOB espera: pasta/job
  // Todos os jobs, em pastas de qualquer profundidade (até 8 níveis): pasta → componente → branch.
  // Pasta (Folder, Organização, Multibranch) é o que tem "jobs"; o resto é job que roda.
  async function listarJobs() {
    let arvore = 'name,_class';
    for (let i = 0; i < 8; i++) arvore = `name,_class,jobs[${arvore}]`;
    const d = await jenkins(`/api/json?tree=${encodeURIComponent(`jobs[${arvore}]`)}`);
    const saida = [];
    const andar = (jobs = [], prefixo = '') => {
      for (const j of jobs) {
        const nome = prefixo + j.name;
        if (Array.isArray(j.jobs)) andar(j.jobs, nome + '/');
        else saida.push({ job: nome, tipo: (j._class || '').split('.').pop() });
      }
    };
    andar(d.jobs);
    return saida;
  }

  // Só leitura: a classe do job (pasta, multibranch ou job que roda)
  async function classeDoJob(job) {
    const d = await jenkins(`${caminhoJob(job)}/api/json?tree=_class`);
    return d?._class || '';
  }

  // Diagnóstico (só leitura): quem o Jenkins acha que você é
  const eu = () => jenkins('/whoAmI/api/json');

  // Últimos builds de um job, do mais novo para o mais antigo (só leitura, usado pelo Argos)
  async function ultimosBuilds(job, n = 10) {
    const arvore = `builds[number,result,building,duration,timestamp,url]{0,${n}}`;
    const d = await jenkins(`${caminhoJob(job)}/api/json?tree=${encodeURIComponent(arvore)}`);
    return (d.builds || []).map(b => ({
      numero: b.number,
      resultado: b.result || null,
      rodando: !!b.building,
      duracaoS: Math.round((b.duration || 0) / 100) / 10,
      inicio: b.timestamp ? new Date(b.timestamp).toISOString() : null,
      url: b.url || '',
    }));
  }

  // Final do log do console de um build (até 64 KB), lido em fluxo para não guardar logs enormes. Só leitura.
  async function finalDoLog(job, numero, limite = 65536) {
    const res = await jenkins(`${caminhoJob(job)}/${numero}/consoleText`, { raw: true, headers: { Accept: 'text/plain' } });
    let fim = '';
    const leitor = res.body?.getReader();
    if (!leitor) return (await res.text()).slice(-limite);
    const dec = new TextDecoder();
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      fim = (fim + dec.decode(value, { stream: true })).slice(-limite);
    }
    return mascarar(fim, cfg);
  }

  return { disparar, aguardarInicio, aguardarFim, lerResultados, listarJobs, ultimosBuilds, finalDoLog, classeDoJob, eu };
}
