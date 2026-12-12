#!/usr/bin/env node
// Lê saida/<STORY>/situacao.json de cada story e diz à esteira (Jenkinsfile) como o build termina.
// Saída em linhas CHAVE=valor, sem JSON, para o Jenkins ler sem plugin e sem aprovar script no sandbox:
//   PIOR=ok|parcial|falhas|aguardando_aprovacao|bloqueada|erro
//   AGUARDANDO=PROJ-1 PROJ-2      (stories esperando aprovação da Têmis)
//   RESUMO=PROJ-1: 3 ok · 1 falha | PROJ-2: ...
//   uso: node scripts/situacao-esteira.mjs PROJ-1 PROJ-2 [--saida saida]
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// do melhor para o pior: o build fica com a pior situação entre as stories
export const ORDEM = ['ok', 'parcial', 'falhas', 'aguardando_aprovacao', 'bloqueada', 'erro'];

export function lerSituacoes(stories, saida = 'saida', ler = f => readFileSync(f, 'utf8')) {
  return stories.map(story => {
    try {
      return JSON.parse(ler(join(saida, story, 'situacao.json')));
    } catch {
      return { story, situacao: 'erro', linha: `✗ ${story}: o fluxo não deixou situacao.json (veja o log)` };
    }
  });
}

export function decidir(situacoes) {
  const pior = situacoes.reduce((p, s) => (ORDEM.indexOf(s.situacao) > ORDEM.indexOf(p) ? s.situacao : p), 'ok');
  const limpa = t => String(t || '').replace(/[\r\n|]+/g, ' ').trim();
  return {
    PIOR: pior,
    AGUARDANDO: situacoes.filter(s => s.situacao === 'aguardando_aprovacao').map(s => s.story).join(' '),
    RESUMO: situacoes.map(s => limpa(s.linha || `${s.story}: ${s.situacao}`)).join(' | '),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const i = args.indexOf('--saida');
  const saida = i >= 0 ? args.splice(i, 2)[1] : 'saida';
  const stories = args.flatMap(a => a.split(/[\s,;]+/)).filter(Boolean);
  const d = decidir(lerSituacoes(stories, saida));
  for (const [k, v] of Object.entries(d)) console.log(`${k}=${v}`);
}
