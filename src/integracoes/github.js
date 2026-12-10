// Integração com o GitHub Actions (API REST). Só leitura: lista as execuções dos workflows de um repositório.
//   GET /repos/{owner}/{repo}                          branch padrão
//   GET /repos/{owner}/{repo}/actions/runs?branch=B   execuções (sem PRs)
//   GET /repos/{owner}/{repo}/actions/runs/{id}/jobs  job e passo que falharam
// Token (GITHUB_TOKEN) é opcional para repositório público e obrigatório para privado.
// Para leitura basta um fine-grained token com "Actions: Read-only".
import { criarCliente } from '../core/http.js';
import { erroCom } from '../core/erros.js';

export function criarClienteGitHub(cfg) {
  const http = criarCliente('GitHub', cfg.github.api, { auth: 'bearer', token: cfg.github.token }, cfg);
  const cabecalhos = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'agentes-qa-hub' };

  const validar = repo => {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw erroCom(`GitHub: repositório inválido "${repo}"`, 'configuracao', 'Use dono/repositorio em ARGOS_GITHUB_REPOS (ex.: David-Nascimento/agentes-qa-hub).');
  };

  // branch padrão do repositório (main, master…): é a que o Argos acompanha quando ARGOS_GITHUB_BRANCH está vazio
  async function branchPadrao(repo) {
    validar(repo);
    const d = await http(`/repos/${repo}`, { headers: cabecalhos });
    return d?.default_branch || 'main';
  }

  // branch vazia ou "*" = todas; PRs ficam de fora (falha em PR é do autor, não da pipeline principal)
  async function execucoes(repo, n = 10, { branch = '' } = {}) {
    validar(repo);
    const filtro = branch && branch !== '*' ? `&branch=${encodeURIComponent(branch)}` : '';
    const d = await http(`/repos/${repo}/actions/runs?per_page=${n}&exclude_pull_requests=true${filtro}`, { headers: cabecalhos });
    return (d?.workflow_runs || []).map(r => {
      const inicio = r.run_started_at || r.created_at || null;
      const concluido = r.status === 'completed';
      return {
        id: r.id,
        workflow: r.name || r.display_title || 'workflow',
        numero: r.run_number,
        branch: r.head_branch || '',
        evento: r.event || '',
        rodando: !concluido,
        resultado: concluido ? (r.conclusion || 'unknown') : r.status,
        duracaoS: concluido && inicio && r.updated_at ? Math.max(0, Math.round((Date.parse(r.updated_at) - Date.parse(inicio)) / 100) / 10) : 0,
        inicio,
        url: r.html_url || '',
      };
    });
  }

  // por que uma execução falhou: o job e o passo (ex.: job "test" falhou no passo "npm test")
  async function falhaDaExecucao(repo, id) {
    validar(repo);
    const d = await http(`/repos/${repo}/actions/runs/${id}/jobs?per_page=30`, { headers: cabecalhos });
    const job = (d?.jobs || []).find(j => j.conclusion === 'failure' || j.conclusion === 'timed_out');
    if (!job) return '';
    const passo = (job.steps || []).find(st => st.conclusion === 'failure' || st.conclusion === 'timed_out');
    return `job "${job.name}" falhou${passo ? ` no passo "${passo.name}"` : ''}${job.conclusion === 'timed_out' ? ' (tempo esgotado)' : ''}`;
  }

  // diagnóstico (só leitura): o dono do token
  const eu = () => http('/user');
  return { execucoes, branchPadrao, falhaDaExecucao, eu };
}
