// GitHub Actions como executor do Hefesto: dispara um workflow, espera terminar e baixa o JUnit do artefato.
// Fica separado de github.js de propósito: aquele é só leitura (o Argos usa); este dispara execução.
//   POST /repos/{repo}/actions/workflows/{workflow}/dispatches        dispara (workflow precisa de "on: workflow_dispatch")
//   GET  /repos/{repo}/actions/workflows/{workflow}/runs?event=…      acha a execução que o disparo criou
//   GET  /repos/{repo}/actions/runs/{id}                              acompanha até terminar
//   GET  /repos/{repo}/actions/runs/{id}/artifacts                    lista os artefatos
//   GET  {archive_download_url}                                       baixa o ZIP (o GitHub redireciona para o storage)
// Token: fine-grained com "Actions: Read and write" no repositório dos testes.
import { LIMITES_ZIP } from '../core/zip.js';
import { criarCliente, sleep } from '../core/http.js';
import { erroCom } from '../core/erros.js';

const CABECALHOS = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'agentes-qa-hub' };

export function criarExecucaoGitHub(cfg, log = () => {}) {
  const http = criarCliente('GitHub', cfg.github.api, { auth: 'bearer', token: cfg.github.token }, cfg);
  const { repo, workflow, ref } = cfg.executor.github;
  const base = `/repos/${repo}/actions`;
  const wf = encodeURIComponent(workflow);

  const listar = () => http(`${base}/workflows/${wf}/runs?event=workflow_dispatch&branch=${encodeURIComponent(ref)}&per_page=20`, { headers: CABECALHOS });

  // O disparo não devolve o id da execução. Antes de disparar, guarda as que já existem;
  // depois, a nossa é a primeira que aparecer fora dessa lista (e criada depois do disparo).
  async function disparar(inputs = {}) {
    const antes = new Set(((await listar())?.workflow_runs || []).map(r => r.id));
    const desde = Date.now() - 5000; // folga para relógios diferentes
    await http(`${base}/workflows/${wf}/dispatches`, { method: 'POST', headers: CABECALHOS, body: { ref, ...(Object.keys(inputs).length ? { inputs } : {}) } });
    return { antes, desde };
  }

  async function acharExecucao({ antes, desde }) {
    const limite = Date.now() + Math.min(cfg.buildTimeoutMs, 180000);
    while (Date.now() < limite) {
      const d = await listar();
      const run = (d?.workflow_runs || []).filter(r => !antes.has(r.id) && Date.parse(r.created_at) >= desde).sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id)[0];
      if (run) return run;
      await sleep(cfg.pollMs);
    }
    throw erroCom(`GitHub: o disparo de ${workflow} não apareceu em ${repo}`, 'instabilidade', 'Veja a aba Actions do repositório: o workflow pode estar desativado ou com fila cheia.');
  }

  async function aguardarFim(id) {
    const limite = Date.now() + cfg.buildTimeoutMs;
    let avisado = false;
    for (;;) {
      const r = await http(`${base}/runs/${id}`, { headers: CABECALHOS });
      if (r.status === 'completed') return r;
      if (!avisado) { log(`${workflow} #${r.run_number} ${r.status === 'queued' ? 'na fila' : 'rodando'}…`); avisado = true; }
      if (Date.now() > limite) throw erroCom(`GitHub: ${workflow} #${r.run_number} não terminou em ${Math.round(cfg.buildTimeoutMs / 1000)} s`, 'instabilidade', `Veja a execução no GitHub (${r.html_url || 'aba Actions'}) ou aumente o BUILD_TIMEOUT_S. Nada foi gravado no ciclo.`);
      await sleep(cfg.pollMs);
    }
  }

  async function artefatos(id) {
    const d = await http(`${base}/runs/${id}/artifacts?per_page=50`, { headers: CABECALHOS });
    return (d?.artifacts || []).filter(a => !a.expired);
  }

  async function baixar(artefato) {
    // o GitHub diz o tamanho do ZIP antes: artefato acima do teto nem é baixado (ADR 0036)
    if (artefato.size_in_bytes > LIMITES_ZIP.total) throw Object.assign(new Error(`O artefato "${artefato.name}" tem ${Math.round(artefato.size_in_bytes / 1024 / 1024)} MB (o teto é ${Math.round(LIMITES_ZIP.total / 1024 / 1024)} MB)`), { categoria: 'dados', acao: 'Publique o JUnit num artefato só dele (actions/upload-artifact) e aponte o EXECUTOR_GITHUB_ARTEFATO para ele.' });
    const res = await http(artefato.archive_download_url, { headers: CABECALHOS, raw: true });
    return Buffer.from(await res.arrayBuffer());
  }

  return { disparar, acharExecucao, aguardarFim, artefatos, baixar };
}
