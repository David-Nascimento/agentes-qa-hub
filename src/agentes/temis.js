// Têmis: supervisora dos agentes. Não faz o trabalho deles: cuida das regras do jogo.
//   1. Prazos: cronometra cada etapa, avisa quando passa do prazo e quando ficou muito mais lenta que o normal.
//   2. Erros: nova tentativa só quando é seguro (core/tentativas.js) e, quando não dá, escala com o que fazer.
//   3. Portão de revisão: antes de o Hermes gravar casos no Zephyr, revisa os cenários e, fora da máquina local,
//      exige a aprovação de uma pessoa ("npm run temis -- aprovar <STORY>").
// As regras são funções puras; o que grava arquivo ou evento fica em criarTemis, aprovar e relatorioDoDia.
import { createHash } from 'node:crypto';
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { userInfo } from 'node:os';
import { emitir } from '../core/eventos.js';
import { logger } from '../core/log.js';
import { erroCom, orientar, resumirErro } from '../core/erros.js';
import { ehChaveDeStory, ehJiraCloud, ehLocal } from '../core/config.js';
import { PROVEDORES, nomeDoProvedor, precisaDeChave } from '../integracoes/ia.js';

export const NOMES_ETAPA = { 1: 'ler a story', 2: 'critérios e cenários', 3: 'casos no Zephyr', 4: 'build no Jenkins', 5: 'gravar resultados' };

const normalizar = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

// ------------------------------------------------------------------ portão de revisão (puro)
// Cada achado: { nivel: 'bloqueia' | 'aviso', regra, cenario?, msg }
export function revisarCenarios({ cenarios = [], avaliacao = null, revisado = false, novos = cenarios, regras = {} }) {
  const { notaMinima = 40, maxCasos = 25, rigor = 'bloquear' } = regras;
  const qualidade = rigor === 'avisar' ? 'aviso' : 'bloqueia'; // regras de qualidade da story seguem o rigor
  const achados = [];
  const add = (nivel, regra, msg, cenario) => achados.push({ nivel, regra, msg, ...(cenario ? { cenario } : {}) });

  if (!cenarios.length) add('bloqueia', 'sem_cenarios', 'Nenhum cenário para cadastrar');

  const nomes = new Map();
  const passos = new Map();
  for (const c of cenarios) {
    const rotulo = c.nome || c.id;
    const ps = (c.passos || []).map(p => String(p).trim());
    if (!ps.some(p => /^Então\b/.test(p))) add('bloqueia', 'sem_entao', `"${rotulo}" não tem passo "Então": não verifica nada`, rotulo);
    if (!ps.some(p => /^Quando\b/.test(p))) add('aviso', 'sem_quando', `"${rotulo}" não tem passo "Quando"`, rotulo);
    if (String(c.nome || '').length > 120) add('aviso', 'nome_longo', `"${rotulo.slice(0, 40)}…" tem mais de 120 caracteres`, rotulo);
    if (c.revisar && !revisado) add(qualidade, 'fora_do_formato', `"${rotulo}" veio de um critério fora do formato Dado/Quando/Então: revise o .feature`, rotulo);
    const n = normalizar(c.nome);
    if (nomes.has(n)) add('bloqueia', 'nome_duplicado', `Dois cenários com o nome "${rotulo}"`, rotulo);
    nomes.set(n, true);
    const assinatura = ps.map(normalizar).join('|');
    if (ps.length && passos.has(assinatura)) add('bloqueia', 'passos_duplicados', `"${rotulo}" repete os passos de "${passos.get(assinatura)}"`, rotulo);
    else passos.set(assinatura, rotulo);
  }

  if (novos.length > maxCasos) add('bloqueia', 'casos_demais', `${novos.length} casos novos de uma vez (limite ${maxCasos}, TEMIS_MAX_CASOS)`);

  if (avaliacao && !avaliacao.semCriterios) {
    if (avaliacao.pontos < notaMinima && !revisado) {
      add(qualidade, 'criterios_fracos', `Critérios com ${avaliacao.pontos}/100 (mínimo ${notaMinima}): ajuste a story ou revise o .feature`);
    } else if (avaliacao.vagos > 0) {
      add('aviso', 'criterios_vagos', `${avaliacao.vagos} critério(s) vago(s) na story`);
    }
  }

  const bloqueios = achados.filter(a => a.nivel === 'bloqueia');
  return { aprovado: bloqueios.length === 0, bloqueios, avisos: achados.filter(a => a.nivel === 'aviso'), hash: hashCenarios(novos), novos: novos.length };
}

// impressão digital do que vai ser gravado: mudou um passo, precisa aprovar de novo
export function hashCenarios(cenarios = []) {
  const base = cenarios.map(c => [normalizar(c.nome), ...(c.passos || []).map(normalizar)].join('\n')).join('\n--\n');
  return createHash('sha256').update(base).digest('hex').slice(0, 16);
}

