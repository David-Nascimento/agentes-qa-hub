// Caminho de arquivo a partir de import.meta.url só com fileURLToPath: URL.pathname no Windows vem como
// "/E:/pasta" e, passado ao path.resolve, vira "E:\E:\pasta" (o npm run check quebrou assim no Windows).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const arquivos = pasta => readdirSync(pasta).flatMap(n => {
  const c = join(pasta, n);
  if (statSync(c).isDirectory()) return n === 'node_modules' ? [] : arquivos(c);
  return /\.(m?js)$/.test(n) ? [c] : [];
});

test('nenhum arquivo usa new URL(import.meta.url).pathname como caminho', () => {
  const ruins = ['scripts', 'src', 'mock', 'test'].flatMap(arquivos)
    .filter(f => /URL\(\s*import\.meta\.url\s*\)\.pathname/.test(readFileSync(f, 'utf8')) && !f.endsWith('caminhos.test.js'));
  assert.deepEqual(ruins, []);
});
