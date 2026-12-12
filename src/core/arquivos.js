// Gravação segura dos arquivos de memória (ADR 0033).
//   - atômica: grava num .tmp e troca pelo arquivo; uma queda no meio não deixa o JSON pela metade.
//   - em fila por arquivo: duas stories em paralelo no mesmo processo não gravam ao mesmo tempo.
//   - mesclada: relê o arquivo na hora de gravar e aplica só as chaves que esta execução mudou,
//     então o aprendizado de uma story não apaga o da outra.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function gravarAtomico(arquivo, texto) {
  await mkdir(dirname(arquivo), { recursive: true });
  const tmp = `${arquivo}.${process.pid}.tmp`;
  await writeFile(tmp, texto);
  try {
    await rename(tmp, arquivo);
  } catch {
    // Windows com o arquivo aberto por outro programa (antivírus, OneDrive): grava direto
    await writeFile(arquivo, texto);
    await rename(tmp, `${tmp}.descartado`).catch(() => {});
  }
}

const filas = new Map(); // arquivo → promessa da última gravação
export function emFila(arquivo, fn) {
  const anterior = filas.get(arquivo) || Promise.resolve();
  const vez = anterior.catch(() => {}).then(fn);
  const fim = vez.catch(() => {});
  filas.set(arquivo, fim);
  fim.then(() => { if (filas.get(arquivo) === fim) filas.delete(arquivo); });
  return vez;
}

export async function lerJsonOu(arquivo, padrao) {
  try { return JSON.parse(await readFile(arquivo, 'utf8')); } catch { return padrao; }
}

// Puro: aplica em `atual` (o que está no disco agora) só as chaves que mudaram de `antes` para `depois`.
export function mesclarMudancas(atual, antes, depois) {
  const saida = { ...(atual || {}) };
  for (const k of new Set([...Object.keys(antes || {}), ...Object.keys(depois || {})])) {
    const a = JSON.stringify(antes?.[k]), d = JSON.stringify(depois?.[k]);
    if (a === d) continue;
    if (d === undefined) delete saida[k];
    else saida[k] = depois[k];
  }
  return saida;
}

// lê de novo, mescla as mudanças desta execução e grava, tudo na vez do arquivo
export function gravarMesclado(arquivo, antes, depois) {
  return emFila(arquivo, async () => {
    const final = mesclarMudancas(await lerJsonOu(arquivo, {}), antes, depois);
    await gravarAtomico(arquivo, JSON.stringify(final, null, 2));
    return final;
  });
}
