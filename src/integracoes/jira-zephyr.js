// Integração com o Jira e o Zephyr Scale (Server/Data Center, API ATM). Só chamadas HTTP, sem regra de negócio.
//
// Endpoints usados (confirme na documentação da sua versão do Zephyr Scale Server/DC):
//   GET  /rest/api/2/issue/{key}
//   POST {ZEPHYR_API}/testcase
//   POST {ZEPHYR_API}/testrun/{ciclo}/testcase/{caso}/testresult
//   GET  {ZEPHYR_API}/testrun/{ciclo}/testresults            (Argos: execuções do ciclo, com executionTime)
//   GET  {ZEPHYR_API}/testcase/{caso}                        (Mnemósine: bugs ligados ao caso, issueLinks)
//   GET  {ZEPHYR_API}/testcase/search?query=<TQL>             (Hermes, na retomada: o caso já existe?)
//   POST /rest/api/2/issue · POST /rest/api/2/issueLink      (Mnemósine: bug de falha nova, só com MNEMOSINE_BUGS=abrir)
//   GET  /rest/api/2/project/{projeto}/statuses               (Cairós: as colunas de teste do quadro)
//   GET  /rest/api/2/search?jql=…                            (Mnemósine: bugs abertos parecidos com o erro)
import { criarCliente } from '../core/http.js';

export const STATUS_ZEPHYR = { pass: 'Pass', fail: 'Fail', blocked: 'Blocked', skip: 'Not Executed' };

export function criarClienteJira(cfg) {
  const http = criarCliente('Jira', cfg.jira.url, cfg.jira, cfg);
  const api = cfg.zephyr.api;
  return {
    // diagnóstico (só leitura): o usuário dono do token e um GET no Zephyr
    eu: () => http('/rest/api/2/myself'),
    zephyrOk: ciclo => http(ciclo ? `${api}/testrun/${encodeURIComponent(ciclo)}/testresults` : `${api}/testcase/search?query=${encodeURIComponent(`projectKey = "${cfg.jira.project}"`)}&maxResults=1`),
    lerIssue: (key, extras = []) =>
      http(`/rest/api/2/issue/${encodeURIComponent(key)}?fields=${['summary', 'description', 'issuetype', 'status', ...extras].join(',')}`),
    // todos os campos com o nome de exibição de cada um (para descobrir o id de um campo próprio)
    lerCampos: key => http(`/rest/api/2/issue/${encodeURIComponent(key)}?expand=names`),
    criarCasoTeste: corpo => http(`${api}/testcase`, { method: 'POST', body: corpo }),
    // só leitura: busca de casos por TQL (retomada: o caso já foi criado antes da queda?)
    buscarCasos: (tql, max = 20) => http(`${api}/testcase/search?query=${encodeURIComponent(tql)}&maxResults=${max}`),
    // só leitura: tipos de issue do projeto e os status de cada um (Cairós: as colunas de teste)
    statusDoProjeto: projeto => http(`/rest/api/2/project/${encodeURIComponent(projeto)}/statuses`),
    // só leitura: busca por JQL (Mnemósine: bugs abertos parecidos com um erro)
    buscarIssues: (jql, campos = ['summary', 'status'], max = 10, inicio = 0) =>
      http(`/rest/api/2/search?jql=${encodeURIComponent(jql)}&fields=${campos.join(',')}&maxResults=${max}${inicio ? `&startAt=${inicio}` : ''}`),
    // escrita (Mnemósine, ADR 0030): abre o bug e liga à story
    criarIssue: campos => http('/rest/api/2/issue', { method: 'POST', body: { fields: campos } }),
    ligarIssues: (tipo, de, para) => http('/rest/api/2/issueLink', { method: 'POST', body: { type: { name: tipo }, inwardIssue: { key: de }, outwardIssue: { key: para } } }),
    // só leitura: o caso de teste com as issues ligadas (issueLinks)
    lerCasoTeste: caso => http(`${api}/testcase/${encodeURIComponent(caso)}`),
    gravarResultado: (ciclo, caso, corpo) =>
      http(`${api}/testrun/${encodeURIComponent(ciclo)}/testcase/${encodeURIComponent(caso)}/testresult`, {
        method: 'POST',
        body: corpo,
      }),
    // só leitura: resultados lançados no ciclo (caso, status, tempo de execução em ms, fim)
    resultadosDoCiclo: async ciclo => {
      const lista = await http(`${api}/testrun/${encodeURIComponent(ciclo)}/testresults`);
      return (Array.isArray(lista) ? lista : lista?.values || []).map(r => ({
        id: r.id,
        caso: r.testCaseKey,
        status: r.status,
        duracaoS: Math.round((r.executionTime || 0) / 100) / 10,
        fim: r.actualEndDate || r.executionDate || null,
      }));
    },
  };
}
