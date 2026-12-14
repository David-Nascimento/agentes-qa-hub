// Integração com o Jira e o Zephyr Scale (Server/Data Center, API ATM). Só chamadas HTTP, sem regra de negócio.
//
// Endpoints usados (confirme na documentação da sua versão do Zephyr Scale Server/DC):
//   GET  /rest/api/2/issue/{key}
//   POST {ZEPHYR_API}/testcase
//   POST {ZEPHYR_API}/testrun/{ciclo}/testcase/{caso}/testresult
//   GET  {ZEPHYR_API}/testrun/{ciclo}/testresults            (Argos: execuções do ciclo, com executionTime)
//   GET · PUT {ZEPHYR_API}/testrun/{ciclo}                     (Eudoro: liga o ciclo à story; o PUT exige projectKey e name)
//   GET  {ZEPHYR_API}/testcase/{caso}                        (Mnemósine: bugs ligados ao caso, issueLinks)
//   GET  {ZEPHYR_API}/testcase/search?query=<TQL>             (Hermes, na retomada: o caso já existe?)
//   POST /rest/api/2/issue · POST /rest/api/2/issueLink      (Mnemósine: bug de falha nova, só com MNEMOSINE_BUGS=abrir)
//   GET  /rest/api/2/project/{projeto}/statuses               (Cairós: as colunas de teste do quadro)
//   GET  /rest/api/2/search?jql=…                            (Mnemósine e Cairós; Server/Data Center)
//   GET  /rest/api/2/search/jql?jql=…&nextPageToken=…         (o mesmo no Jira Cloud: a rota antiga responde 410)
import { ehJiraCloud } from '../core/config.js';
import { criarCliente } from '../core/http.js';

export const STATUS_ZEPHYR = { pass: 'Pass', fail: 'Fail', blocked: 'Blocked', skip: 'Not Executed' };

// cloud: Jira Cloud (site .atlassian.net) ou Server/Data Center; dá para forçar nos testes contra o mock
export function criarClienteJira(cfg, { cloud = ehJiraCloud(cfg.jira.url) } = {}) {
  const http = criarCliente('Jira', cfg.jira.url, cfg.jira, cfg);
  const api = cfg.zephyr.api;
  // o Zephyr no mesmo servidor do Jira (Server/DC) ou noutro endereço, com as credenciais dele (ZEPHYR_URL)
  const zhttp = cfg.zephyr?.separado ? criarCliente('Zephyr', cfg.zephyr.url, cfg.zephyr, cfg) : http;
  return {
    // diagnóstico (só leitura): o usuário dono do token e um GET no Zephyr
    eu: () => http('/rest/api/2/myself'),
    zephyrOk: ciclo => zhttp(ciclo ? `${api}/testrun/${encodeURIComponent(ciclo)}/testresults` : `${api}/testcase/search?query=${encodeURIComponent(`projectKey = "${cfg.jira.project}"`)}&maxResults=1`),
    lerIssue: (key, extras = []) =>
      http(`/rest/api/2/issue/${encodeURIComponent(key)}?fields=${['summary', 'description', 'issuetype', 'status', ...extras].join(',')}`),
    // todos os campos com o nome de exibição de cada um (para descobrir o id de um campo próprio)
    lerCampos: key => http(`/rest/api/2/issue/${encodeURIComponent(key)}?expand=names`),
    criarCasoTeste: corpo => zhttp(`${api}/testcase`, { method: 'POST', body: corpo }),
    // só leitura: busca de casos por TQL (retomada: o caso já foi criado antes da queda?)
    buscarCasos: (tql, max = 20) => zhttp(`${api}/testcase/search?query=${encodeURIComponent(tql)}&maxResults=${max}`),
    // só leitura: tipos de issue do projeto e os status de cada um (Cairós: as colunas de teste)
    statusDoProjeto: projeto => http(`/rest/api/2/project/${encodeURIComponent(projeto)}/statuses`),
    // só leitura: busca por JQL (Mnemósine: bugs abertos parecidos com um erro)
    // pagina: o startAt (Server/DC) ou o nextPageToken (Cloud) da página anterior. A resposta sempre traz
    // "proxima": o que passar na próxima chamada, ou null quando acabou.
    buscarIssues: async (jql, campos = ['summary', 'status'], max = 10, pagina = null) => {
      const base = `jql=${encodeURIComponent(jql)}&fields=${campos.join(',')}&maxResults=${max}`;
      if (cloud) {
        // Jira Cloud: /rest/api/2/search foi removida (HTTP 410); a busca nova pagina por token, sem total
        const d = await http(`/rest/api/2/search/jql?${base}${pagina ? `&nextPageToken=${encodeURIComponent(pagina)}` : ''}`);
        const issues = d?.issues || [];
        return { ...d, issues, proxima: !d?.isLast && d?.nextPageToken && d.nextPageToken !== pagina && issues.length ? d.nextPageToken : null };
      }
      const inicio = Number(pagina) || 0;
      const d = await http(`/rest/api/2/search?${base}${inicio ? `&startAt=${inicio}` : ''}`);
      const issues = d?.issues || [];
      const fim = inicio + issues.length;
      return { ...d, issues, proxima: issues.length && fim < (d?.total ?? 0) ? fim : null };
    },
    // escrita (Mnemósine, ADR 0030): abre o bug e liga à story
    criarIssue: campos => http('/rest/api/2/issue', { method: 'POST', body: { fields: campos } }),
    ligarIssues: (tipo, de, para) => http('/rest/api/2/issueLink', { method: 'POST', body: { type: { name: tipo }, inwardIssue: { key: de }, outwardIssue: { key: para } } }),
    // só leitura: o caso de teste com as issues ligadas (issueLinks)
    lerCasoTeste: caso => zhttp(`${api}/testcase/${encodeURIComponent(caso)}`),
    gravarResultado: (ciclo, caso, corpo) =>
      zhttp(`${api}/testrun/${encodeURIComponent(ciclo)}/testcase/${encodeURIComponent(caso)}/testresult`, {
        method: 'POST',
        body: corpo,
      }),
    // o ciclo (testrun): só leitura, e o PUT que liga o ciclo à story
    lerCiclo: ciclo => zhttp(`${api}/testrun/${encodeURIComponent(ciclo)}`),
    atualizarCiclo: (ciclo, corpo) => zhttp(`${api}/testrun/${encodeURIComponent(ciclo)}`, { method: 'PUT', body: corpo }),
    // só leitura: resultados lançados no ciclo (caso, status, tempo de execução em ms, fim)
    resultadosDoCiclo: async ciclo => {
      const lista = await zhttp(`${api}/testrun/${encodeURIComponent(ciclo)}/testresults`);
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
