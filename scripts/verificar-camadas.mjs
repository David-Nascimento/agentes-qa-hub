#!/usr/bin/env node
// Confere a direção das dependências entre as camadas (AGENTS.md, docs/arquitetura.md):
//   cli, painel → agentes → integracoes, dados → core
// Uma camada só importa as de baixo. O front do painel (web/) não importa nada do Node.
// Roda no npm run check e no CI: uma importação na direção errada falha aqui, antes do review.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, dirname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// fileURLToPath, e não URL.pathname: no Windows o pathname vem como /E:/… e o resolve vira E:\E:\…
const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'src');
// o que cada camada pode importar (além dela mesma)
const PODE = {
  core: [],
  dados: ['core'],
  integracoes: ['core'],
  agentes: ['core', 'integracoes', 'dados'],
  cli: ['core', 'integracoes', 'dados', 'agentes', 'painel'],
  painel: ['core', 'dados'],
};

function arquivos(pasta) {
  return readdirSync(pasta).flatMap(n => {
    const c = join(pasta, n);
    if (statSync(c).isDirectory()) return n === 'web' ? [] : arquivos(c);
    return c.endsWith('.js') ? [c] : [];
  });
}

const camadaDe = caminho => relative(RAIZ, caminho).split(sep)[0];
const erros = [];
for (const arq of arquivos(RAIZ)) {
  const de = camadaDe(arq);
  const texto = readFileSync(arq, 'utf8');
  for (const m of texto.matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]/gm)) {
    const para = camadaDe(resolve(dirname(arq), m[1]));
    if (para === de || para.startsWith('..')) continue;
    if (!(PODE[de] || []).includes(para)) erros.push(`${relative(RAIZ, arq)} importa ${m[1]} (${de} → ${para})`);
  }
}
// o front do painel roda no navegador: sem import de módulo do Node nem de outra camada
for (const arq of arquivos(join(RAIZ, 'painel', 'web'))) {
  if (/^\s*import\s/m.test(readFileSync(arq, 'utf8'))) erros.push(`${relative(RAIZ, arq)}: o front do painel não importa módulos (scripts clássicos, ADR 0027)`);
}

if (erros.length) {
  console.error(`Camadas: ${erros.length} importação(ões) na direção errada (veja AGENTS.md):`);
  for (const e of erros) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log(`Camadas: ${arquivos(RAIZ).length} arquivos, todas as importações na direção certa.`);