export function revisaoMarkdown(story, revisao, { aprovacao = 'auto', dryRun = false } = {}) {
  const linhas = [
    `# Revisão da Têmis · ${story}`,
    '',
    `- Resultado: ${revisao.aprovado ? '✅ dentro das regras' : '⛔ bloqueado'}`,
    `- Casos novos para o Zephyr: ${revisao.novos}`,
    `- Impressão digital: \`${revisao.hash}\``,
  ];
  if (revisao.bloqueios.length) linhas.push('', '## O que impede a gravação', ...revisao.bloqueios.map(b => `- ${b.msg}`));
  if (revisao.avisos.length) linhas.push('', '## Avisos', ...revisao.avisos.map(a => `- ${a.msg}`));
  if (revisao.aprovado && aprovacao === 'humana' && !dryRun && revisao.novos > 0) {
    linhas.push('', '## Próximo passo', '', `Confira os cenários em \`saida/${story}/\` e aprove:`, '', '```', `npm run temis -- aprovar ${story}`, '```', '', 'Depois rode o Zeus de novo. Se os cenários mudarem, a aprovação perde a validade.');
  }
  return linhas.join('\n') + '\n';
}

// ------------------------------------------------------------------ erros (puro)
// categoria e o que fazer: a regra mora em core/erros.js (orientar), compartilhada com os comandos e o Argos
export const classificarErro = (erro, contexto) => orientar(erro, contexto);

// ------------------------------------------------------------------ antes de começar (puro)
// Confere o .env antes da etapa 1: falta de configuração não pode ser descoberta depois de criar casos e rodar build.
// O que falta para um executor (o global, EXECUTOR_…, ou o de uma camada, EXECUTOR_<CAMADA>_…)
function faltasDoExecutor(cfg, ex, jobJenkins, existe, p = 'EXECUTOR') {
  const faltas = [];
  const local = u => ehLocal(u);
  if (!['jenkins', 'github', 'local', 'junit'].includes(ex.tipo)) return [`${p}="${ex.tipo}" não existe (use jenkins, github, local ou junit)`];
  if (ex.tipo === 'jenkins') {
    if (!jobJenkins) faltas.push(`${p === 'EXECUTOR' ? 'JENKINS_JOB' : `${p}_JENKINS_JOB (ou JENKINS_JOB)`} vazio (job que roda os testes; npm run hefesto -- jobs lista os nomes)`);
    if (!local(cfg.jenkins?.url) && !cfg.dryRun && (!cfg.jenkins?.user || !cfg.jenkins?.token)) faltas.push('JENKINS_USER ou JENKINS_TOKEN vazio');
  }
  if (ex.tipo === 'github') {
    if (!/^[\w.-]+\/[\w.-]+$/.test(ex.github?.repo || '')) faltas.push(`${p}_GITHUB_REPO vazio ou inválido (dono/repositorio)`);
    if (!ex.github?.workflow) faltas.push(`${p}_GITHUB_WORKFLOW vazio (arquivo do workflow, ex.: testes.yml)`);
    if (!cfg.dryRun && !cfg.github?.token && !local(cfg.github?.api)) faltas.push('GITHUB_TOKEN vazio (disparar workflow exige token com Actions: Read and write)');
  }
  if (ex.tipo === 'local' && !ex.local?.comando) faltas.push(`${p}_LOCAL_COMANDO vazio (ex.: npx playwright test)`);
  if ((ex.tipo === 'local' || ex.tipo === 'junit') && !ex.junit) faltas.push(`${p}_JUNIT vazio (onde o executor grava o JUnit)`);
  if (ex.tipo === 'junit' && ex.junit && !existe(ex.junit.replace(/[\\/][^\\/]*[*?][^\\/]*$/, ''))) faltas.push(`${p}_JUNIT: ${ex.junit} não existe`);
  return faltas;
}

