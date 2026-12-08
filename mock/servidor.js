#!/usr/bin/env node
// Mock local do Jira + Zephyr Scale (Server/DC, API ATM) + Jenkins, sem dependências.
// Serve para testar os agentes sem tocar em nada real.
//
//   npm run mock                       → http://localhost:8089
//   MOCK_PORTA=9000 npm run mock
//   MOCK_FALHAR=bloque npm run mock    → cenários cujo nome contém o texto falham no "Jenkins" (padrão: bloque)
//   MOCK_FALHAR= npm run mock          → todos passam
//
// GET  /__estado  mostra tudo o que os agentes criaram · POST /__reset limpa.
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const STORIES = {
  'PROJ-101': {
    summary: 'Login com e-mail e senha',
    issuetype: { name: 'Story' },
    status: { name: 'Em desenvolvimento' },
    description: [
      'Como cliente, quero entrar com e-mail e senha para acessar minha conta.',
      '',
      'h3. Critérios de aceite',
      '* Dado um usuário cadastrado, quando informar e-mail e senha válidos, então deve acessar a página inicial',
      '* Dado um usuário cadastrado, quando informar a senha errada, então deve ver a mensagem "E-mail ou senha inválidos"',
      '* Dado um usuário que errou a senha 3 vezes, quando tentar de novo, então a conta deve ficar bloqueada por 15 minutos e deve receber um e-mail de aviso',
      '* Dado um e-mail em formato inválido, quando tentar entrar, então o botão Entrar fica desabilitado',
      '',
      'h3. Fora do escopo',
      'Login social.',
    ].join('\n'),
  },
  'PROJ-103': {
    summary: 'Smoke da API ServeRest',
    issuetype: { name: 'Story' },
    status: { name: 'Em teste' },
    description: [
      'Fluxos principais da API ServeRest, já automatizados no karate-api-framework (tag @smoke).',
      '',
      'h3. Critérios de aceite',
      '* Login com credenciais válidas retorna token Bearer',
      '* Cliente cria carrinho com produto em estoque',
      '* Cadastrar produto como administrador',
      '* Cadastrar usuário com dados válidos',
    ].join('\n'),
  },
  'PROJ-104': {
    summary: 'Cadastro de produtos (story mal escrita, para demonstração)',
    issuetype: { name: 'Story' },
    status: { name: 'Refinamento' },
    description: [
      'Como administrador, quero cadastrar produtos.',
      '',
      'h3. Critérios de aceite',
      '* O cadastro deve ser rápido',
      '* Exibir mensagem adequada quando houver erro',
      '* Permitir cadastrar vários produtos, etc.',
      '* Dado um administrador, quando cadastrar um produto com nome repetido, então deve ver a mensagem "Já existe produto com esse nome"',
    ].join('\n'),
  },
  'PROJ-102': {
    summary: 'Exportar extrato em PDF',
    issuetype: { name: 'Story' },
    status: { name: 'A fazer' },
    description: 'Critérios de aceite:\n- O extrato do mês atual pode ser baixado em PDF\n- O PDF mostra o saldo final',
  },
};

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

