// Erro em três linhas (ADR 0013), só da etapa que falhou; as que deram certo já ficaram no log:
//   ✗ Etapa 4/5 · Hefesto · executar o job X no Jenkins     ← onde (ErroEtapa)
//     Jenkins: não encontrado (HTTP 404)                    ← o que aconteceu (resumirErro)
//     → O job "X" não existe: rode npm run hefesto -- jobs   ← o que fazer (orientar)

// Erro com o que fazer já decidido por quem o lançou (a regra de orientar respeita).
export const erroCom = (mensagem, categoria, acao) => Object.assign(new Error(mensagem), { categoria, acao });

// Linha 2 do erro: O QUE aconteceu. O que fazer fica na linha 3 (orientar), que conhece a etapa e a configuração.
const DICAS = {
  400: 'pedido recusado',
  401: 'login recusado',
  403: 'sem permissão para esta ação',
  404: 'não encontrado',
  409: 'conflito: o item já existe ou mudou no meio do caminho',
  422: 'pedido inválido',
  429: 'muitas requisições',
};

// detalhe útil que o servidor mandou ("Issue PROJ-999 não existe"), sem o caminho da requisição
function detalheDoCorpo(msg) {
  const corpo = (msg.match(/HTTP \d+ em [A-Z]+ \S+\s*([\s\S]*)$/) || [])[1] || '';
  if (!corpo) return '';
  try {
    const j = JSON.parse(corpo);
    return String(j.errorMessages?.[0] || j.message || Object.values(j.errors || {})[0] || '').trim();
  } catch {
    return /^\s*[{[]/.test(corpo) ? '' : corpo.replace(/\s+/g, ' ').trim(); // JSON cortado não ajuda
  }
}

export function resumirErro(e) {
  const msg = String(e?.message || e || 'erro desconhecido').split('\n')[0].trim();
  const status = e?.status;
  if (status && (DICAS[status] || status >= 500)) {
    const sistema = (msg.match(/^([\wÀ-ú]+):/) || [])[1];
    const dica = DICAS[status] || 'o servidor respondeu com erro';
    const detalhe = detalheDoCorpo(String(e?.message || '')).slice(0, 120);
    return `${sistema ? `${sistema}: ` : ''}${dica} (HTTP ${status})${detalhe ? ` · ${detalhe}` : ''}`;
  }
  return msg.length > 240 ? `${msg.slice(0, 237)}…` : msg;
}

export class ErroEtapa extends Error {
  constructor({ n, total = 5, agente, acao }, causa) {
    const resumo = resumirErro(causa);
    super(resumo);
    this.name = 'ErroEtapa';
    this.etapa = n;
    this.total = total;
    this.agente = agente;
    this.acao = acao;
    this.status = causa?.status;
    this.cause = causa;
  }

  // duas linhas para o terminal
  get texto() {
    const onde = this.etapa ? `Etapa ${this.etapa}/${this.total} · ${this.agente} · ${this.acao}` : `${this.agente} · ${this.acao}`;
    return `✗ ${onde}\n  ${this.message}${this.orientacao ? `\n  → ${this.orientacao}` : ''}`;
  }
}

// ------------------------------------------------------------------ o que fazer (linha 3), por sistema, etapa e configuração
const VAR_TOKEN = { Jira: 'JIRA_TOKEN', Jenkins: 'JENKINS_USER e o JENKINS_TOKEN', GitHub: 'GITHUB_TOKEN', IA: 'IA_API_KEY' };
const VAR_URL = { Jira: 'JIRA_URL', Jenkins: 'JENKINS_URL', GitHub: 'GITHUB_API', IA: 'IA_URL' };

export function sistemaDoErro(e) {
  return (String(e?.message || '').match(/^(Jira|Jenkins|GitHub|IA|Hermes|Hefesto|Zeus|Atena|Têmis|Argos)\b/) || [])[1] || '';
}

// categoria: acesso | configuracao | dados | instabilidade | fluxo
export function orientar(e, { etapa, story, cfg = {} } = {}) {
  const base = e?.name === 'ErroEtapa' && e.cause ? e.cause : e; // o erro original guarda método, tentativas e URL
  if (base?.categoria) return { categoria: base.categoria, acao: base.acao };
  const s = e?.status ?? base?.status;
  const msg = `${base?.message || ''} ${e?.message || ''}`;
  const sistema = sistemaDoErro(base) || sistemaDoErro(e);
  const escrita = /em (POST|PUT|DELETE) /.test(msg) || base?.escrita;
  const tentativas = base?.tentativas;
  if (s === 401) return { categoria: 'acesso', acao: `Renove o ${VAR_TOKEN[sistema] || 'token'} no .env (pode ter vencido) e rode de novo.` };
  if (s === 403) {
    if (sistema === 'GitHub' && /rate limit/i.test(msg)) return { categoria: 'instabilidade', acao: 'Limite de consultas do GitHub: defina um GITHUB_TOKEN (5.000/h) ou aumente o ARGOS_INTERVALO_MIN.' };
    const permissao = { Jira: 'o perfil no projeto (criar casos e executar testes no Zephyr)', Jenkins: `Job/Read e Job/Build no job ${cfg.jenkins?.job || ''}`.trim(), GitHub: etapa === 4 ? 'Actions: Read and write no repositório dos testes' : 'Actions: Read-only no token fine-grained' }[sistema];
    return { categoria: 'acesso', acao: `O token não tem permissão${permissao ? `: peça ${permissao}` : ''}.` };
  }
  if (s === 404) {
    const porEtapa = {
      1: `A story ${story || ''} não existe ou o token não a enxerga: confira a chave e o JIRA_URL.`,
      3: 'Projeto ou API do Zephyr não encontrados: confira JIRA_PROJECT e ZEPHYR_API_PATH.',
      4: cfg.executor?.tipo === 'github'
        ? `O workflow "${cfg.executor.github.workflow}" não existe em ${cfg.executor.github.repo} ou o token não o enxerga: confira ${cfg.executor.prefixo || 'EXECUTOR'}_GITHUB_REPO e ${cfg.executor.prefixo || 'EXECUTOR'}_GITHUB_WORKFLOW (nome do arquivo .yml).`
        : `O job "${cfg.jenkins?.job || ''}" não existe: rode npm run hefesto -- jobs e ajuste o ${cfg.executor?.prefixo ? `${cfg.executor.prefixo}_JENKINS_JOB` : 'JENKINS_JOB'}.`,
      5: `O ciclo "${cfg.zephyr?.cycle || ''}" não existe: confira o ZEPHYR_CYCLE.`,
    };
    return { categoria: 'configuracao', acao: porEtapa[etapa] || `Confira o nome e o ${VAR_URL[sistema] || 'endereço'} no .env.` };
  }
  if (s === 422 && sistema === 'GitHub') return { categoria: 'configuracao', acao: 'O GitHub recusou o disparo: o workflow precisa de "on: workflow_dispatch", a branch do EXECUTOR_GITHUB_REF precisa existir e cada --param precisa ser um input declarado.' };
  if (s === 400 || s === 409) {
    return { categoria: 'dados', acao: etapa === 3 ? 'O Zephyr recusou o caso: veja o detalhe acima (campo obrigatório no projeto?).' : 'Veja o detalhe acima: o sistema recusou os dados enviados.' };
  }
  if (s === 429 || s >= 500) {
    if (escrita) return { categoria: 'instabilidade', acao: `${sistema || 'O sistema'} falhou numa gravação, que não foi repetida para não duplicar: confira no sistema se ela aconteceu antes de rodar de novo.` };
    return { categoria: 'instabilidade', acao: `${sistema || 'O sistema'} está instável${tentativas > 1 ? ` (tentei ${tentativas} vezes)` : ''}: tente em alguns minutos; se continuar, acione o time responsável.` };
  }
  const rede = base?.falhaRede || e?.falhaRede;
  if (rede === 'certificado') return { categoria: 'acesso', acao: `O certificado de ${sistema || 'o sistema'} é de uma CA interna: no terminal, antes de rodar, $env:NODE_EXTRA_CA_CERTS="C:\\caminho\\ca-da-empresa.pem" (peça o .pem à infra). Nunca use NODE_TLS_REJECT_UNAUTHORIZED=0.` };
  if (rede === 'endereco') return { categoria: 'configuracao', acao: `O endereço não existe para esta rede: confira o ${VAR_URL[sistema] || 'endereço'} no .env e se a VPN está ligada.` };
  if (rede === 'tempo' || rede === 'proxy') {
    if (!/\/\/(localhost|127\.0\.0\.1)/.test(msg)) return { categoria: 'instabilidade', acao: `Sem resposta de ${sistema || 'o sistema'}: na rede da empresa costuma ser o proxy. No terminal: $env:NODE_USE_ENV_PROXY="1" e $env:HTTPS_PROXY="http://proxy:porta" (Node 24+), com a VPN ligada.` };
  }
  if (/sem conexão/.test(msg)) {
    if (/\/\/(localhost|127\.0\.0\.1):8089\b/.test(msg)) return { categoria: 'instabilidade', acao: 'Suba o mock: deixe "npm run mock" aberto em outro terminal e rode de novo.' };
    const local = msg.match(/\/\/(?:localhost|127\.0\.0\.1)(?::(\d+))?/);
    if (local) return { categoria: 'instabilidade', acao: `Nada respondeu em localhost${local[1] ? `:${local[1]}` : ''}: ligue o ${sistema || 'serviço'} local ou confira a porta no ${VAR_URL[sistema] || 'endereço'} do .env (o mock usa a 8089).` };
    return { categoria: 'instabilidade', acao: `Confira o ${VAR_URL[sistema] || 'endereço'} no .env, a VPN e o proxy; se estiver tudo certo, o sistema pode estar fora.` };
  }
  return { categoria: 'fluxo', acao: 'Rode de novo com DEBUG=1 para ver os detalhes.' };
}
