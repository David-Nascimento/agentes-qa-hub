// Integração com o Jira e o Zephyr Scale (Server/Data Center, API ATM). Só chamadas HTTP, sem regra de negócio.
//
// Endpoints usados (confirme na documentação da sua versão do Zephyr Scale Server/DC):
//   GET  /rest/api/2/issue/{key}
//   POST {ZEPHYR_API}/testcase
//   POST {ZEPHYR_API}/testrun/{ciclo}/testcase/{caso}/testresult
import { criarCliente } from '../core/http.js';

export const STATUS_ZEPHYR = { pass: 'Pass', fail: 'Fail', blocked: 'Blocked', skip: 'Not Executed' };

export function criarClienteJira(cfg) {
  const http = criarCliente('Jira', cfg.jira.url, cfg.jira, cfg);
  const api = cfg.zephyr.api;
  return {
    lerIssue: (key, extras = []) =>
      http(`/rest/api/2/issue/${encodeURIComponent(key)}?fields=${['summary', 'description', 'issuetype', 'status', ...extras].join(',')}`),
    // todos os campos com o nome de exibição de cada um (para descobrir o id de um campo próprio)
    lerCampos: key => http(`/rest/api/2/issue/${encodeURIComponent(key)}?expand=names`),
    criarCasoTeste: corpo => http(`${api}/testcase`, { method: 'POST', body: corpo }),
    gravarResultado: (ciclo, caso, corpo) =>
      http(`${api}/testrun/${encodeURIComponent(ciclo)}/testcase/${encodeURIComponent(caso)}/testresult`, {
        method: 'POST',
        body: corpo,
      }),
  };
}
