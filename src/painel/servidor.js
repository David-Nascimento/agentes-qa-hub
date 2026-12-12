#!/usr/bin/env node
// Back do painel (ADR 0027): entrega a página (web/) e transmite os eventos por SSE.
// SOMENTE LEITURA: lê os eventos do banco do escritório (saida/agentes.db, aberto só para leitura)
// ou, sem banco, de saida/eventos.jsonl. Não chama Jira nem Jenkins, não conhece tokens e só aceita GET.
// Quem decide o quê: os agentes gravam eventos; este servidor só os repassa; a página (web/) só desenha.
//
//   npm run painel                → http://localhost:4848
//   http://localhost:4848/?demo=1 → modo demonstração (dados de exemplo, sem rodar nada)
import { createServer } from 'node:http';
import { readFileSync, statSync, openSync, readSync, closeSync, watchFile, unwatchFile, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize, sep } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const WEB = fileURLToPath(new URL('./web/', import.meta.url));
const HISTORICO_MAX = 2000;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8' };

// Lê o arquivo de eventos a partir de uma posição; devolve as linhas completas e a nova posição.
export function lerNovos(arquivo, posicao) {
  if (!existsSync(arquivo)) return { linhas: [], posicao: 0 };
  const tamanho = statSync(arquivo).size;
  if (tamanho < posicao) posicao = 0; // arquivo foi apagado e recriado
  if (tamanho === posicao) return { linhas: [], posicao };
  const buf = Buffer.alloc(tamanho - posicao);
  const fd = openSync(arquivo, 'r');
  try {
    readSync(fd, buf, 0, buf.length, posicao);
  } finally {
    closeSync(fd);
  }
  const texto = buf.toString('utf8');
  const fim = texto.lastIndexOf('\n');
  if (fim < 0) return { linhas: [], posicao }; // linha ainda sendo escrita
  const linhas = texto
    .slice(0, fim)
    .split('\n')
    .filter(l => l.trim())
    .filter(l => {
      try {
        JSON.parse(l);
        return true;
      } catch {
        return false;
      }
    });
  return { linhas, posicao: posicao + Buffer.byteLength(texto.slice(0, fim + 1)) };
}

// Fonte dos eventos: o banco (barramento, ADR 0026) quando existe; senão o arquivo .jsonl.
// O banco é aberto só para leitura: o painel nunca grava nada.
export function criarFonte({ banco = '', arquivo = 'saida/eventos.jsonl' } = {}) {
  if (banco && existsSync(banco)) {
    const db = new DatabaseSync(banco, { readOnly: true });
    db.exec('PRAGMA busy_timeout = 2000');
    const desde = db.prepare('SELECT id, dados FROM eventos WHERE id > ? ORDER BY id LIMIT 500');
    const ultimos = db.prepare('SELECT id, dados FROM (SELECT id, dados FROM eventos ORDER BY id DESC LIMIT ?) ORDER BY id');
    let id = 0;
    // incidentes abertos (ADR 0028): os antigos podem estar fora da janela de eventos; banco de antes da versão 2 não tem a tabela
    let abertos = null;
    try { abertos = db.prepare('SELECT id, story, etapa, agente, categoria, ambiente, job, msg, acao, aberto_em FROM incidentes WHERE resolvido_em IS NULL ORDER BY id'); } catch { /* sem a tabela */ }
    return {
      tipo: 'banco',
      incidentes() {
        if (!abertos) return [];
        return abertos.all().map(i => ({ tipo: 'incidente_aberto', agente: 'Têmis', incidente: i.id, story: i.story, etapa: i.etapa, alvo: i.agente, categoria: i.categoria, ambiente: !!i.ambiente, job: i.job, erro: i.msg, acao: i.acao, abertoEm: i.aberto_em, ts: i.aberto_em }));
      },
      origem: banco,
      inicio() { const r = ultimos.all(HISTORICO_MAX); id = r.length ? r.at(-1).id : 0; return r.map(x => x.dados); },
      novos() { const r = desde.all(id); if (r.length) id = r.at(-1).id; return r.map(x => x.dados); },
      fechar: () => db.close(),
    };
  }
  let posicao = 0;
  return {
    tipo: 'arquivo',
    origem: arquivo,
    incidentes: () => null, // sem banco: o painel monta a lista pelos eventos do arquivo
    inicio() { const r = lerNovos(arquivo, 0); posicao = r.posicao; return r.linhas.slice(-HISTORICO_MAX); },
    novos() { const r = lerNovos(arquivo, posicao); const recomecou = r.posicao < posicao; posicao = r.posicao; return recomecou ? null : r.linhas; },
    fechar: () => {},
  };
}

