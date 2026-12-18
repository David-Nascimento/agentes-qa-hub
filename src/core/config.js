// Configuração lida do ambiente (.env). Nenhum segredo fica no código.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ehCredencialDoProjeto, lerNomesDeVariaveis } from './ambiente-filho.js';

const env = process.env;

const url = v => (v || '').replace(/\/$/, '');

// chave de story do Jira (PROJ-101). Vira nome de pasta em saida/: nada de "../" nem separador de caminho.
export const CHAVE_DE_STORY = /^[A-Z][A-Z0-9_]*-\d+$/;
export const ehChaveDeStory = k => typeof k === 'string' && CHAVE_DE_STORY.test(k);

// Jira Cloud (site .atlassian.net): autenticação basic (e-mail + token) e o Zephyr Scale é um app à parte,
// com outra API (ainda não suportada: só o Zephyr Scale Server/Data Center)
export const ehJiraCloud = url => /^https:\/\/[^/]+\.atlassian\.net(?:\/|$)/i.test(String(url || ''));
// listas aceitam vírgula ou ponto e vírgula: "a, b" e "a;b" dão o mesmo
const lista = v => String(v || '').split(/[,;]/).map(s => s.trim()).filter(Boolean);
const num = (v, d) => (Number.isFinite(+v) && v !== '' && v != null ? +v : d);

// ---------------------------------------------------------------- ambientes (ADR 0019)
// O .env é a base; .env.<ambiente> (ex.: .env.empresa, .env.local) sobrescreve só o que muda naquele ambiente.
// Escolha com --ambiente empresa ou AMBIENTE=empresa. Puro: quem lê o arquivo é a CLI.
// Os arquivos ficam em infra/env/ (ADR 0038). Na raiz ainda são lidos, com aviso, até alguém mover.
export const PASTA_ENV = 'infra/env';

// Raiz do agentes-qa-hub, de onde quer que o comando rode (o binário agentes-qa chamado de dentro de um
// projeto de automação). fileURLToPath, e não URL.pathname: no Windows o pathname vem como /E:/…
export const RAIZ_DO_HUB = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
// eventos.jsonl e agentes.db ficam sempre na saida/ do hub: o painel acompanha os agentes mesmo quando o
// comando roda em outro projeto. Os arquivos da story (saida/<STORY>/) ficam no projeto onde se rodou.
export const saidaDoHub = (...partes) => join(RAIZ_DO_HUB, 'saida', ...partes);

