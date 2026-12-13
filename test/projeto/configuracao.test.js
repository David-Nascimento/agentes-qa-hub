// Toda variável que o código lê está num dos exemplos de infra/env (ADR 0038): o enxuto (.env.example, o
// mínimo para rodar) ou o completo (.env.completo.example, por agente). Variável nova sem exemplo falha aqui.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const arquivos = pasta => readdirSync(pasta).flatMap(n => {
  const c = join(pasta, n);
  return statSync(c).isDirectory() ? arquivos(c) : n.endsWith('.js') ? [c] : [];
});
const DO_SISTEMA = new Set(['USER', 'USERNAME']);
const declaradas = texto => new Set([...texto.matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map(m => m[1]));

test('toda variável lida pelo código está em infra/env/.env.example ou .env.completo.example', () => {
  const enxuto = readFileSync('infra/env/.env.example', 'utf8');
  const completo = readFileSync('infra/env/.env.completo.example', 'utf8');
  const todas = new Set([...declaradas(enxuto), ...declaradas(completo)]);
  const config = readFileSync('src/core/config.js', 'utf8');
  const lidas = new Set([
    ...[...config.matchAll(/\be\.([A-Z][A-Z0-9_]+)/g)].map(m => m[1]),
    ...arquivos('src').flatMap(f => [...readFileSync(f, 'utf8').matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)].map(m => m[1])),
  ].filter(n => !DO_SISTEMA.has(n)));
  const faltando = [...lidas].filter(n => !todas.has(n)).sort();
  assert.deepEqual(faltando, [], `documente no .env.completo.example: ${faltando.join(', ')}`);
  // sufixos por camada (EXECUTOR_<CAMADA>_X) aparecem explicados no completo
  for (const [, s] of config.matchAll(/v\('([A-Z_]+)'\)/g)) assert.match(completo, new RegExp(`_${s}\\b`), `sufixo _${s} por camada`);
});

test('o exemplo enxuto é curto, aponta para o mock e não repete o completo', () => {
  const enxuto = readFileSync('infra/env/.env.example', 'utf8');
  const completo = readFileSync('infra/env/.env.completo.example', 'utf8');
  const ativas = [...enxuto.matchAll(/^([A-Z][A-Z0-9_]+)=(.*)$/gm)];
  assert.ok(ativas.length <= 15, `o mínimo cabe em 15 variáveis (tem ${ativas.length})`);
  for (const [, , v] of ativas.filter(([, n]) => /_URL$/.test(n))) assert.match(v, /localhost:8089/, 'por padrão, o mock');
  for (const n of declaradas(enxuto)) assert.ok(!new RegExp(`^${n}=`, 'm').test(completo), `${n} ativa nos dois`);
  assert.doesNotMatch(completo, /^[A-Z][A-Z0-9_]+=/m, 'no completo tudo vem comentado: o padrão já vale');
});
