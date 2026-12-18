#!/usr/bin/env node
// Mock local do Jira + Zephyr Scale (Server/DC, API ATM) + Jenkins, sem dependências.
// Serve para testar os agentes sem tocar em nada real.
//
//   npm run mock                       → http://localhost:8089
//   MOCK_PORTA=9000 npm run mock
//   MOCK_FALHAR=bloque npm run mock    → cenários cujo nome contém o texto falham no "Jenkins" (padrão: bloque)
//   MOCK_FALHAR= npm run mock          → todos passam
//   MOCK_HISTORICO=false npm run mock  → sem builds, execuções e resultados de exemplo (o Argos começa vazio)
//
// GET  /__estado  mostra tudo o que os agentes criaram · POST /__reset limpa.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { criarZip } from '../src/core/zip.js';

// Stories de exemplo em mock/dados/stories.json (description em linhas, para facilitar a leitura e a edição)
const STORIES = Object.fromEntries(
  Object.entries(JSON.parse(readFileSync(new URL('./dados/stories.json', import.meta.url), 'utf8'))).map(([k, v]) => [
    k,
    { ...v, description: Array.isArray(v.description) ? v.description.join('\n') : v.description },
  ])
);

// Resposta de IA previsível: um cenário positivo por critério do pedido + um negativo extra.
function respostaIA(pedido, modo) {
  const criterios = [...pedido.matchAll(/^(\d+)\. (.+)$/gm)].map(m => ({ n: +m[1], texto: m[2].trim() }));
  const cenarios = criterios
    .filter(c => !(modo === 'parcial' && c.n === 2))
    .map(c => {
      const m = c.texto.match(/^dad[oa]s?\s+(.+?),\s*quando\s+(.+?),\s*ent[ãa]o\s+(.+)$/i);
      const [dado, quando, entao] = m ? m.slice(1) : ['o contexto da story', c.texto.toLowerCase(), 'o comportamento esperado acontece'];
      return {
        criterio: c.n,
        tipo: 'positivo',
        nome: entao.charAt(0).toUpperCase() + entao.slice(1, 70),
        passos: [`Dado ${dado}`, `Quando ${quando}`, `Então ${entao}`],
      };
    });
  cenarios.push({
    criterio: 0,
    tipo: 'negativo',
    nome: 'Requisição sem autenticação é recusada',
    passos: ['Dado um usuário não autenticado', 'Quando acessar a funcionalidade', 'Então o acesso é negado'],
  });
  return { cenarios };
}

// "bloque=PROJ-88;cupom=PROJ-90,PROJ-91" → { bloque: ['PROJ-88'], cupom: ['PROJ-90', 'PROJ-91'] }
function lerBugs(texto = '') {
  const bugs = {};
  for (const par of String(texto || '').split(';')) {
    const [trecho, chaves] = par.split('=');
    if (trecho?.trim() && chaves) bugs[trecho.trim()] = chaves.split(',').map(k => k.trim()).filter(Boolean);
  }
  return bugs;
}