// Puro: qual .env o CLI carrega (sem passar por cima do que já veio do npm run ou do ambiente).
// 1. infra/env/.env da pasta atual; 2. .env na raiz da pasta atual (antigo, com aviso);
// 3. fora do hub e sem nenhum dos dois: o infra/env/.env do próprio hub.
export function envParaCarregar({ existe, cwd = process.cwd(), raiz = RAIZ_DO_HUB }) {
  const local = join(cwd, PASTA_ENV, '.env'), legado = join(cwd, '.env'), doHub = join(raiz, PASTA_ENV, '.env');
  if (existe(local)) return { arquivo: local, legadoTambem: existe(legado) };
  if (existe(legado)) return { arquivo: legado, legado: true };
  if (resolve(cwd) !== resolve(raiz) && existe(doHub)) return { arquivo: doHub, doHub: true };
  return null;
}
export function lerArquivoEnv(texto = '') {
  const vars = {};
  for (const bruta of String(texto).replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = bruta.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!m) continue;
    let v = m[2].trim();
    if (/^(['"]).*\1$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');
    vars[m[1]] = v;
  }
  return vars;
}

export const nomeDoAmbiente = n => String(n || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');

// aplica .env.<ambiente> por cima do ambiente atual; devolve as chaves trocadas (nunca os valores)
export function aplicarAmbiente(nome, { env: alvo = env, ler }) {
  const amb = nomeDoAmbiente(nome);
  if (!amb) return { ambiente: '', arquivo: null, chaves: [] };
  const novo = `${PASTA_ENV}/.env.${amb}`;
  const antigo = `.env.${amb}`;
  let arquivo = novo;
  let texto = ler(novo);
  if (texto == null && (texto = ler(antigo)) != null) arquivo = antigo; // ainda na raiz: vale, com aviso de mover
  if (texto == null) {
    throw Object.assign(new Error(`o ambiente "${amb}" não tem arquivo ${novo}`), {
      categoria: 'configuracao',
      acao: `Crie ${novo} só com as variáveis que mudam nesse ambiente (veja docs/guias/ambientes.md), ou rode sem --ambiente.`,
    });
  }
  const vars = lerArquivoEnv(texto);
  Object.assign(alvo, vars, { AMBIENTE: amb });
  return { ambiente: amb, arquivo, chaves: Object.keys(vars), ...(arquivo === antigo ? { mover: `${antigo} → ${novo}` } : {}) };
}

export function carregarConfig(e = env) {
  const cfg = {
    ambiente: nomeDoAmbiente(e.AMBIENTE),
    jira: {
      url: url(e.JIRA_URL) || 'http://localhost:8089',
      auth: e.JIRA_AUTH === 'basic' ? 'basic' : 'bearer',
      user: e.JIRA_USER || '',
      token: e.JIRA_TOKEN || '',
      project: e.JIRA_PROJECT || 'PROJ',
      // campo próprio com os critérios de aceite (ex.: customfield_10500). Vazio = seção "Critérios de aceite" da descrição
      campoCriterios: (e.JIRA_CAMPO_CRITERIOS || '').trim(),
    },
    // ZEPHYR_URL: o Zephyr em outro endereço que o do Jira (ex.: Jira Cloud de testes + Zephyr do mock).
    // Vazio = o mesmo servidor e as mesmas credenciais do Jira, como no Jira Server/Data Center.
    zephyr: {
      api: e.ZEPHYR_API_PATH || '/rest/atm/1.0',
      // ZEPHYR_CYCLE=auto: o próprio job cria o ciclo e imprime "[TEST_CYCLE] [CHAVE]" no console;
      // o Hefesto lê a chave do log do build e o Hermes grava nesse ciclo
      cycle: /^auto$/i.test((e.ZEPHYR_CYCLE || '').trim()) ? '' : (e.ZEPHYR_CYCLE || '').trim(),
      cicloAuto: /^auto$/i.test((e.ZEPHYR_CYCLE || '').trim()),
      // ligar o ciclo à story (issueKey do ciclo) quando todos os builds terminam SUCCESS
      vincularCiclo: e.ZEPHYR_VINCULAR_CICLO !== 'false',
      // campos próprios obrigatórios do caso de teste: "Automatizado=true;Plataforma=Web"
      camposProprios: lerCamposProprios(e.ZEPHYR_CUSTOM_FIELDS),
      separado: !!url(e.ZEPHYR_URL),
      url: url(e.ZEPHYR_URL) || url(e.JIRA_URL) || 'http://localhost:8089',
      auth: url(e.ZEPHYR_URL) ? (e.ZEPHYR_AUTH === 'basic' ? 'basic' : 'bearer') : e.JIRA_AUTH === 'basic' ? 'basic' : 'bearer',
      user: url(e.ZEPHYR_URL) ? e.ZEPHYR_USER || '' : e.JIRA_USER || '',
      token: url(e.ZEPHYR_URL) ? e.ZEPHYR_TOKEN || '' : e.JIRA_TOKEN || '',
    },
    // antes de criar cada caso, o Hermes procura no Zephyr um igual da mesma story (ADR 0033): rodar de novo não duplica
    hermes: { conferirAntes: e.HERMES_CONFERIR !== 'false' },
    jenkins: {
      url: url(e.JENKINS_URL) || 'http://localhost:8089',
      user: e.JENKINS_USER || '',
      token: e.JENKINS_TOKEN || '',
      // um job fixo, um modelo com {componente} (ex.: Projetos/{componente}/main) ou "auto" (procura pelo componente da story)
      job: (e.JENKINS_JOB || '').trim(),
      // exceções do componente → job: auten=Projetos/auten/main;gacc-gcli=Projetos/gacc/gcli
      jobsComponentes: lerParams(e.JENKINS_JOBS_COMPONENTES),
      // branch preferida quando o componente é multibranch (a primeira que existir)
      branches: lista(e.JENKINS_BRANCH).length ? lista(e.JENKINS_BRANCH) : ['main', 'master', 'develop'],
      // Parâmetros padrão do job, ex.: AMBIENTE=des;TAGS=@smoke;THREADS=2 (o --param da linha de comando vence)
      params: lerParams(e.JENKINS_PARAMS),
      // parâmetros sim/não que o npm run zeus pergunta no terminal antes de disparar (ex.: SalvarEvidencias)
      perguntar: lista(e.JENKINS_PERGUNTAR),
    },
    // perguntas no terminal antes de criar casos e de disparar o job (só com terminal interativo e fora do CI)
    perguntar: e.PERGUNTAR !== 'false',
    // GitHub Actions (leitura): token opcional para repositório público, obrigatório para privado
    github: {
      api: url(e.GITHUB_API) || 'https://api.github.com',
      token: e.GITHUB_TOKEN || '',
    },
    // Onde o Hefesto roda os testes: jenkins (padrão) | github (Actions) | local (comando na máquina) | junit (só lê o arquivo)
    executor: {
      tipo: (e.EXECUTOR || 'jenkins').trim().toLowerCase(),
      github: {
        repo: (e.EXECUTOR_GITHUB_REPO || '').trim(),
        workflow: (e.EXECUTOR_GITHUB_WORKFLOW || '').trim(),
        ref: (e.EXECUTOR_GITHUB_REF || 'main').trim(),
        artefato: (e.EXECUTOR_GITHUB_ARTEFATO || '').trim(), // vazio = o que tiver "junit", "test" ou "result" no nome
      },
      local: { comando: (e.EXECUTOR_LOCAL_COMANDO || '').trim(), pasta: e.EXECUTOR_LOCAL_PASTA || '.', variaveis: variaveisDoFilho(e.EXECUTOR_LOCAL_VARIAVEIS, 'EXECUTOR_LOCAL_VARIAVEIS') },
      junit: (e.EXECUTOR_JUNIT || '').trim(), // arquivo .xml, pasta (lê todos os .xml) ou pasta/*.xml
    },
    // Camadas (ADR 0016): a mesma story testada em API, web e app, cada uma no seu executor.
    // CAMADAS=api,web,app e, para cada uma, EXECUTOR_<CAMADA>=jenkins|github|local|junit e EXECUTOR_<CAMADA>_… (veja lerCamada)
    // Sem CAMADAS, valem as declaradas no próprio .env: EXECUTOR_WEB=… cria a camada web (ADR 0018)
    camadas: (lista(e.CAMADAS).length ? lista(e.CAMADAS) : camadasDeclaradas(e)).map(nome => lerCamada(e, nome)),
    // Íris: escolhe as camadas de cada story pelos sinais dela (componente, label, campo, tags) — ADR 0018
    iris: {
      campo: (e.IRIS_CAMPO || '').trim(), // id de um campo próprio do Jira com a camada (ex.: customfield_10050)
      semSinal: e.IRIS_SEM_SINAL === 'nenhuma' ? 'nenhuma' : 'todas',
      paralelo: e.IRIS_PARALELO === 'true',
    },
    // Argos: monitor contínuo, só leitura. Listas separadas por vírgula.
    argos: {
      intervaloMin: Math.max(1, num(e.ARGOS_INTERVALO_MIN, 5)),
      // vazio com JENKINS_URL definido = todos os jobs (* descobre os jobs a cada rodada, inclusive os novos e os de pastas)
      jobs: lista(e.ARGOS_JENKINS_JOBS).length ? lista(e.ARGOS_JENKINS_JOBS) : (e.JENKINS_URL ? ['*'] : lista(e.JENKINS_JOB)),
      // enquanto um build roda, a próxima rodada vem mais cedo (s): dá para acompanhar a execução
      intervaloRodandoS: Math.max(5, num(e.ARGOS_INTERVALO_RODANDO_S, 15)),
      repos: lista(e.ARGOS_GITHUB_REPOS),
      ciclos: lista(e.ARGOS_CICLOS).length ? lista(e.ARGOS_CICLOS) : lista(e.ZEPHYR_CYCLE).filter(c => !/^auto$/i.test(c)),
      builds: Math.min(50, Math.max(3, num(e.ARGOS_BUILDS, 10))),
      fatorLento: Math.max(1.1, num(e.ARGOS_FATOR_LENTO, 1.5)),
      pasta: e.ARGOS_PASTA || 'saida/argos',
      // branch do GitHub acompanhada: vazio = a padrão de cada repositório; * = todas (PRs ficam sempre de fora)
      branch: (e.ARGOS_GITHUB_BRANCH || '').trim(),
    },
    // Zeus: quantas stories rodam ao mesmo tempo em `npm run zeus -- A B C` (ADR 0024)
    // Jano: pasta do registro de agentes de fora (ADR 0025)
    // no terminal vale registro/; numa config montada à mão (testes) só com REGISTRO_PASTA explícito
    registro: { pasta: e.REGISTRO_PASTA ?? (e === env ? 'registro' : '') },
    zeus: { paralelo: Math.max(1, Math.min(8, num(e.ZEUS_PARALELO, 1))) },
    // IA da Atena: desligada por padrão (IA_PROVIDER vazio = cenários por regras)
    ia: {
      provider: (e.IA_PROVIDER || '').trim().toLowerCase(),
      key: e.IA_API_KEY || '',
      modelo: e.IA_MODELO || '',
      url: url(e.IA_URL),
      max: num(e.IA_MAX_CENARIOS, 12),
    },
    // Mnemósine: memória dos testes. Busca no Jira bugs abertos parecidos com cada erro novo (só leitura).
    mnemosine: {
      buscaJira: e.MNEMOSINE_BUSCA_JIRA !== 'false',
      maxBuscas: Math.max(0, num(e.MNEMOSINE_MAX_BUSCAS, 3)),
      limite: Math.min(1, Math.max(0.3, num(e.MNEMOSINE_SEMELHANCA, 0.6))),
      // bug para falha nova ou recorrente sem bug (ADR 0030): off (padrão) · propor (rascunho) · abrir (cria no Jira)
      bugs: ['off', 'propor', 'abrir'].includes(e.MNEMOSINE_BUGS) ? e.MNEMOSINE_BUGS : 'off',
      bugTipo: e.MNEMOSINE_BUG_TIPO || 'Bug',
      bugLigacao: e.MNEMOSINE_BUG_LIGACAO || 'Relates',
      maxBugs: Math.max(0, num(e.MNEMOSINE_MAX_BUGS, 3)),
    },
    // Têmis: supervisora. Prazos por etapa (s), nova tentativa segura e portão de revisão antes de gravar.
    temis: {
      tentativas: Math.min(6, Math.max(1, num(e.TEMIS_TENTATIVAS, 3))),
      prazos: { ...PRAZOS_PADRAO, ...lerPrazos(e.TEMIS_PRAZOS) },
      fatorLento: Math.max(1.5, num(e.TEMIS_FATOR_LENTO, 3)),
      notaMinima: Math.min(100, Math.max(0, num(e.TEMIS_NOTA_MINIMA, 40))),
      maxCasos: Math.max(1, num(e.TEMIS_MAX_CASOS, 25)),
      // humana = só grava no Zephyr depois de "npm run temis -- aprovar <STORY>". Padrão: humana fora da máquina local.
      aprovacao: ['auto', 'humana'].includes(e.TEMIS_APROVACAO) ? e.TEMIS_APROVACAO : (ehLocal(url(e.JIRA_URL) || 'http://localhost:8089') ? 'auto' : 'humana'),
      // bloquear = critérios fracos e cenário fora do formato impedem a gravação; avisar = só avisam. Padrão: bloquear fora da máquina local.
      rigor: ['bloquear', 'avisar'].includes(e.TEMIS_RIGOR) ? e.TEMIS_RIGOR : (ehLocal(url(e.JIRA_URL) || 'http://localhost:8089') ? 'avisar' : 'bloquear'),
      pasta: e.TEMIS_PASTA || '', // vazio = <saida>/temis
      silenciosa: e.TEMIS_SILENCIOSA === 'true',
    },
    // true = o Zeus para antes de criar casos se algum critério de aceite estiver vago
    bloquearVagos: e.ATENA_BLOQUEAR_VAGOS === 'true',
    // arquivo de eventos para o painel; o CLI liga (saida/eventos.jsonl), os testes deixam desligado
    eventos: { arquivo: e.EVENTOS_ARQUIVO || '' },
    // ADR 0042: teste aprovado em menos que isso (ms) não é evidência de que chegou ao serviço; 0 desliga
    // ADR 0043: JUnit pronto (EXECUTOR=junit) mais velho que isso (horas) é de outra execução; 0 desliga
    evidencia: { tempoMinimoMs: Math.max(0, num(e.EVIDENCIA_TEMPO_MINIMO_MS, 5)), idadeMaximaH: Math.max(0, num(e.EVIDENCIA_IDADE_MAXIMA_H, 24)) },
    // banco do escritório (ADR 0026): o CLI liga (saida/agentes.db); os testes, só com BANCO_ARQUIVO
    banco: { arquivo: e.BANCO_ARQUIVO || '' },
    // Cairós: stories que caem nas colunas de teste do Jira entram sozinhas na fila (ADR 0032)
    // Talos (ADR 0037): o que mudou entre a execução e a base. Lento = fator × o tempo da base e acima do mínimo.
    talos: {
      noFluxo: e.TALOS_NO_FLUXO !== 'false',
      fatorLento: num(e.TALOS_FATOR_LENTO, 2),
      minimoS: num(e.TALOS_MINIMO_S, 1),
    },
    quadro: {
      ligado: e.QUADRO_VIGIAR === 'true',
      colunasPronto: lista(e.QUADRO_COLUNAS_PRONTO),
      colunasEmTeste: lista(e.QUADRO_COLUNAS_EM_TESTE),
      tarefasPronto: e.QUADRO_TAREFAS_PRONTO || 'cenarios',
      tarefasEmTeste: e.QUADRO_TAREFAS_EM_TESTE || 'tudo',
      tipos: lista(e.QUADRO_TIPOS),
      jql: e.QUADRO_JQL || '',
      intervaloS: Math.max(15, num(e.QUADRO_INTERVALO_S, 60)),
      primeira: e.QUADRO_PRIMEIRA === 'enfileirar' ? 'enfileirar' : 'registrar',
    },
    // Eco: avisos fora do terminal (ADR 0031). Os endereços e a senha são segredos: só no .env.
    avisos: {
      canais: lista(e.AVISOS_CANAIS).map(c => c.toLowerCase()),
      eventos: lista(e.AVISOS_EVENTOS).map(c => c.toLowerCase()),
      silencioMin: Math.max(0, num(e.AVISOS_SILENCIO_MIN, 30)),
      emDryRun: e.AVISOS_EM_DRY_RUN === 'true',
      teams: e.TEAMS_WEBHOOK_URL || '',
      webhook: e.AVISOS_WEBHOOK_URL || '',
      email: { host: e.SMTP_HOST || '', porta: num(e.SMTP_PORTA, 587), usuario: e.SMTP_USUARIO || '', senha: e.SMTP_SENHA || '', de: e.AVISOS_EMAIL_DE || '', para: lista(e.AVISOS_EMAIL_PARA) },
    },
    escritorio: { diasEventos: num(e.ESCRITORIO_DIAS_EVENTOS, 30) },
    dryRun: e.DRY_RUN === 'true',
    buildTimeoutMs: num(e.BUILD_TIMEOUT_S, 900) * 1000,
    pollMs: num(e.POLL_MS, 2000),
  };
  exigirHttps('JIRA_URL', cfg.jira.url);
  if (cfg.zephyr.separado) exigirHttps('ZEPHYR_URL', cfg.zephyr.url);
  exigirHttps('JENKINS_URL', cfg.jenkins.url);
  if (cfg.ia.url) exigirHttps('IA_URL', cfg.ia.url);
  exigirHttps('GITHUB_API', cfg.github.api);
  return cfg;
}

// EXECUTOR_LOCAL_VARIAVEIS=BASE_URL,CYPRESS_*: o que o comando local recebe além do mínimo do sistema (ADR 0036).
// As credenciais do projeto nunca passam, nem declaradas: declarar uma é erro, para ninguém achar que passou.
function variaveisDoFilho(texto, nome) {
  const { nomes, invalidos } = lerNomesDeVariaveis(texto);
  const proibidos = nomes.filter(ehCredencialDoProjeto);
  if (invalidos.length || proibidos.length) {
    const motivo = invalidos.length ? `nome inválido: ${invalidos.join(', ')}` : `${proibidos.join(', ')} é credencial do projeto e não vai para o comando local`;
    throw Object.assign(new Error(`${nome}: ${motivo}`), { categoria: 'configuracao', acao: `Liste no ${nome} só nomes de variáveis (ou prefixos com *) que os seus testes usam, sem os tokens do Jira, Jenkins, GitHub e IA.` });
  }
  return nomes;
}

// Uma camada: EXECUTOR_WEB=github, EXECUTOR_WEB_GITHUB_REPO=…, EXECUTOR_APP_LOCAL_COMANDO=…, EXECUTOR_API_JENKINS_JOB=…
export function lerCamada(e, nomeBruto) {
  const nome = nomeBruto.toLowerCase();
  const P = `EXECUTOR_${nome.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`;
  const v = sufixo => (e[`${P}_${sufixo}`] || '').trim();
  return {
    nome,
    tipo: (e[P] || 'jenkins').trim().toLowerCase(),
    jenkinsJob: v('JENKINS_JOB') || (e.JENKINS_JOB || '').trim(),
    github: { repo: v('GITHUB_REPO'), workflow: v('GITHUB_WORKFLOW'), ref: v('GITHUB_REF') || 'main', artefato: v('GITHUB_ARTEFATO') },
    local: { comando: v('LOCAL_COMANDO'), pasta: v('LOCAL_PASTA') || '.', variaveis: variaveisDoFilho(v('LOCAL_VARIAVEIS') || e.EXECUTOR_LOCAL_VARIAVEIS, `${P}_LOCAL_VARIAVEIS`) },
    junit: v('JUNIT'),
    quando: lerRegras(v('QUANDO')), // vazio = o nome da camada em qualquer sinal da story
  };
}

// EXECUTOR_WEB, EXECUTOR_APP… (os nomes que não são do executor único) viram camadas:
// api, web e app primeiro, depois as outras em ordem alfabética (CAMADAS fixa outra ordem)
const DO_EXECUTOR = ['JUNIT', 'GITHUB', 'LOCAL', 'JENKINS'];
const ORDEM_CAMADAS = ['api', 'web', 'app', 'mobile'];
const posicao = n => (ORDEM_CAMADAS.includes(n) ? ORDEM_CAMADAS.indexOf(n) : ORDEM_CAMADAS.length);
export function camadasDeclaradas(e) {
  return Object.keys(e)
    .map(k => k.match(/^EXECUTOR_([A-Z0-9]+)$/)?.[1])
    .filter(n => n && !DO_EXECUTOR.includes(n) && String(e[`EXECUTOR_${n}`] || '').trim())
    .map(n => n.toLowerCase())
    .sort((a, b) => posicao(a) - posicao(b) || a.localeCompare(b));
}

// prazo de cada etapa, em segundos: 1 story, 2 critérios, 3 casos, 4 build, 5 gravar
export const PRAZOS_PADRAO = { 1: 60, 2: 120, 3: 180, 4: 1200, 5: 300 };
// "4=1800;5=600" → { 4: 1800, 5: 600 }
export function lerPrazos(texto = '') {
  const prazos = {};
  for (const par of String(texto).split(/[;,]/)) {
    const [n, s] = par.split('=').map(x => x?.trim());
    if (/^[1-5]$/.test(n || '') && Number(s) > 0) prazos[n] = Number(s);
  }
  return prazos;
}

// a própria máquina (mock, stack local, Docker): aqui HTTP sem TLS é aceito e a Têmis relaxa os padrões
const LOCAIS = ['localhost', '127.0.0.1', '::1', '[::1]', 'host.docker.internal'];
export function ehLocal(valor) {
  try {
    return LOCAIS.includes(new URL(valor).hostname);
  } catch {
    return false;
  }
}

// "Automatizado=true;Plataforma=Web" ou com vírgula entre os pares → { Automatizado: true, Plataforma: 'Web' }.
// A vírgula só separa quando vem antes de outro "nome=": um valor com vírgula fica inteiro. true/false viram booleano.
export function lerCamposProprios(texto = '') {
  const campos = {};
  for (const par of String(texto).split(/;|,(?=\s*[^=,;]+=)/)) {
    const i = par.indexOf('=');
    if (i <= 0) continue;
    const v = par.slice(i + 1).trim();
    campos[par.slice(0, i).trim()] = /^(true|false)$/i.test(v) ? v.toLowerCase() === 'true' : v;
  }
  return campos;
}

// "A=1;B=x y" → { A: '1', B: 'x y' }. Separador ; porque as tags do Karate podem ter vírgula.
export function lerParams(texto = '') {
  const params = {};
  for (const par of String(texto).split(';')) {
    const i = par.indexOf('=');
    if (i > 0) params[par.slice(0, i).trim()] = par.slice(i + 1).trim();
  }
  return params;
}

// Token só trafega em HTTPS, exceto para a própria máquina (mock e stack local).
export function exigirHttps(nome, valor) {
  const u = new URL(valor);
  if (u.protocol !== 'https:' && !ehLocal(valor)) {
    throw Object.assign(new Error(`${nome} precisa ser https:// fora da máquina local (recebido: ${u.origin})`), { categoria: 'configuracao', acao: `Troque o ${nome} no .env para https://: o token nunca trafega sem criptografia.` });
  }
}

// Valores que nunca podem aparecer em log ou relatório.
export const segredos = cfg => [cfg.jira?.token, cfg.zephyr?.token, cfg.jenkins?.token, cfg.ia?.key, cfg.github?.token, cfg.avisos?.teams, cfg.avisos?.webhook, cfg.avisos?.email?.senha].filter(s => s && s.length >= 4);

export function mascarar(texto, cfg) {
  let t = String(texto);
  for (const s of segredos(cfg)) t = t.split(s).join('***');
  return t;
}

// Regras de camada (Íris, ADR 0018)
export const normalizar = t => String(t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const palavrasDe = t => normalizar(t).split(/[^a-z0-9@]+/).filter(Boolean);

// "componente:App Mobile,label:mobile" → [{ tipo, valor }]; sem tipo = vale para qualquer sinal
export function lerRegras(texto = '') {
  return String(texto).split(/[,;]/).map(x => x.trim()).filter(Boolean).map(x => {
    const m = x.match(/^(componente|label|campo|tag)\s*:\s*(.+)$/i);
    return m ? { tipo: m[1].toLowerCase(), valor: normalizar(m[2]) } : { tipo: '*', valor: normalizar(x) };
  });
}