// arquivo da página: só dentro de web/, só .html, .js e .css (nada de ../)
export function arquivoDaWeb(caminho) {
  const rel = caminho === '/' ? 'index.html' : caminho.replace(/^\/web\//, '');
  if (!/^[a-z0-9_\-/]+\.(html|js|css)$/i.test(rel) || rel.includes('..')) return null;
  const alvo = normalize(join(WEB, rel));
  return alvo.startsWith(WEB.endsWith(sep) ? WEB : WEB + sep) && existsSync(alvo) ? alvo : null;
}

// Onde o painel escuta. Padrão: só esta máquina (127.0.0.1). Dentro de um container, 0.0.0.0 deixa o Docker
// publicar a porta, e quem decide quem chega é o -p 127.0.0.1:4848:4848 (ADR 0034). A checagem do Host continua:
// o navegador só é atendido como "localhost". Qualquer outro valor é recusado, para o painel nunca ir à rede por engano.
export const HOSTS_DO_PAINEL = ['127.0.0.1', 'localhost', '::1', '0.0.0.0', '::'];
export function hostDoPainel(valor) {
  const h = String(valor ?? '').trim();
  if (!h) return '127.0.0.1';
  if (HOSTS_DO_PAINEL.includes(h)) return h;
  throw Object.assign(new Error(`PAINEL_HOST=${h} não é aceito`), {
    categoria: 'configuracao', acao: 'Deixe PAINEL_HOST vazio (só esta máquina) ou use 0.0.0.0 dentro de um container, publicando com -p 127.0.0.1:4848:4848.',
  });
}

export function criarPainel({ arquivo = 'saida/eventos.jsonl', banco = '', porta = 4848, host = '127.0.0.1', intervaloMs = 400 } = {}) {
  host = hostDoPainel(host);
  const clientes = new Set();
  const fonte = criarFonte({ banco, arquivo });
  let historico = fonte.inicio();

  const atualizar = () => {
    let linhas;
    try { linhas = fonte.novos(); } catch { return; } // banco ocupado: tenta na próxima volta
    if (linhas === null) { historico = []; return; } // arquivo recriado
    if (!linhas.length) return;
    historico = historico.concat(linhas).slice(-HISTORICO_MAX);
    for (const res of clientes) for (const l of linhas) res.write(`data: ${l}\n\n`);
  };
  let relogio = null;
  if (fonte.tipo === 'arquivo') watchFile(arquivo, { interval: intervaloMs }, atualizar);
  else relogio = setInterval(atualizar, intervaloMs);

  // Só "localhost": protege contra páginas de outros sites tentando ler o painel (DNS rebinding)
  const hostValido = host => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host || '');

  const servidor = createServer((req, res) => {
    const seguranca = {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      // sem script embutido: só os arquivos de web/ (ADR 0027)
      'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:",
    };
    if (!hostValido(req.headers.host)) {
      res.writeHead(403, seguranca).end('Acesso permitido só via localhost');
      return;
    }
    if (req.method !== 'GET') {
      res.writeHead(405, { ...seguranca, Allow: 'GET' }).end('Painel somente leitura');
      return;
    }
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/eventos') {
      res.writeHead(200, { ...seguranca, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`event: historico\ndata: [${historico.join(',')}]\n\n`);
      let abertos = null;
      try { abertos = fonte.incidentes(); } catch { /* banco ocupado: fica só o histórico */ }
      if (abertos) res.write(`event: incidentes\ndata: ${JSON.stringify(abertos)}\n\n`);
      clientes.add(res);
      const pulso = setInterval(() => res.write(': pulso\n\n'), 15000);
      req.on('close', () => {
        clearInterval(pulso);
        clientes.delete(res);
      });
      return;
    }
    const alvo = arquivoDaWeb(url.pathname);
    if (alvo) {
      res.writeHead(200, { ...seguranca, 'Content-Type': TIPOS[extname(alvo)], 'Cache-Control': 'no-cache' });
      res.end(readFileSync(alvo));
      return;
    }
    res.writeHead(404, seguranca).end('Não encontrado');
  });

  return {
    servidor,
    fonte: fonte.tipo,
    // porta ocupada (outro painel aberto, outro programa): rejeita com o que fazer, em vez de derrubar o processo
    iniciar: () => new Promise((ok, falhou) => {
      servidor.once('error', e => falhou(Object.assign(new Error(e.code === 'EADDRINUSE' ? `a porta ${porta} já está em uso` : `não consegui abrir a porta ${porta} (${e.code || e.message})`), {
        code: e.code, categoria: 'configuracao', acao: `Feche o outro painel ou programa nessa porta, ou escolha outra com PAINEL_PORTA no .env (ex.: PAINEL_PORTA=${porta + 1}).`,
      })));
      servidor.listen(porta, host, () => ok(servidor.address().port));
    }),
    parar: () => {
      if (relogio) clearInterval(relogio);
      else unwatchFile(arquivo, atualizar);
      fonte.fechar();
      for (const res of clientes) res.end();
      clientes.clear();
      return new Promise(ok => servidor.close(() => ok()));
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = +(process.env.PAINEL_PORTA || 4848);
  const host = process.env.PAINEL_HOST;
  const arquivo = process.env.EVENTOS_ARQUIVO || 'saida/eventos.jsonl';
  const banco = process.env.BANCO_ARQUIVO ?? 'saida/agentes.db';
  let p;
  try {
    p = criarPainel({ arquivo, banco, porta, host });
  } catch (e) {
    console.error(`✗ Painel: ${e.message}\n  → ${e.acao}`);
    process.exit(1);
  }
  p.iniciar().then(n => {
    console.log(`Painel dos agentes em http://localhost:${n}  (somente leitura)`);
    console.log(`Lendo ${p.fonte === 'banco' ? `o banco ${banco}` : arquivo}. Demonstração: http://localhost:${n}/?demo=1`);
  }, e => {
    console.error(`✗ Painel: ${e.message}\n  → ${e.acao}`);
    process.exit(1);
  });
}