export function criarMock({
  falhar = process.env.MOCK_FALHAR ?? 'bloque',
  rapido = process.env.MOCK_RAPIDO || '', // trecho do nome: esse caso "passa" em 1 ms, como a chamada que nem chega ao serviço
  exigirCrumb = process.env.MOCK_CRUMB === 'true', // imita o Jenkins com login por senha (CSRF ligado)
  ia = process.env.MOCK_IA || 'ok', // ok | parcial (deixa o critério 2 sem cenário) | quebrado (resposta sem JSON)
  // bugs ligados aos casos (triagem): { bloque: ['PROJ-88'] } = caso com "bloque" no nome tem o PROJ-88 ligado
  bugs = lerBugs(process.env.MOCK_BUGS),
  // falhas passageiras para testar a Têmis: { 'GET /rest/api/2/issue': 2 } = as 2 primeiras respostas viram 503
  instavel = {},
  historico = false, // true = builds, execuções do GitHub e resultados do Zephyr de exemplo (para o Argos ter o que mostrar)
} = {}) {
  let estado;
  const reset = () => {
    estado = { casos: [], resultados: [], fila: [], builds: [], ia: [], issues: [], colunas: {}, ciclos: {}, escritas: 0, seq: { caso: 0, fila: 0, build: 0, resultado: 0 } };
    if (historico) semearHistorico(estado);
  };
  reset();

  const json = (res, status, corpo, headers = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
    res.end(corpo === undefined ? '' : JSON.stringify(corpo));
  };
  const lerCorpo = req =>
    new Promise(ok => {
      let d = '';
      req.on('data', c => (d += c));
      req.on('end', () => {
        try {
          ok(d ? JSON.parse(d) : {});
        } catch {
          ok({});
        }
      });
    });

  // /job/a/job/b/12/api/json → { job: 'a/b', resto: ['12','api','json'] }
  const lerJob = partes => {
    const nomes = [];
    let i = 0;
    while (partes[i] === 'job' && partes[i + 1]) {
      nomes.push(decodeURIComponent(partes[i + 1]));
      i += 2;
    }
    return { job: nomes.join('/'), resto: partes.slice(i) };
  };

  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const p = url.pathname;
    const base = `http://${req.headers.host}`;

    if (p === '/__estado') return json(res, 200, estado);
    if (p === '/__reset' && req.method === 'POST') return reset(), json(res, 204);
    // só do mock: arrasta a story para outra coluna do quadro (para testar o Cairós)
    if (p === '/__mover' && req.method === 'POST') { const b = await lerCorpo(req); estado.colunas[b.story] = b.status; return json(res, 200, { story: b.story, status: b.status }); }
    for (const [rota, vezes] of Object.entries(instavel)) {
      const [metodo, prefixo] = rota.split(' ');
      const chave = `instavel:${rota}`;
      if (req.method === metodo && p.startsWith(prefixo) && (estado[chave] || 0) < vezes) {
        estado[chave] = (estado[chave] || 0) + 1;
        return json(res, 503, { message: 'Serviço indisponível (mock instável)' });
      }
    }
    if (req.method !== 'GET') estado.escritas++; // o Argos é só leitura: os testes conferem que isto não muda

    // ---------------- GitHub Actions (público: token opcional) ----------------
    // ---------------- GitHub Actions como executor (dispara workflow, acompanha, baixa o JUnit) ----------------
    let gh = p.match(/^\/repos\/([\w.-]+)\/([\w.-]+)\/actions\/workflows\/([^/]+)\/dispatches$/);
    if (gh && req.method === 'POST') {
      const wf = decodeURIComponent(gh[3]);
      if (/^nao-existe/.test(wf)) return json(res, 404, { message: 'Not Found' });
      if (/^sem-dispatch/.test(wf)) return json(res, 422, { message: "Workflow does not have 'workflow_dispatch' trigger" });
      const b = await lerCorpo(req);
      const agora = new Date().toISOString();
      const casos = estado.casos.map(c => {
        const falha = falhar && c.name.toLowerCase().includes(falhar.toLowerCase());
        return { nome: `Login › ${c.key} ${c.name}`, falha, tempo: +(0.4 + (c.name.length % 7) / 10).toFixed(2) };
      });
      const numero = (estado.github || []).filter(r => r.path === `.github/workflows/${wf}`).length + 1;
      (estado.github ||= []).unshift({
        id: 900000 + ++estado.seq.fila, name: `Testes (${wf})`, path: `.github/workflows/${wf}`, run_number: numero, head_branch: b.ref || 'main',
        event: 'workflow_dispatch', status: 'queued', conclusion: null, created_at: agora, run_started_at: agora, updated_at: agora,
        leituras: 0, inputs: b.inputs || {}, casos,
      });
      res.writeHead(204);
      return res.end();
    }
    gh = p.match(/^\/repos\/([\w.-]+)\/([\w.-]+)\/actions\/workflows\/([^/]+)\/runs$/);
    if (gh && req.method === 'GET') {
      const wf = decodeURIComponent(gh[3]);
      const evento = url.searchParams.get('event');
      const branch = url.searchParams.get('branch');
      const runs = (estado.github || []).filter(r => r.path === `.github/workflows/${wf}` && (!evento || r.event === evento) && (!branch || r.head_branch === branch));
      return json(res, 200, { total_count: runs.length, workflow_runs: runs.map(({ casos, leituras, inputs, ...r }) => ({ ...r, html_url: `https://github.com/${gh[1]}/${gh[2]}/actions/runs/${r.id}` })) });
    }
    gh = p.match(/^\/repos\/([\w.-]+)\/([\w.-]+)\/actions\/runs\/(\d+)$/);
    if (gh && req.method === 'GET') {
      const run = (estado.github || []).find(r => r.id === +gh[3]);
      if (!run) return json(res, 404, { message: 'Not Found' });
      // fila → rodando → concluído, como no GitHub
      if (run.casos && run.status !== 'completed') {
        run.leituras++;
        if (run.leituras >= 3) {
          Object.assign(run, { status: 'completed', conclusion: run.casos.some(c => c.falha) ? 'failure' : 'success', updated_at: new Date(Date.parse(run.run_started_at) + 95000).toISOString() });
        } else if (run.leituras >= 1) run.status = 'in_progress';
      }
      const { casos, leituras, inputs, ...corpo } = run;
      return json(res, 200, { ...corpo, html_url: `https://github.com/${gh[1]}/${gh[2]}/actions/runs/${run.id}` });
    }
    gh = p.match(/^\/repos\/([\w.-]+)\/([\w.-]+)\/actions\/runs\/(\d+)\/artifacts$/);
    if (gh && req.method === 'GET') {
      const run = (estado.github || []).find(r => r.id === +gh[3]);
      if (!run) return json(res, 404, { message: 'Not Found' });
      const artefatos = run.casos ? [{ id: run.id, name: 'junit-results', expired: false, archive_download_url: `${base}/__artefatos/${run.id}.zip` }] : [];
      return json(res, 200, { total_count: artefatos.length, artifacts: artefatos });
    }
    gh = p.match(/^\/__artefatos\/(\d+)\.zip$/);
    if (gh && req.method === 'GET') {
      const run = (estado.github || []).find(r => r.id === +gh[1]);
      if (!run?.casos) return json(res, 404, { message: 'Not Found' });
      const esc = t => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
      const xml = ['<?xml version="1.0" encoding="UTF-8"?>', `<testsuites name="playwright" tests="${run.casos.length}">`, '<testsuite name="login.spec.ts">',
        ...run.casos.map(c => `<testcase name="${esc(c.nome)}" classname="login.spec.ts" time="${c.tempo}">${c.falha ? '<failure message="expect(received).toBe(expected)" type="FAILURE"><![CDATA[Error: expect(received).toBe(expected)\nExpected: "bloqueada"\nReceived: "ativa"\n    at login.spec.ts:42:5]]></failure>' : ''}</testcase>`),
        '</testsuite>', '</testsuites>'].join('\n');
      res.writeHead(200, { 'Content-Type': 'application/zip' });
      return res.end(criarZip([{ nome: 'results.xml', dados: xml }]));
    }
    gh = p.match(/^\/repos\/([\w.-]+)\/([\w.-]+)\/actions\/runs$/);
    if (gh && req.method === 'GET') {
      const n = Math.min(100, +(url.searchParams.get('per_page') || 30));
      const branch = url.searchParams.get('branch');
      const semPR = url.searchParams.get('exclude_pull_requests') === 'true';
      const runs = (estado.github || []).filter(r => (!branch || r.head_branch === branch) && (!semPR || r.event !== 'pull_request'));
      return json(res, 200, { total_count: runs.length, workflow_runs: runs.slice(0, n).map(r => ({ ...r, html_url: `https://github.com/${gh[1]}/${gh[2]}/actions/runs/${r.id}` })) });
    }
    gh = p.match(/^\/repos\/([\w.-]+)\/([\w.-]+)\/actions\/runs\/(\d+)\/jobs$/);
    if (gh && req.method === 'GET') {
      const run = (estado.github || []).find(r => r.id === +gh[3]);
      if (!run) return json(res, 404, { message: 'Not Found' });
      const falhou = run.conclusion === 'failure';
      return json(res, 200, { total_count: 2, jobs: [
        { name: 'lint', status: 'completed', conclusion: 'success', steps: [{ name: 'Checkout', conclusion: 'success' }, { name: 'npm run check', conclusion: 'success' }] },
        { name: 'test', status: 'completed', conclusion: falhou ? 'failure' : 'success', steps: [{ name: 'Checkout', conclusion: 'success' }, { name: 'npm test', conclusion: falhou ? 'failure' : 'success' }] },
      ] });
    }
    gh = p.match(/^\/repos\/([\w.-]+)\/([\w.-]+)$/);
    if (gh && req.method === 'GET') return json(res, 200, { full_name: `${gh[1]}/${gh[2]}`, default_branch: 'main' });
    // ---------------- IA: Claude, Gemini e formato OpenAI (OpenAI, Azure, DeepSeek, Mistral, Groq, xAI, OpenRouter, Ollama, LM Studio) ----------------
    // /local/... imita um modelo na própria máquina (Ollama, LM Studio): aceita pedido sem chave
    const rotaGemini = /^\/v1beta\/models\/[^/]+:generateContent$/.test(p);
    const rotaOpenAI = /\/chat\/completions$/.test(p);
    const chaveIA = req.headers['x-goog-api-key'] || req.headers['x-api-key'] || req.headers['api-key'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    const semChave = p.startsWith('/local/');
    if ((rotaGemini || rotaOpenAI || p === '/v1/messages') && req.method === 'POST') {
      if (!chaveIA && !semChave) return json(res, 401, { error: { message: 'API key ausente' } });
      const b = await lerCorpo(req);
      const provedor = rotaGemini ? 'gemini' : rotaOpenAI ? 'openai' : 'anthropic';
      const pedido = rotaGemini ? b.contents?.[0]?.parts?.[0]?.text || '' : rotaOpenAI ? (b.messages || []).filter(m => m.role === 'user').map(m => m.content).join('\n') : b.messages?.[0]?.content || '';
      estado.ia.push({ provedor, pedido, caminho: p, corpo: b });
      const texto = ia === 'quebrado' ? 'Desculpe, não consegui gerar os cenários.' : JSON.stringify(respostaIA(pedido, ia));
      if (rotaGemini) return json(res, 200, { candidates: [{ content: { parts: [{ text: 'pensando…', thought: true }, { text: texto }] } }] });
      if (rotaOpenAI) return json(res, 200, { id: 'chatcmpl-mock', object: 'chat.completion', model: b.model, choices: [{ index: 0, message: { role: 'assistant', content: texto }, finish_reason: 'stop' }] });
      return json(res, 200, { content: [{ type: 'text', text: '```json\n' + texto + '\n```' }] });
    }
    // lista de modelos (diagnóstico da Têmis, sem gastar tokens)
    if (req.method === 'GET' && /^(\/local)?(\/openai)?(\/v1|\/v1beta)\/models$/.test(p)) {
      if (!chaveIA && !semChave) return json(res, 401, { error: { message: 'API key ausente' } });
      const ids = ['claude-sonnet-5-5', 'gemini-3.7-flash', 'gpt-6.2-sol', 'deepseek-flash', 'mistral-large-latest', 'llama-local'];
      return p.endsWith('/v1beta/models') ? json(res, 200, { models: ids.map(i => ({ name: `models/${i}` })) }) : json(res, 200, { object: 'list', data: ids.map(id => ({ id, object: 'model' })) });
    }

    if (!req.headers.authorization) return json(res, 401, { message: 'Sem autenticação' });

    // ---------------- Jira ----------------
    // Jira Cloud (ADR 0037 · validação): a busca antiga foi removida (410) e a nova pagina por nextPageToken.
    // O mock responde as duas: /rest/api/2/search/jql devolve o mesmo resultado, em páginas, com isLast.
    if (p === '/rest/api/2/search/jql' && req.method === 'GET') {
      const max = Math.max(1, Math.min(100, +(url.searchParams.get('maxResults') || 50)));
      const de = Number(url.searchParams.get('nextPageToken')?.replace(/^pagina-/, '') || 0);
      const interno = await fetch(`http://127.0.0.1:${servidor.address().port}/rest/api/2/search?${new URLSearchParams({ jql: url.searchParams.get('jql') || '', fields: url.searchParams.get('fields') || '' })}`, { headers: { authorization: req.headers.authorization || '' } });
      const tudo = (await interno.json()).issues || [];
      const issues = tudo.slice(de, de + max);
      const fim = de + issues.length >= tudo.length;
      estado.buscasCloud = (estado.buscasCloud || 0) + 1;
      return json(res, 200, { issues, isLast: fim, ...(fim ? {} : { nextPageToken: `pagina-${de + max}` }) });
    }
    // busca por JQL (só o que a Mnemósine usa): bugs abertos com alguma das palavras de text ~ "…"
    if (p === '/rest/api/2/search' && req.method === 'GET') {
      const jql = url.searchParams.get('jql') || '';
      const sem = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
      const termos = sem(jql.match(/text\s*~\s*"([^"]*)"/)?.[1] || '').split(/\s+/).filter(Boolean).map(t => t.slice(0, 6));
      const soAbertos = /statusCategory\s*!=\s*Done/i.test(jql);
      // quadro (Cairós, ADR 0032): status in (...) e issuetype in (...), com as colunas movidas por /__mover
      const statusIn = jql.match(/status in \(([^)]*)\)/i)?.[1];
      if (statusIn) {
        const nomes = [...statusIn.matchAll(/"([^"]*)"/g)].map(x => x[1]);
        const tipos = [...(jql.match(/issuetype in \(([^)]*)\)/i)?.[1] || '').matchAll(/"([^"]*)"/g)].map(x => x[1]);
        const achados = Object.entries(STORIES)
          .map(([key, f]) => [key, { ...f, status: { name: estado.colunas[key] || f.status?.name } }])
          .filter(([, f]) => nomes.includes(f.status.name) && (!tipos.length || tipos.includes(f.issuetype?.name)));
        return json(res, 200, { total: achados.length, issues: achados.map(([key, f]) => ({ key, fields: { summary: f.summary, status: f.status, issuetype: f.issuetype } })) });
      }
      // bug aberto pelos agentes, pelo rótulo do erro (Mnemósine, ADR 0030)
      const rotulo = jql.match(/labels\s*=\s*"([^"]+)"/)?.[1];
      if (rotulo) {
        const achados = estado.issues.filter(i => (i.fields.labels || []).includes(rotulo));
        return json(res, 200, { total: achados.length, issues: achados.map(i => ({ key: i.key, fields: { summary: i.fields.summary, status: { name: 'Aberto' } } })) });
      }
      const issues = Object.entries(STORIES)
        .filter(([, f]) => /issuetype\s*=\s*Bug/i.test(jql) ? f.issuetype?.name === 'Bug' : true)
        .filter(([, f]) => !soAbertos || f.status?.statusCategory?.key !== 'done')
        .filter(([, f]) => { const t = sem(`${f.summary} ${typeof f.description === 'string' ? f.description : ''}`); return termos.some(x => t.includes(x)); })
        .map(([key, f]) => ({ key, fields: { summary: f.summary, description: f.description, status: f.status } }));
      return json(res, 200, { total: issues.length, issues });
    }
    // colunas do quadro por tipo (Cairós): o fluxo de um time que mistura português e inglês
    const m0 = p.match(/^\/rest\/api\/2\/project\/([^/]+)\/statuses$/);
    if (m0 && req.method === 'GET') {
      if (decodeURIComponent(m0[1]) !== 'PROJ') return json(res, 404, { errorMessages: ['Projeto não existe'] });
      const fluxo = ['A fazer', 'Refinamento', 'Pronta para desenvolvimento', 'Em desenvolvimento', 'Pronto para Teste', 'Em teste', 'Concluído'];
      return json(res, 200, [
        { name: 'Story', statuses: fluxo.map((name, i) => ({ id: String(i + 1), name })) },
        { name: 'Bug', statuses: ['Em andamento', 'Ready for QA', 'Concluído'].map((name, i) => ({ id: String(20 + i), name })) },
      ]);
    }
    if (p === '/rest/api/2/issue' && req.method === 'POST') {
      const b = await lerCorpo(req);
      const f = b.fields || {};
      if (!f.project?.key || !f.summary || !f.issuetype?.name) return json(res, 400, { errors: { summary: 'project, issuetype e summary são obrigatórios' } });
      const key = `${f.project.key}-${900 + estado.issues.length + 1}`;
      estado.issues.push({ key, fields: f, links: [] });
      return json(res, 201, { id: String(10000 + estado.issues.length), key });
    }
    if (p === '/rest/api/2/issueLink' && req.method === 'POST') {
      const b = await lerCorpo(req);
      const i = estado.issues.find(x => x.key === b.inwardIssue?.key);
      if (!i || !STORIES[b.outwardIssue?.key]) return json(res, 404, { errorMessages: ['Issue não existe'] });
      i.links.push({ tipo: b.type?.name, com: b.outwardIssue.key });
      return json(res, 201, {});
    }
    let m = p.match(/^\/rest\/api\/2\/issue\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const key = decodeURIComponent(m[1]);
      const f = STORIES[key];
      if (!f) return json(res, 404, { errorMessages: [`Issue ${key} não existe`] });
      // ?fields=a,b devolve só esses campos (como o Jira); ?expand=names traz o nome de exibição de cada campo
      const pedidos = url.searchParams.get('fields')?.split(',');
      const fields = pedidos ? Object.fromEntries(pedidos.filter(c => c in f).map(c => [c, f[c]])) : f;
      const corpo = { key, fields };
      if (url.searchParams.get('expand')?.includes('names')) {
        corpo.names = { summary: 'Resumo', description: 'Descrição', issuetype: 'Tipo', status: 'Status', customfield_10500: 'Critérios de Aceitação' };
      }
      return json(res, 200, corpo);
    }

    // ---------------- Zephyr Scale (ATM) ----------------
    if (p === '/rest/atm/1.0/testcase' && req.method === 'POST') {
      const b = await lerCorpo(req);
      if (!b.projectKey || !b.name) return json(res, 400, { message: 'projectKey e name são obrigatórios' });
      const key = `${b.projectKey}-T${++estado.seq.caso}`;
      estado.casos.push({ key, ...b });
      return json(res, 201, { key });
    }
    // diagnóstico (temis conexoes): dono do token e uma busca de casos
    if (p === '/rest/api/2/myself' && req.method === 'GET') return json(res, 200, { name: 'qa.mock', displayName: 'QA do mock', active: true });
    if (p === '/rest/atm/1.0/testcase/search' && req.method === 'GET') {
      // TQL simplificada: projectKey e name (o suficiente para a retomada do Hermes)
      const q = url.searchParams.get('query') || '';
      const proj = q.match(/projectKey = "([^"]*)"/)?.[1];
      const nome = q.match(/name = "((?:[^"\\]|\\.)*)"/)?.[1]?.replace(/\\(.)/g, '$1'); // como no Zephyr: \" e \\ escapados
      return json(res, 200, estado.casos.filter(c => (!proj || c.projectKey === proj) && (!nome || c.name === nome)).map(c => ({ key: c.key, name: c.name, labels: c.labels || [], issueLinks: c.issueLinks || [] })));
    }
    m = p.match(/^\/rest\/atm\/1\.0\/testcase\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const caso = estado.casos.find(c => c.key === decodeURIComponent(m[1]));
      if (!caso) return json(res, 404, { message: `Caso ${m[1]} não existe` });
      const issueLinks = Object.entries(bugs).filter(([trecho]) => caso.name.toLowerCase().includes(trecho.toLowerCase())).flatMap(([, ks]) => ks);
      return json(res, 200, { key: caso.key, name: caso.name, issueLinks });
    }
    m = p.match(/^\/rest\/atm\/1\.0\/testrun\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const ciclo = decodeURIComponent(m[1]);
      const itens = estado.resultados.filter(r => r.ciclo === ciclo);
      return json(res, 200, { key: ciclo, projectKey: 'PROJ', name: 'Ciclo do mock', status: 'In Progress', ...(estado.ciclos[ciclo] ? { issueKey: estado.ciclos[ciclo] } : {}), items: itens });
    }
    if (m && req.method === 'PUT') {
      // como no Zephyr Server: sem projectKey e name o PUT do ciclo responde 500
      const b = await lerCorpo(req);
      if (!b.projectKey || !b.name) return json(res, 500, { message: 'projectKey e name são obrigatórios' });
      estado.ciclos[decodeURIComponent(m[1])] = b.issueKey || null;
      return json(res, 200, {});
    }
    m = p.match(/^\/rest\/atm\/1\.0\/testrun\/([^/]+)\/testresults$/);
    if (m && req.method === 'GET') {
      const ciclo = decodeURIComponent(m[1]);
      return json(res, 200, estado.resultados.filter(r => r.ciclo === ciclo).map(r => ({ actualEndDate: r.actualEndDate || r.quando, ...r })));
    }
    m = p.match(/^\/rest\/atm\/1\.0\/testrun\/([^/]+)\/testcase\/([^/]+)\/testresult$/);
    if (m && req.method === 'POST') {
      const [ciclo, caso] = [decodeURIComponent(m[1]), decodeURIComponent(m[2])];
      if (!estado.casos.some(c => c.key === caso)) return json(res, 404, { message: `Caso ${caso} não existe` });
      const b = await lerCorpo(req);
      const id = ++estado.seq.resultado;
      estado.resultados.push({ id, ciclo, testCaseKey: caso, actualEndDate: new Date().toISOString(), ...b });
      return json(res, 201, { id });
    }

    // ---------------- Jenkins ----------------
    if (p === '/api/json') {
      const pipe = 'org.jenkinsci.plugins.workflow.job.WorkflowJob';
      const fixos = ['karate-api-framework', 'qa/ruby-e2e'];
      // os jobs que já têm build também aparecem (um job criado depois entra na lista, como no Jenkins)
      const comBuild = [...new Set(estado.builds.map(b => b.job))].filter(j => !fixos.includes(j) && !j.includes('/'));
      const pasta = 'com.cloudbees.hudson.plugins.folder.Folder';
      const multi = 'org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject';
      const ramos = (...n) => n.map(name => ({ name, _class: pipe }));
      return json(res, 200, {
        jobs: [
          { name: 'karate-api-framework', _class: pipe },
          ...comBuild.map(name => ({ name, _class: pipe })),
          { name: 'qa', _class: pasta, jobs: [{ name: 'ruby-e2e', _class: pipe }] },
          // como na empresa: uma pasta de projetos com um componente por pasta, multibranch, e um bem fundo
          {
            name: 'Projetos', _class: pasta, jobs: [
              { name: 'auten', _class: multi, jobs: ramos('develop', 'main') },
              { name: 'gacc-gcli', _class: multi, jobs: ramos('main') },
              { name: 'portal', _class: pasta, jobs: [{ name: 'web', _class: pasta, jobs: [{ name: 'e2e', _class: multi, jobs: ramos('main', 'release-1.2') }] }] },
            ],
          },
        ],
      });
    }
    if (p === '/whoAmI/api/json') {
      return json(res, 200, { name: req.headers.authorization ? 'qa.mock' : 'anonymous', authenticated: !!req.headers.authorization, anonymous: !req.headers.authorization });
    }
    if (p === '/crumbIssuer/api/json') {
      return json(res, 200, { crumbRequestField: 'Jenkins-Crumb', crumb: 'crumb-123' }, { 'Set-Cookie': 'JSESSIONID.mock=sessao1; Path=/' });
    }
    if (exigirCrumb && req.method === 'POST' && p.startsWith('/job/')) {
      const ok = req.headers['jenkins-crumb'] === 'crumb-123' && (req.headers.cookie || '').includes('JSESSIONID.mock=sessao1');
      if (!ok) return json(res, 403, { message: 'No valid crumb was included in the request' });
    }
    m = p.match(/^\/queue\/item\/(\d+)\/api\/json$/);
    if (m) {
      const item = estado.fila.find(f => f.id === +m[1]);
      if (!item) return json(res, 404, {});
      if (item.leituras++ < 1) return json(res, 200, { id: item.id, why: 'Aguardando executor' });
      return json(res, 200, { id: item.id, executable: { number: item.build, url: `${base}/job/${item.job}/${item.build}/` } });
    }
    if (p.startsWith('/job/')) {
      const { job, resto } = lerJob(p.split('/').filter(Boolean));
      // job "nao-existe…" imita o 404 do Jenkins para nome errado no JENKINS_JOB
      if (!job || /^nao-existe/.test(job)) return json(res, 404, {});
      // job "parametrizado…" imita o Jenkins com parâmetros: o /build sem parâmetro responde 400
      if (req.method === 'POST' && resto[0] === 'build' && /^parametrizado/.test(job)) return json(res, 400, { message: 'Nothing is submitted' });
      if (req.method === 'POST' && (resto[0] === 'build' || resto[0] === 'buildWithParameters')) {
        const fila = ++estado.seq.fila;
        const numero = ++estado.seq.build;
        estado.fila.push({ id: fila, job, build: numero, leituras: 0 });
        // o "Jenkins" executa os casos que existem no Zephyr do mock, com o nome "PROJ-T1 Nome do cenário"
        const casos = estado.casos.map(c => {
          const falha = falhar && c.name.toLowerCase().includes(falhar.toLowerCase());
          return {
            name: `${c.key} ${c.name}`,
            className: job,
            status: falha ? 'FAILED' : 'PASSED',
            duration: rapido && c.name.toLowerCase().includes(rapido.toLowerCase()) ? 0.001 : +(0.4 + (c.name.length % 7) / 10).toFixed(2),
            errorDetails: falha ? 'Esperava a conta bloqueada, mas o login foi aceito' : null,
          };
        });
        estado.builds.push({ job, numero, params: Object.fromEntries(url.searchParams), leituras: 0, casos });
        return json(res, 201, undefined, { Location: `${base}/queue/item/${fila}/` });
      }
      // GET /job/X/api/json: últimos builds do job (o Argos usa)
      if (resto[0] === 'api' && req.method === 'GET') {
        const builds = estado.builds.filter(b => b.job === job).sort((a, b) => b.numero - a.numero);
        const pasta = ['Projetos', 'qa', 'Projetos/portal', 'Projetos/portal/web'].includes(job) ? 'com.cloudbees.hudson.plugins.folder.Folder'
          : ['Projetos/auten', 'Projetos/gacc-gcli', 'Projetos/portal/web/e2e'].includes(job) ? 'org.jenkinsci.plugins.workflow.multibranch.WorkflowMultiBranchProject' : null;
        return json(res, 200, {
          name: job,
          _class: pasta || 'org.jenkinsci.plugins.workflow.job.WorkflowJob',
          builds: builds.map(b => ({
            number: b.numero,
            building: !!b.rodando,
            result: b.rodando ? null : b.resultado || (b.casos.some(c => c.status === 'FAILED') ? 'UNSTABLE' : 'SUCCESS'),
            duration: b.duracao ?? 4200,
            timestamp: b.timestamp ?? Date.now(),
            url: `${base}/job/${job}/${b.numero}/`,
          })),
        });
      }
      const build = estado.builds.find(b => b.job === job && b.numero === +resto[0]);
      if (!build) return json(res, 404, {});
      if (resto[1] === 'api') {
        const terminou = build.leituras++ >= 1;
        const falhou = build.casos.some(c => c.status === 'FAILED');
        return json(res, 200, {
          building: !terminou,
          result: terminou ? (falhou ? 'UNSTABLE' : 'SUCCESS') : null,
          duration: terminou ? 4200 : 0,
          url: `${base}/job/${job}/${build.numero}/`,
        });
      }
      if (resto[1] === 'testReport') return build.semRelatorio ? json(res, 404, {}) : json(res, 200, { suites: [{ cases: build.casos }] });
      if (resto[1] === 'consoleText') {
        const falhou = (build.resultado && build.resultado !== 'SUCCESS') || build.casos.some(c => c.status === 'FAILED');
        res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end([
          'Started by timer', '[Pipeline] stage', '[Pipeline] { (Testes)', '[TEST_CYCLE] [PROJ-C7]', '+ mvn test -Dkarate.options=--tags @smoke',
          ...Array.from({ length: 50 }, (_, i) => `[INFO] linha ${i + 1} do log`),
          ...(build.log || (falhou ? ['[ERROR] Tests run: 4, Failures: 1', '[ERROR] status code was: 500, expected: 200'] : ['[INFO] Tests run: 4, Failures: 0'])),
          '[Pipeline] }', `Finished: ${build.resultado || (falhou ? 'UNSTABLE' : 'SUCCESS')}`,
        ].join('\n') + '\n');
      }
    }

    json(res, 404, { message: `Rota não existe no mock: ${req.method} ${p}` });
  });

  return { servidor, estado: () => estado, reset };
}