export function criarMock({
  falhar = process.env.MOCK_FALHAR ?? 'bloque',
  exigirCrumb = process.env.MOCK_CRUMB === 'true', // imita o Jenkins com login por senha (CSRF ligado)
  ia = process.env.MOCK_IA || 'ok', // ok | parcial (deixa o critério 2 sem cenário) | quebrado (resposta sem JSON)
} = {}) {
  let estado;
  const reset = () =>
    (estado = { casos: [], resultados: [], fila: [], builds: [], ia: [], seq: { caso: 0, fila: 0, build: 0, resultado: 0 } });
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
    // ---------------- IA (Gemini e Claude) ----------------
    const rotaGemini = /^\/v1beta\/models\/[^/]+:generateContent$/.test(p);
    if ((rotaGemini || p === '/v1/messages') && req.method === 'POST') {
      const chave = rotaGemini ? req.headers['x-goog-api-key'] : req.headers['x-api-key'];
      if (!chave) return json(res, 401, { error: { message: 'API key ausente' } });
      const b = await lerCorpo(req);
      const pedido = rotaGemini ? b.contents?.[0]?.parts?.[0]?.text || '' : b.messages?.[0]?.content || '';
      estado.ia.push({ provedor: rotaGemini ? 'gemini' : 'anthropic', pedido });
      const texto = ia === 'quebrado' ? 'Desculpe, não consegui gerar os cenários.' : JSON.stringify(respostaIA(pedido, ia));
      return rotaGemini
        ? json(res, 200, { candidates: [{ content: { parts: [{ text: texto }] } }] })
        : json(res, 200, { content: [{ type: 'text', text: '```json\n' + texto + '\n```' }] });
    }

    if (!req.headers.authorization) return json(res, 401, { message: 'Sem autenticação' });

    // ---------------- Jira ----------------
    let m = p.match(/^\/rest\/api\/2\/issue\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const key = decodeURIComponent(m[1]);
      const f = STORIES[key];
      return f ? json(res, 200, { key, fields: f }) : json(res, 404, { errorMessages: [`Issue ${key} não existe`] });
    }

    // ---------------- Zephyr Scale (ATM) ----------------
    if (p === '/rest/atm/1.0/testcase' && req.method === 'POST') {
      const b = await lerCorpo(req);
      if (!b.projectKey || !b.name) return json(res, 400, { message: 'projectKey e name são obrigatórios' });
      const key = `${b.projectKey}-T${++estado.seq.caso}`;
      estado.casos.push({ key, ...b });
      return json(res, 201, { key });
    }
    m = p.match(/^\/rest\/atm\/1\.0\/testrun\/([^/]+)$/);
    if (m && req.method === 'GET') {
      const ciclo = decodeURIComponent(m[1]);
      const itens = estado.resultados.filter(r => r.ciclo === ciclo);
      return json(res, 200, { key: ciclo, name: 'Ciclo do mock', status: 'In Progress', items: itens });
    }
    m = p.match(/^\/rest\/atm\/1\.0\/testrun\/([^/]+)\/testcase\/([^/]+)\/testresult$/);
    if (m && req.method === 'POST') {
      const [ciclo, caso] = [decodeURIComponent(m[1]), decodeURIComponent(m[2])];
      if (!estado.casos.some(c => c.key === caso)) return json(res, 404, { message: `Caso ${caso} não existe` });
      const b = await lerCorpo(req);
      const id = ++estado.seq.resultado;
      estado.resultados.push({ id, ciclo, testCaseKey: caso, ...b });
      return json(res, 201, { id });
    }

    // ---------------- Jenkins ----------------
    if (p === '/api/json') {
      const pipe = 'org.jenkinsci.plugins.workflow.job.WorkflowJob';
      return json(res, 200, {
        jobs: [
          { name: 'karate-api-framework', _class: pipe },
          { name: 'qa', _class: 'com.cloudbees.hudson.plugins.folder.Folder', jobs: [{ name: 'ruby-e2e', _class: pipe }] },
        ],
      });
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
      if (!job) return json(res, 404, {});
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
            duration: +(0.4 + (c.name.length % 7) / 10).toFixed(2),
            errorDetails: falha ? 'Esperava a conta bloqueada, mas o login foi aceito' : null,
          };
        });
        estado.builds.push({ job, numero, params: Object.fromEntries(url.searchParams), leituras: 0, casos });
        return json(res, 201, undefined, { Location: `${base}/queue/item/${fila}/` });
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
      if (resto[1] === 'testReport') return json(res, 200, { suites: [{ cases: build.casos }] });
    }

    json(res, 404, { message: `Rota não existe no mock: ${req.method} ${p}` });
  });

  return { servidor, estado: () => estado, reset };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = +(process.env.MOCK_PORTA || 8089);
  criarMock().servidor.listen(porta, '127.0.0.1', () => {
    console.log(`Mock Jira + Zephyr + Jenkins em http://localhost:${porta}`);
    console.log(`Stories: ${Object.keys(STORIES).join(', ')} · estado: http://localhost:${porta}/__estado`);
  });
}
