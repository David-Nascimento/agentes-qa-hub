// Lê a página do painel como o navegador carrega: o HTML, o estilo e os scripts na ordem das tags.
import { readFile } from 'node:fs/promises';

export async function lerPainel() {
  const web = new URL('../../src/painel/web/', import.meta.url);
  const html = await readFile(new URL('index.html', web), 'utf8');
  const nomes = [...html.matchAll(/<script src="\/web\/(js\/[a-z]+\.js)"><\/script>/g)].map(m => m[1]);
  const partes = await Promise.all(nomes.map(n => readFile(new URL(n, web), 'utf8')));
  const css = await readFile(new URL('estilo.css', web), 'utf8');
  const script = partes.join('\n');
  return { html, css, script, nomes, tudo: `${html}\n${css}\n${script}`, arquivos: Object.fromEntries(nomes.map((n, i) => [n, partes[i]])) };
}
