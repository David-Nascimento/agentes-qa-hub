// Integração com o GitHub Actions (API REST). Só leitura: lista as execuções dos workflows de um repositório.
//   GET /repos/{owner}/{repo}/actions/runs?per_page=N
// Token (GITHUB_TOKEN) é opcional para repositório público e obrigatório para privado.
// Para leitura basta um fine-grained token com "Actions: Read-only".
import { criarCliente } from '../core/http.js';

export function criarClienteGitHub(cfg) {
  const http = criarCliente('GitHub', cfg.github.api, { auth: 'bearer', token: cfg.github.token }, cfg);
  const cabecalhos = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'agentes-qa-hub' };

  async function execucoes(repo, n = 10) {
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`GitHub: repositório inválido "${repo}" (use dono/repositorio)`);
    const d = await http(`/repos/${repo}/actions/runs?per_page=${n}`, { headers: cabecalhos });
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

  return { execucoes };
}
