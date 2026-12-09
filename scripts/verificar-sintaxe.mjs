// Sintaxe de todos os arquivos JavaScript do projeto (src, mock, scripts, test) com node --check.
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const arquivos = [];
const andar = pasta => {
  for (const nome of readdirSync(pasta)) {
    const caminho = join(pasta, nome);
    if (statSync(caminho).isDirectory()) andar(caminho);
    else if (/\.m?js$/.test(nome)) arquivos.push(caminho);
  }
};
['src', 'mock', 'scripts', 'test'].forEach(andar);

const falhas = arquivos.filter(f => spawnSync(process.execPath, ['--check', f], { stdio: 'inherit' }).status !== 0);
console.log(`Sintaxe: ${arquivos.length} arquivos, ${falhas.length ? `${falhas.length} com erro` : 'tudo certo'}.`);
process.exitCode = falhas.length ? 1 : 0;
