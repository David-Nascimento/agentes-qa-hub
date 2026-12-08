// Zeus: orquestra o fluxo completo.
//   Story (Jira) → Atena (cenários) → Hermes (casos no Zephyr) → Hefesto (Jenkins) → Hermes (resultados no ciclo)
// Grava em saida/<STORY>/ o .feature, o relatório em JSON e um resumo em Markdown.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gerarCenarios, montarFeature } from './atena.js';
import { criarHermes } from './hermes.js';
import { criarHefesto } from './hefesto.js';
import { logger } from '../lib/log.js';

// Casa cada caso do relatório do Jenkins com a chave do Zephyr: pela chave no nome (PROJ-T12) ou pelo nome do cenário.
const normalizar = s =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

export function casarResultados(cenarios, chaves, casosJenkins) {
  return cenarios.map(c => {
    const chave = chaves[c.id];
    const achado =
      casosJenkins.find(r => chave && new RegExp(`\\b${chave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(r.nome)) ||
      casosJenkins.find(r => normalizar(r.nome) === normalizar(c.nome));
    return {
      cenario: c.id,
      nome: c.nome,
      chave,
      status: achado ? achado.status : 'skip',
      duracao: achado?.duracao || 0,
      erro: achado?.erro || (achado ? '' : 'Cenário não encontrado no relatório do Jenkins'),
    };
  });
}

export function resumoMarkdown(r) {
  const icone = { pass: '✅', fail: '❌', skip: '⚪', blocked: '⛔' };
  const linhas = [
    `# ${r.story} — ${r.titulo}`,
    '',
    `- Build: ${r.build ? `${r.build.job} #${r.build.numero} (${r.build.resultado})` : 'não executado'}`,
    `- Ciclo Zephyr: ${r.ciclo || '—'}`,
    `- Resultado: ${r.totais.pass} ok · ${r.totais.fail} falha · ${r.totais.skip} sem resultado`,
    '',
    '| Caso | Cenário | Status | Tempo |',
    '| --- | --- | --- | --- |',
    ...r.resultados.map(x => `| ${x.chave || '—'} | ${x.nome} | ${icone[x.status] || ''} ${x.status} | ${x.duracao.toFixed(2)}s |`),
  ];
  const falhas = r.resultados.filter(x => x.erro);
  if (falhas.length) linhas.push('', '## Falhas', ...falhas.map(x => `- **${x.chave || x.cenario}**: ${x.erro}`));
  return linhas.join('\n') + '\n';
}

export async function executarFluxo(cfg, storyKey, { saida = 'saida', params = {} } = {}) {
  const log = logger('Zeus', cfg);
  const hermes = criarHermes(cfg);
  const hefesto = criarHefesto(cfg);
  const pasta = join(saida, storyKey);
  await mkdir(pasta, { recursive: true });

  log(`1/5 Lendo a story ${storyKey}`);
  const story = await hermes.lerStory(storyKey);

  log('2/5 Atena gerando cenários');
  const gerado = gerarCenarios(story);
  if (!gerado.cenarios.length) throw new Error(`Zeus: a story ${storyKey} não tem "Critérios de aceite" para virar cenário`);
  logger('Atena', cfg)(`${gerado.cenarios.length} cenário(s); ${gerado.cenarios.filter(c => c.revisar).length} para revisar`);

  log('3/5 Hermes criando os casos no Zephyr');
  const chaves = await hermes.criarCasos(gerado.cenarios, story.key);
  const feature = montarFeature(gerado, chaves);
  await writeFile(join(pasta, `${storyKey}.feature`), feature);

  log(`4/5 Hefesto executando ${cfg.jenkins.job}`);
  const build = await hefesto.executar(cfg.jenkins.job, params);

  log('5/5 Hermes gravando os resultados no ciclo');
  const resultados = casarResultados(gerado.cenarios, chaves, build.casos);
  if (!build.simulado) {
    for (const r of resultados) {
      if (!r.chave) continue;
      const comentario = `${build.job} #${build.numero}${r.erro ? ` — ${r.erro.slice(0, 200)}` : ''}`;
      await hermes.gravarResultado(r.chave, r, { comentario });
    }
  }

  const totais = { pass: 0, fail: 0, skip: 0, blocked: 0 };
  for (const r of resultados) totais[r.status] = (totais[r.status] || 0) + 1;
  const relatorio = {
    story: story.key,
    titulo: story.titulo,
    ciclo: cfg.zephyr.cycle,
    build: build.simulado ? null : { job: build.job, numero: build.numero, resultado: build.resultado, url: build.url },
    totais,
    resultados,
    geradoEm: new Date().toISOString(),
  };
  await writeFile(join(pasta, 'relatorio.json'), JSON.stringify(relatorio, null, 2));
  await writeFile(join(pasta, 'resumo.md'), resumoMarkdown(relatorio));
  log(`Pronto: ${totais.pass} ok, ${totais.fail} falha, ${totais.skip} sem resultado → ${pasta}`);
  return relatorio;
}
