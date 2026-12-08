#!/usr/bin/env node
// Painel dos agentes: escritório em pixel art que mostra, em tempo real, o que cada agente está fazendo.
// SOMENTE LEITURA: só lê saida/eventos.jsonl. Não chama Jira nem Jenkins, não conhece tokens e só aceita GET.
//
//   npm run painel                → http://localhost:4848
//   http://localhost:4848/?demo=1 → modo demonstração (dados de exemplo, sem rodar nada)
import { createServer } from 'node:http';
import { readFileSync, statSync, openSync, readSync, closeSync, watchFile, unwatchFile, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const PAGINA = new URL('./index.html', import.meta.url);
const HISTORICO_MAX = 2000;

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

export function criarPainel({ arquivo = 'saida/eventos.jsonl', porta = 4848, intervaloMs = 400 } = {}) {
  const clientes = new Set();
  let historico = [];
  let posicao = 0;

  const atualizar = () => {
    const r = lerNovos(arquivo, posicao);
    if (r.posicao < posicao) historico = [];
    posicao = r.posicao;
    if (!r.linhas.length) return;
    historico = historico.concat(r.linhas).slice(-HISTORICO_MAX);
    for (const res of clientes) for (const l of r.linhas) res.write(`data: ${l}\n\n`);
  };
  atualizar();
  watchFile(arquivo, { interval: intervaloMs }, atualizar);

  // Só "localhost": protege contra páginas de outros sites tentando ler o painel (DNS rebinding)
  const hostValido = host => /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host || '');

  const servidor = createServer((req, res) => {
    const seguranca = {
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:",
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
    if (url.pathname === '/') {
      res.writeHead(200, { ...seguranca, 'Content-Type': 'text/html; charset=utf-8' });
      res.end(readFileSync(PAGINA));
      return;
    }
    if (url.pathname === '/eventos') {
      res.writeHead(200, { ...seguranca, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`event: historico\ndata: [${historico.join(',')}]\n\n`);
      clientes.add(res);
      const pulso = setInterval(() => res.write(': pulso\n\n'), 15000);
      req.on('close', () => {
        clearInterval(pulso);
        clientes.delete(res);
      });
      return;
    }
    res.writeHead(404, seguranca).end('Não encontrado');
  });

  return {
    servidor,
    iniciar: () => new Promise(ok => servidor.listen(porta, '127.0.0.1', () => ok(servidor.address().port))),
    parar: () => {
      unwatchFile(arquivo, atualizar);
      for (const res of clientes) res.end();
      clientes.clear();
      return new Promise(ok => servidor.close(() => ok()));
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const porta = +(process.env.PAINEL_PORTA || 4848);
  const arquivo = process.env.EVENTOS_ARQUIVO || 'saida/eventos.jsonl';
  criarPainel({ arquivo, porta })
    .iniciar()
    .then(p => {
      console.log(`Painel dos agentes em http://localhost:${p}  (somente leitura)`);
      console.log(`Lendo ${arquivo}. Demonstração: http://localhost:${p}/?demo=1`);
    });
}