// Histórico de exemplo: 6 builds do karate-api-tests (um instável e o último com falha), execuções de dois
// workflows no GitHub e resultados no ciclo PROJ-C1 com tempos que variam (um cenário instável e um lento).
function semearHistorico(estado) {
  const agora = Date.now();
  const nomes = ['PROJ-T901 Login com sucesso', 'PROJ-T902 Senha inválida', 'PROJ-T903 Conta bloqueada', 'PROJ-T904 Recuperar senha'];
  const resultados = ['SUCCESS', 'SUCCESS', 'UNSTABLE', 'SUCCESS', 'SUCCESS', 'FAILURE'];
  resultados.forEach((resultado, i) => {
    const numero = i + 1;
    const casos = nomes.map((name, k) => {
      const falha = (k === 2 && numero % 2 === 1) || (resultado === 'FAILURE' && k === 1);
      return { name, className: 'karate-api-tests', status: falha ? 'FAILED' : 'PASSED', duration: +(0.8 + k * 0.4 + (k === 3 && numero === 6 ? 3.1 : 0) + (numero % 3) * 0.1).toFixed(2), errorDetails: falha ? 'status code was: 500, expected: 200' : null };
    });
    estado.builds.push({ job: 'karate-api-tests', numero, casos, resultado, leituras: 9, duracao: 180000 + numero * 4000 + (numero === 6 ? 160000 : 0), timestamp: agora - (7 - numero) * 3600000 });
  });
  estado.seq.build = resultados.length;
  estado.github = [];
  let id = 9000;
  for (let i = 0; i < 8; i++) {
    const inicio = agora - (8 - i) * 2700000;
    const conclusao = i === 5 ? 'failure' : 'success';
    estado.github.unshift({ id: ++id, name: 'CI', run_number: 40 + i, head_branch: 'main', event: 'push', status: 'completed', conclusion: conclusao, run_started_at: new Date(inicio).toISOString(), created_at: new Date(inicio).toISOString(), updated_at: new Date(inicio + 95000 + i * 3000).toISOString() });
    if (i % 3 === 0) estado.github.unshift({ id: ++id, name: 'Gitleaks', run_number: 20 + i, head_branch: 'main', event: 'push', status: 'completed', conclusion: 'success', run_started_at: new Date(inicio).toISOString(), created_at: new Date(inicio).toISOString(), updated_at: new Date(inicio + 30000).toISOString() });
  }
  // um PR com falha numa branch de feature: o Argos acompanha só a branch padrão e não deve avisar dele
  estado.github.unshift({ id: ++id, name: 'CI', run_number: 48, head_branch: 'feat/novo-login', event: 'pull_request', status: 'completed', conclusion: 'failure', run_started_at: new Date(agora - 600000).toISOString(), created_at: new Date(agora - 600000).toISOString(), updated_at: new Date(agora - 480000).toISOString() });
  estado.github.sort((a, b) => b.id - a.id);
  for (let rodada = 0; rodada < 5; rodada++) {
    nomes.forEach((nome, k) => {
      const caso = nome.split(' ')[0];
      const status = k === 2 ? (rodada % 2 ? 'Fail' : 'Pass') : 'Pass';
      estado.resultados.push({ id: ++estado.seq.resultado, ciclo: 'PROJ-C1', testCaseKey: caso, status, executionTime: Math.round((0.9 + k * 0.5 + (rodada % 2) * 0.1) * 1000), actualEndDate: new Date(agora - (5 - rodada) * 3600000 + k * 1000).toISOString() });
    });
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = +(process.env.MOCK_PORTA || 8089);
  criarMock({ historico: process.env.MOCK_HISTORICO !== 'false' }).servidor.listen(porta, '127.0.0.1', () => {
    console.log(`Mock Jira + Zephyr + Jenkins em http://localhost:${porta}`);
    console.log(`Stories: ${Object.keys(STORIES).join(', ')} · estado: http://localhost:${porta}/__estado`);
  });
}