// camadas: quais conferir (nomes); sem a opção, todas. O Zeus confere as camadas depois do plano da Íris,
// só as escolhidas: falta de config numa camada que a story não usa não barra a story (ADR 0018).
// ate: até onde o fluxo vai (ADR 0026). Só cobra o que essa tarefa usa: "cenarios" e "casos" não executam
// (nada de Jenkins, GitHub ou comando local), e só "gravar" (ou "tudo") grava no ciclo do Zephyr.
export function conferirConfiguracao(cfg, { feature = null, existe = () => true, camadas = null, ate = 'gravar' } = {}) {
  const local = u => ehLocal(u);
  const faltas = [];
  const etapa = ['cenarios', 'casos', 'executar', 'gravar'].indexOf(ate === 'tudo' || !ate ? 'gravar' : ate);
  const executa = etapa < 0 || etapa >= 2;
  const grava = etapa < 0 || etapa >= 3;
  if (!executa) { /* sem execução: executor não importa */ } else if (cfg.camadas?.length) {
    for (const c of cfg.camadas.filter(x => !camadas || camadas.includes(x.nome))) {
      const p = `EXECUTOR_${c.nome.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
      faltas.push(...faltasDoExecutor({ ...cfg, jenkins: { ...cfg.jenkins, job: c.jenkinsJob } }, c, c.jenkinsJob, existe, p).map(f => `[${c.nome}] ${f}`));
    }
  } else {
    faltas.push(...faltasDoExecutor(cfg, cfg.executor || { tipo: 'jenkins' }, cfg.jenkins?.job, existe));
  }
  if (grava && !cfg.dryRun && !cfg.zephyr?.cycle && !cfg.zephyr?.cicloAuto) faltas.push('ZEPHYR_CYCLE vazio (ciclo onde os resultados são gravados, ou auto para ler do log do job)');
  if (!local(cfg.jira?.url)) {
    if (!cfg.jira?.token) faltas.push('JIRA_TOKEN vazio');
    if (cfg.jira?.auth === 'basic' && !cfg.jira?.user) faltas.push('JIRA_USER vazio (JIRA_AUTH=basic)');
  }
  if (cfg.zephyr?.separado && !local(cfg.zephyr.url) && executa) {
    if (!cfg.zephyr.token) faltas.push('ZEPHYR_TOKEN vazio (ZEPHYR_URL em outro endereço que o Jira)');
    if (cfg.zephyr.auth === 'basic' && !cfg.zephyr.user) faltas.push('ZEPHYR_USER vazio (ZEPHYR_AUTH=basic)');
  }
  faltas.push(...faltasDaIA(cfg));
  if (feature && !existe(feature)) faltas.push(`o arquivo ${feature} não existe`);
  return [...new Set(faltas)];
}

// IA ligada: provedor conhecido, URL e modelo quando não há padrão, e chave só onde ela é exigida (ADR 0022)
export function faltasDaIA(cfg) {
  if (!cfg.ia?.provider) return [];
  const nome = nomeDoProvedor(cfg.ia.provider);
  const p = PROVEDORES[nome];
  if (!p) return [`IA_PROVIDER=${cfg.ia.provider} desconhecido (use: ${Object.keys(PROVEDORES).join(', ')})`];
  const f = [];
  if (!cfg.ia.url && !p.url) f.push(`IA_URL vazio (IA_PROVIDER=${nome}: ${p.dica})`);
  if (!cfg.ia.modelo && !p.modelo) f.push(`IA_MODELO vazio (IA_PROVIDER=${nome}: ${p.dica})`);
  if (!cfg.ia.key && precisaDeChave(nome, cfg.ia.url || p.url)) f.push(`IA_API_KEY vazio (IA_PROVIDER=${nome})`);
  return f;
}

// faltas de uma camada só (depois do plano): [] = pronta para rodar
export function faltasDaCamada(cfg, camada, existe = () => true) {
  const p = `EXECUTOR_${camada.nome.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
  return faltasDoExecutor({ ...cfg, jenkins: { ...cfg.jenkins, job: camada.jenkinsJob } }, camada, camada.jenkinsJob, existe, p);
}

// ------------------------------------------------------------------ jobs em uso (ADR 0024)
// Com várias stories no mesmo processo, duas podem usar o mesmo job do Jenkins: a segunda espera na fila.
// Enquanto outra story ocupa o job, o prazo da etapa 4 é renovado em vez de virar alerta de atraso.
const JOBS_EM_USO = new Map(); // job → Set(story)
export const outrasNoJob = (mapa, jobs, story) => [...new Set(jobs.flatMap(j => [...(mapa.get(j) || [])]).filter(s => s !== story))];

// ------------------------------------------------------------------ prazos (puro)
export function mediana(nums) {
  const v = nums.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

// lenta = passou de fator × mediana das últimas execuções da mesma etapa (precisa de 3 ou mais)
export function avaliarDuracao(segundos, anteriores = [], fator = 3) {
  const ultimas = anteriores.slice(-10);
  if (ultimas.length < 3) return null;
  const med = mediana(ultimas);
  if (!med || segundos <= med * fator) return null;
  return { mediana: med, vezes: segundos / med };
}

export const formatarSegundos = s => (s < 60 ? `${s.toFixed(1).replace('.', ',')} s` : `${(s / 60).toFixed(1).replace('.', ',')} min`);

// ------------------------------------------------------------------ supervisão de um fluxo
export function criarTemis(cfg, story, { agora = () => Date.now(), saida = 'saida' } = {}) {
  const regras = cfg.temis || {};
  const pasta = regras.pasta || join(saida, 'temis');
  const log = logger('Têmis', cfg);
  let aberta = null;
  const tempos = [];

  function historico(etapa) {
    try {
      return readFileSync(join(pasta, 'tempos.jsonl'), 'utf8').split('\n').filter(Boolean)
        .map(l => { try { return JSON.parse(l); } catch { return null; } })
        .filter(x => x && x.etapa === etapa).map(x => x.s);
    } catch {
      return [];
    }
  }

  function fechar(ok = true) {
    if (!aberta) return;
    clearTimeout(aberta.timer);
    const s = (agora() - aberta.inicio) / 1000;
    const { n, agente } = aberta;
    aberta = null;
    tempos.push({ etapa: n, agente, s });
    if (!ok) return;
    const lenta = avaliarDuracao(s, historico(n), regras.fatorLento);
    if (lenta) {
      const msg = `Etapa ${n}/5 (${NOMES_ETAPA[n]}) levou ${formatarSegundos(s)}, ${lenta.vezes.toFixed(1).replace('.', ',')}x o normal (${formatarSegundos(lenta.mediana)})`;
      log(msg);
      emitir(cfg, { agente: 'Têmis', tipo: 'lenta', story, etapa: n, alvo: agente, segundos: s, mediana: lenta.mediana, msg });
    }
    try {
      mkdirSync(pasta, { recursive: true });
      appendFileSync(join(pasta, 'tempos.jsonl'), JSON.stringify({ ts: new Date(agora()).toISOString(), story, etapa: n, s: Math.round(s * 10) / 10 }) + '\n');
    } catch {
      // registro de tempo é acessório
    }
  }

  return {
    tempos,
    iniciarEtapa(n, agente) {
      fechar();
      const prazo = regras.prazos?.[n];
      aberta = { n, agente, inicio: agora(), timer: null, jobs: [] };
      const vigiar = (renovacoes = 0) => {
        aberta.timer = setTimeout(() => {
          const outras = outrasNoJob(JOBS_EM_USO, aberta?.jobs || [], story);
          if (outras.length && renovacoes < 5) {
            const msg = `Etapa ${n}/5: o job ${aberta.jobs.join(', ')} está ocupado por ${outras.join(', ')}; espera na fila não é atraso, o prazo conta de novo`;
            log(msg);
            emitir(cfg, { agente: 'Têmis', tipo: 'log', story, etapa: n, msg });
            return vigiar(renovacoes + 1);
          }
          const msg = `Etapa ${n}/5 (${NOMES_ETAPA[n]}) passou do prazo de ${formatarSegundos(prazo)}: ${agente} ainda trabalhando`;
          log(msg);
          emitir(cfg, { agente: 'Têmis', tipo: 'prazo', story, etapa: n, alvo: agente, prazo, msg });
        }, prazo * 1000);
        aberta.timer.unref?.();
      };
      if (prazo) vigiar();
    },
    // o Hefesto avisa qual job está usando; devolve a função que libera o job
    usarJob(job) {
      if (!job) return () => {};
      if (!JOBS_EM_USO.has(job)) JOBS_EM_USO.set(job, new Set());
      JOBS_EM_USO.get(job).add(story);
      if (aberta && !aberta.jobs.includes(job)) aberta.jobs.push(job);
      return () => { JOBS_EM_USO.get(job)?.delete(story); if (!JOBS_EM_USO.get(job)?.size) JOBS_EM_USO.delete(job); };
    },
    encerrar(ok = true) { fechar(ok); },

    // portão antes de gravar no Zephyr. Devolve { liberado, aguardando, revisao }
    async portao({ pastaStory, cenarios, novos, avaliacao, revisado }) {
      const revisao = revisarCenarios({ cenarios, novos, avaliacao, revisado, regras });
      const humana = regras.aprovacao === 'humana' && !cfg.dryRun && novos.length > 0;
      await mkdir(pastaStory, { recursive: true });
      await writeFile(join(pastaStory, 'revisao-temis.md'), revisaoMarkdown(story, revisao, { aprovacao: regras.aprovacao, dryRun: cfg.dryRun }));
      await writeFile(join(pastaStory, 'revisao-temis.json'), JSON.stringify({ story, ...revisao, ts: new Date(agora()).toISOString() }, null, 2));
      for (const a of revisao.avisos) log(`aviso: ${a.msg}`);
      if (!revisao.aprovado) {
        for (const b of revisao.bloqueios) log(`bloqueado: ${b.msg}`);
        emitir(cfg, { agente: 'Têmis', tipo: 'revisao', story, aprovado: false, bloqueios: revisao.bloqueios.length, avisos: revisao.avisos.length, msg: revisao.bloqueios[0].msg });
        return { liberado: false, aguardando: false, revisao };
      }
      if (humana) {
        const aprovacao = await lerJson(join(pastaStory, 'aprovacao-temis.json'));
        if (aprovacao?.hash !== revisao.hash) {
          const msg = aprovacao ? 'Os cenários mudaram depois da aprovação: aprove de novo' : `Aguardando aprovação: npm run temis -- aprovar ${story}`;
          log(`${msg} (detalhes em ${join(pastaStory, 'revisao-temis.md')})`);
          emitir(cfg, { agente: 'Têmis', tipo: 'aguardando_aprovacao', story, novos: novos.length, msg });
          return { liberado: false, aguardando: true, revisao };
        }
        log(`Aprovado por ${aprovacao.por} em ${aprovacao.em.slice(0, 16).replace('T', ' ')}: liberado para gravar`);
      }
      emitir(cfg, { agente: 'Têmis', tipo: 'revisao', story, aprovado: true, avisos: revisao.avisos.length, novos: novos.length, humana, msg: revisao.avisos[0]?.msg || '' });
      return { liberado: true, aguardando: false, revisao };
    },

    // erro que não se resolve sozinho: diz a categoria e o que fazer (3ª linha do erro) e registra
    escalar(erroEtapa) {
      fechar(false);
      const { categoria, acao } = orientar(erroEtapa, { etapa: erroEtapa.etapa, story, cfg });
      erroEtapa.orientacao = acao;
      erroEtapa.categoria = categoria;
      const msg = `${erroEtapa.agente}${erroEtapa.etapa ? ` na etapa ${erroEtapa.etapa}/5` : ''}: ${acao}`;
      emitir(cfg, { agente: 'Têmis', tipo: 'escalada', story, etapa: erroEtapa.etapa || null, alvo: erroEtapa.agente, categoria, ambiente: DE_AMBIENTE.has(categoria), acao, msg });
      try {
        mkdirSync(pasta, { recursive: true });
        appendFileSync(join(pasta, 'incidentes.md'),
          `- ${new Date(agora()).toISOString().slice(0, 16).replace('T', ' ')} · ${story} · ${erroEtapa.etapa ? `Etapa ${erroEtapa.etapa}/5` : 'Antes de começar'} · ${erroEtapa.agente} · **${categoria}**: ${erroEtapa.message} → ${acao}\n`);
      } catch {
        // registro é acessório
      }
      return { categoria, acao };
    },
  };
}

async function lerJson(arquivo) {
  try {
    return JSON.parse(await readFile(arquivo, 'utf8'));
  } catch {
    return null;
  }
}

// ------------------------------------------------------------------ aprovação pela pessoa (CLI)
export async function aprovar(story, { saida = 'saida', por = quemSou(), agora = () => Date.now() } = {}) {
  if (!ehChaveDeStory(story)) throw erroCom(`Têmis: "${String(story).slice(0, 60)}" não é uma chave de story`, 'configuracao', 'Ex.: npm run temis -- aprovar PROJ-101');
  const pastaStory = join(saida, story);
  const revisao = await lerJson(join(pastaStory, 'revisao-temis.json'));
  if (!revisao) throw erroCom(`Têmis: não há revisão da ${story}`, 'fluxo', `Rode antes: npm run zeus -- ${story}`);
  if (!revisao.aprovado) throw erroCom(`Têmis: a ${story} tem bloqueios e não pode ser aprovada`, 'dados', `Veja ${join(pastaStory, 'revisao-temis.md')}, corrija e rode o Zeus de novo.`);
  const registro = { story, hash: revisao.hash, novos: revisao.novos, por, em: new Date(agora()).toISOString() };
  await writeFile(join(pastaStory, 'aprovacao-temis.json'), JSON.stringify(registro, null, 2));
  return registro;
}

// npm run temis -- resolver STORY: a pessoa encerra o incidente que ficou aberto no painel (ADR 0024).
// Só registra: não fala com Jira nem Jenkins. O evento fecha a sala de incidente no painel.
export async function resolverIncidente(story, { saida = 'saida', por = quemSou(), nota = '', agora = () => Date.now() } = {}) {
  const registro = { story: story || null, por, nota, em: new Date(agora()).toISOString() };
  const pasta = join(saida, 'temis');
  await mkdir(pasta, { recursive: true });
  await writeFile(join(pasta, 'resolvidos.jsonl'), JSON.stringify(registro) + '\n', { flag: 'a' });
  return registro;
}

// ------------------------------------------------------------------ incidentes: quem decide é a Têmis (ADR 0028)
// Erro de ambiente (acesso, configuração, instabilidade, ou sem categoria) é do sistema: resolve quando
// QUALQUER story passa da etapa. Erro de dados ou do fluxo é da story: resolve quando ELA passa da etapa ou
// termina bem. Também resolvem: o Argos ver o job do incidente voltar a passar e `npm run temis -- resolver`.
export const DE_AMBIENTE = new Set(['acesso', 'configuracao', 'instabilidade']);
const ehDeAmbiente = categoria => !categoria || DE_AMBIENTE.has(categoria);

export function passouDaEtapa(e) {
  if (!e.story) return null;
  if (e.tipo === 'etapa' && e.etapa) return { story: e.story, etapa: e.etapa - 1 };
  // terminar só uma parte (--tarefas) conta até a etapa que essa parte cobre
  if (e.tipo === 'fluxo_fim' && !e.bloqueado) return { story: e.story, etapa: { cenarios: 2, casos: 3, executar: 4 }[e.parcial] || 5 };
  // o build passa da etapa 4 quando rodou de fato; `sucesso` diz se terminou SUCCESS (o que fecha o incidente de testes)
  if (e.tipo === 'build' && !(e.resultado === 'FAILURE' && !e.pass && !e.fail)) return { story: e.story, etapa: 4, job: e.job || null, sucesso: e.resultado === 'SUCCESS' };
  return null;
}

// build que não terminou verde (UNSTABLE, FAILURE, ABORTED) abre incidente de testes na etapa 4
export const BUILD_COM_INCIDENTE = new Set(['UNSTABLE', 'FAILURE', 'ABORTED']);
export const CATEGORIA_TESTES = 'testes';
// o incidente de testes fecha só com evidência: um build SUCCESS do mesmo job, ou a story terminar SUCCESS
function fechaIncidenteDeTestes(i, e, passo) {
  if (e.tipo === 'build') return passo.sucesso && i.story === passo.story && (!i.job || !passo.job || i.job === passo.job);
  if (e.tipo === 'fluxo_fim') return i.story === passo.story && e.buildResultado === 'SUCCESS';
  return false;
}

// Puro: dado o que está aberto e um evento, o que muda. Os eventos que a própria Têmis gera
// (com `incidente`) são ignorados, para não decidir em cima da própria decisão.
export function decidirIncidentes(abertos, e) {
  if (!e || e.incidente || e.tipo === 'incidente_aberto') return {};
  if (e.tipo === 'erro') {
    const story = e.story || null, etapa = e.etapa || null;
    return {
      abrir: { story, etapa, agente: e.agente || 'Zeus', categoria: e.categoria || '', ambiente: ehDeAmbiente(e.categoria), job: e.job || null, msg: e.msg || 'Erro', acao: e.acao || '' },
      // o mesmo erro de novo na mesma story e etapa substitui o anterior (não duplica)
      substituir: abertos.filter(i => i.story === story && i.etapa === etapa).map(i => i.id),
    };
  }
  if (e.tipo === 'build' && BUILD_COM_INCIDENTE.has(e.resultado)) {
    const story = e.story || null;
    const contagem = e.pass != null || e.fail != null ? ` (${e.pass ?? 0} ok · ${e.fail ?? 0} falha)` : '';
    return {
      abrir: { story, etapa: 4, agente: e.agente || 'Hefesto', categoria: CATEGORIA_TESTES, ambiente: false, job: e.job || null,
        msg: `${e.job || 'build'}${e.numero != null ? ` #${e.numero}` : ''} terminou ${e.resultado}${contagem}`,
        acao: e.resultado === 'UNSTABLE' ? 'Veja a triagem da Mnemósine: teste reprovado é defeito ou cenário a revisar.' : 'Abra o build no Jenkins: a execução não terminou.' },
      substituir: abertos.filter(i => i.story === story && i.etapa === 4 && i.categoria === CATEGORIA_TESTES && (!i.job || i.job === (e.job || null))).map(i => i.id),
    };
  }
  if (e.tipo === 'escalada') {
    const alvo = abertos.filter(i => !e.story || i.story === e.story).at(-1);
    return alvo ? { orientar: { id: alvo.id, acao: e.acao || '', categoria: e.categoria || '', ambiente: ehDeAmbiente(e.categoria) } } : {};
  }
  let fechar = [], via = '', por = null;
  const passo = passouDaEtapa(e);
  if (passo) {
    fechar = abertos.filter(i => (i.etapa || 0) <= passo.etapa && (i.categoria === CATEGORIA_TESTES ? fechaIncidenteDeTestes(i, e, passo) : i.ambiente || i.story === passo.story));
    via = `${passo.story} passou da etapa ${passo.etapa}`;
  } else if (e.tipo === 'alerta' && e.nivel === 'ok' && /pipeline_voltou/.test(e.categoria || '')) {
    const job = String(e.chave || '').replace(/^jenkins:/, '');
    fechar = abertos.filter(i => i.etapa === 4 && i.job && (job === i.job || (e.msg || '').includes(i.job)));
    via = 'o Argos viu o job voltar a passar';
  } else if (e.tipo === 'incidente_resolvido') {
    fechar = abertos.filter(i => !e.story || i.story === e.story);
    por = e.por || null;
    via = `resolvido por ${e.por || 'QA'}`;
  }
  return fechar.length ? { fechar: fechar.map(i => i.id), via, por } : {};
}

// Sem banco (BANCO=off) a Têmis lembra só neste processo.
export function incidentesEmMemoria(agora = () => new Date()) {
  const lista = [];
  let seq = 0;
  return {
    abrir: i => { const n = { ...i, id: ++seq, abertoEm: i.em || agora().toISOString(), resolvidoEm: null }; lista.push(n); return n; },
    abertos: () => lista.filter(i => !i.resolvidoEm),
    fechar: (ids, via, por = null) => ids.filter(id => { const i = lista.find(x => x.id === id && !x.resolvidoEm); if (i) Object.assign(i, { resolvidoEm: agora().toISOString(), via, por }); return !!i; }),
    orientar: ({ id, ...o }) => { const i = lista.find(x => x.id === id); if (i) Object.assign(i, o); },
  };
}

// Destino dos eventos (o CLI registra junto do banco): aplica a regra e publica a decisão
// como incidente_aberto / incidente_resolvido, que é o que o painel desenha.
export function criarVigiaDeIncidentes(cfg, loja = incidentesEmMemoria()) {
  return e => {
    const d = decidirIncidentes(loja.abertos(), e);
    if (d.abrir) {
      if (d.substituir.length) loja.fechar(d.substituir, 'substituído pelo mesmo erro de novo');
      const i = loja.abrir({ ...d.abrir, em: e.ts });
      emitir(cfg, { agente: 'Têmis', tipo: 'incidente_aberto', incidente: i.id, story: i.story, etapa: i.etapa, alvo: i.agente, categoria: i.categoria, ambiente: i.ambiente, job: i.job, erro: i.msg, acao: i.acao, abertoEm: i.abertoEm, msg: `Incidente aberto${i.story ? ` na ${i.story}` : ''}${i.etapa ? ` (etapa ${i.etapa}/5)` : ''}` });
    }
    if (d.orientar) {
      loja.orientar(d.orientar);
      emitir(cfg, { agente: 'Têmis', tipo: 'incidente_orientado', incidente: d.orientar.id, story: e.story || null, categoria: d.orientar.categoria, ambiente: d.orientar.ambiente, acao: d.orientar.acao, msg: d.orientar.acao });
    }
    if (d.fechar) {
      const antes = new Map(loja.abertos().map(i => [i.id, i]));
      for (const id of loja.fechar(d.fechar, d.via, d.por)) {
        const i = antes.get(id) || {};
        emitir(cfg, { agente: 'Têmis', tipo: 'incidente_resolvido', incidente: id, story: i.story ?? null, etapa: i.etapa ?? null, alvo: i.agente, via: d.via, por: d.por, msg: `Incidente ${i.story ? `da ${i.story} ` : ''}(etapa ${i.etapa || '?'}) resolvido: ${d.via}` });
      }
    }
  };
}

// quem aprova: TEMIS_APROVADO_POR vem da esteira (o Jenkinsfile passa quem clicou em "Aprovar");
// sem ela, o usuário do sistema que rodou o comando
function quemSou() {
  if (process.env.TEMIS_APROVADO_POR?.trim()) return process.env.TEMIS_APROVADO_POR.trim().slice(0, 80);
  try {
    return userInfo().username || 'qa';
  } catch {
    return 'qa';
  }
}

// ------------------------------------------------------------------ relatório do dia (puro)
// dia no fuso da máquina (os eventos guardam UTC): 23:30 em Fortaleza ainda é o mesmo dia
export const diaLocal = (ts, offsetMin = new Date().getTimezoneOffset()) => new Date(Date.parse(ts) - offsetMin * 60000).toISOString().slice(0, 10);

export function relatorioDoDia(eventos, dia, { offsetMin } = {}) {
  const doDia = eventos.filter(e => e.ts && diaLocal(e.ts, offsetMin) === dia);
  const stories = new Map();
  // várias stories podem rodar ao mesmo tempo (ADR 0024): o tempo de cada etapa é contado por story
  const tempos = {};
  const abertas = new Map(); // story → { n, ts }
  const fecharEtapa = (ts, story) => {
    const ini = abertas.get(story);
    if (ini) {
      (tempos[ini.n] ||= []).push((Date.parse(ts) - Date.parse(ini.ts)) / 1000);
      abertas.delete(story);
    }
  };
  const resolvidos = [];
  const cont = { tentativas: 0, prazos: 0, lentas: 0, escaladas: {}, bloqueiosTemis: 0, aguardando: 0 };
  let ultima = null; // eventos antigos, sem story: valem para a última story iniciada
  for (const e0 of doDia) {
    const e = e0.story || !ultima ? e0 : { ...e0, story: ultima };
    if (e.tipo === 'fluxo_inicio') { ultima = e.story; stories.set(e.story, { story: e.story, status: 'em andamento' }); }
    else if (e.tipo === 'etapa') { fecharEtapa(e.ts, e.story); abertas.set(e.story, { n: e.etapa, ts: e.ts }); }
    else if (e.tipo === 'fluxo_fim') {
      fecharEtapa(e.ts, e.story);
      const s = stories.get(e.story) || { story: e.story };
      const t = e.totais || {};
      s.status = e.bloqueado ? (s.status === 'aguardando aprovação' ? s.status : 'bloqueada') : t.fail ? `${t.pass ?? 0} ok · ${t.fail} falha` : `${t.pass ?? 0} ok`;
      stories.set(e.story, s);
    } else if (e.tipo === 'erro') {
      fecharEtapa(e.ts, e.story);
      if (stories.has(e.story)) stories.get(e.story).status = `erro na etapa ${e.etapa || '?'}`;
    } else if (e.tipo === 'incidente_resolvido' && !e.incidente) resolvidos.push(e); // só os pedidos da pessoa
    else if (e.tipo === 'tentativa') cont.tentativas++;
    else if (e.tipo === 'prazo') cont.prazos++;
    else if (e.tipo === 'lenta') cont.lentas++;
    else if (e.tipo === 'escalada') cont.escaladas[e.categoria] = (cont.escaladas[e.categoria] || 0) + 1;
    else if (e.tipo === 'revisao' && e.aprovado === false) cont.bloqueiosTemis++;
    else if (e.tipo === 'aguardando_aprovacao') { cont.aguardando++; if (stories.has(e.story)) stories.get(e.story).status = 'aguardando aprovação'; }
  }
  const medias = Object.entries(tempos).map(([n, v]) => ({ n: +n, s: v.reduce((a, b) => a + b, 0) / v.length }));
  const total = medias.reduce((a, b) => a + b.s, 0);
  const gargalo = medias.length > 1 ? medias.reduce((a, b) => (b.s > a.s ? b : a)) : null;
  const lista = [...stories.values()];
  const linhas = [
    `# Relatório da Têmis · ${dia}`,
    '',
    `- Stories: ${lista.length} (${lista.filter(s => /^\d+ ok$/.test(s.status)).length} sem falha, ${lista.filter(s => /falha/.test(s.status)).length} com falha, ${lista.filter(s => /^erro/.test(s.status)).length} com erro, ${lista.filter(s => /bloqueada|aguardando/.test(s.status)).length} paradas no portão)`,
    `- Gargalo do dia: ${gargalo ? `${NOMES_ETAPA[gargalo.n]} (${Math.round((gargalo.s / total) * 100)}% do tempo, média ${formatarSegundos(gargalo.s)})` : '—'}`,
    `- Novas tentativas: ${cont.tentativas} · prazos estourados: ${cont.prazos} · etapas lentas: ${cont.lentas}`,
    `- Escaladas: ${Object.entries(cont.escaladas).map(([k, v]) => `${k} ${v}`).join(', ') || 'nenhuma'}`,
  ];
  if (resolvidos.length) linhas.push(`- Incidentes resolvidos à mão: ${resolvidos.map(r => `${r.story || 'todos'} por ${r.por || 'QA'}`).join(', ')}`);
  if (lista.length) linhas.push('', '| Story | Situação |', '| --- | --- |', ...lista.map(s => `| ${s.story} | ${s.status} |`));
  if (medias.length) linhas.push('', '| Etapa | Tempo médio |', '| --- | --- |', ...medias.sort((a, b) => a.n - b.n).map(m => `| ${m.n}/5 ${NOMES_ETAPA[m.n]} | ${formatarSegundos(m.s)} |`));
  return { texto: linhas.join('\n') + '\n', stories: lista, gargalo, ...cont };
}

// ------------------------------------------------------------------ conexões (ADR 0019)
// npm run temis -- conexoes: um GET em cada sistema configurado, só leitura, com a causa e o que fazer.
// Os clientes vêm injetados (as integrações fazem o HTTP); nenhum valor de token aparece na saída.
export async function diagnosticarConexoes(cfg, { jira, jenkins, github, ia } = {}) {
  const linhas = [];
  async function testar(sistema, endereco, fn, descrever) {
    const t0 = Date.now();
    try {
      const r = await fn();
      linhas.push({ sistema, endereco, ok: true, detalhe: descrever(r), ms: Date.now() - t0 });
    } catch (e) {
      const { acao } = orientar(e, { cfg });
      linhas.push({ sistema, endereco, ok: false, detalhe: resumirErro(e), acao, ms: Date.now() - t0 });
    }
  }
  if (jira) {
    await testar('Jira', cfg.jira.url, () => jira.eu(), u => `token aceito: ${u?.displayName || u?.name || 'usuário'} (${cfg.jira.auth})`);
    if (ehJiraCloud(cfg.zephyr?.url || cfg.jira.url)) {
      // no Jira Cloud o Zephyr Scale não mora em /rest/atm/1.0 do site: o 404 dali só confundiria
      linhas.push({
        sistema: 'Zephyr', endereco: `${cfg.zephyr?.url || cfg.jira.url}${cfg.zephyr.api}`, ok: false, ms: null,
        detalhe: 'Jira Cloud: o Zephyr Scale Cloud é um app à parte, com outra API, e ainda não é suportado (só Server/Data Center)',
        acao: 'Ler a story, avaliar os critérios, gerar os cenários, o Cairós e os bugs da Mnemósine funcionam; criar casos e gravar resultados no Zephyr não. Para validar sem o Zephyr: --tarefas cenarios.',
      });
    } else {
      await testar('Zephyr', `${cfg.zephyr?.url || cfg.jira.url}${cfg.zephyr.api}`, () => jira.zephyrOk(cfg.zephyr.cycle),
        () => (cfg.zephyr.cycle ? `ciclo ${cfg.zephyr.cycle} acessível` : `API acessível (projeto ${cfg.jira.project})${cfg.zephyr.cicloAuto ? ' · ciclo lido do log do job (ZEPHYR_CYCLE=auto)' : ''}`));
    }
  }
  if (jenkins) {
    await testar('Jenkins', cfg.jenkins.url, () => jenkins.eu(), u => (u?.anonymous || u?.authenticated === false ? 'respondeu, mas como ANÔNIMO: confira JENKINS_USER e JENKINS_TOKEN' : `token aceito: ${u?.name || 'usuário'}`));
    await testar('Jenkins · jobs', cfg.jenkins.url, () => jenkins.listarJobs(), j => `${j.length} job(s) visível(is)${cfg.jenkins.job ? ` · JENKINS_JOB=${cfg.jenkins.job}` : ''}`);
  }
  if (github && cfg.github?.token) await testar('GitHub', cfg.github.api, () => github.eu(), u => `token aceito: ${u?.login || 'usuário'}`);
  // IA: só lista os modelos (não gera texto, não gasta tokens, não manda nada da story)
  if (ia?.erro) linhas.push({ sistema: 'IA', endereco: cfg.ia?.provider || '', ok: false, detalhe: resumirErro(ia.erro), acao: orientar(ia.erro, { cfg }).acao });
  else if (ia) {
    await testar(`IA · ${ia.provider}`, ia.url, () => ia.listarModelos(), ms => {
      if (!ms.length) return `respondeu · modelo ${ia.modelo}`;
      const tem = ms.some(m => m === ia.modelo || m.endsWith(`/${ia.modelo}`) || m.startsWith(`${ia.modelo}:`));
      return tem ? `chave aceita · modelo ${ia.modelo} disponível` : `chave aceita, mas o modelo ${ia.modelo} não está na lista (${ms.length} modelos): confira IA_MODELO`;
    });
    const l = linhas[linhas.length - 1];
    if (l.ok && /não está na lista/.test(l.detalhe)) Object.assign(l, { ok: false, acao: `Escolha um modelo da sua conta em IA_MODELO (${ia.nome}).` });
  }
  // anônimo no Jenkins conta como problema
  for (const l of linhas) if (l.ok && /ANÔNIMO/.test(l.detalhe)) Object.assign(l, { ok: false, acao: 'Gere um API token no seu usuário do Jenkins (Seu nome → Configurar/Security → API Token) e ponha em JENKINS_USER e JENKINS_TOKEN.' });
  return linhas;
}

export function conexoesTexto(linhas, ambiente = '') {
  const out = [`Conexões${ambiente ? ` · ambiente ${ambiente}` : ''} (só leitura)`, ''];
  for (const l of linhas) {
    out.push(`${l.ok ? '✓' : '✗'} ${l.sistema.padEnd(15)} ${l.endereco}`);
    out.push(`  ${l.detalhe}${l.ms != null ? ` · ${l.ms} ms` : ''}`);
    if (!l.ok && l.acao) out.push(`  → ${l.acao}`);
  }
  const falhas = linhas.filter(l => !l.ok).length;
  out.push('', falhas ? `${falhas} de ${linhas.length} com problema.` : `Tudo certo: ${linhas.length} conexão(ões).`);
  return out.join('\n');
}
