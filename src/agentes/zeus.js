// Zeus: orquestra o fluxo completo.
//   Story (Jira) → Atena (cenários) → Hermes (casos no Zephyr) → Hefesto (Jenkins) → Hermes (resultados no ciclo)
// Grava em saida/<STORY>/ o .feature, o relatório em JSON e um resumo em Markdown.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  avaliarCriterios,
  criteriosDaStory,
  gerarCenarios,
  anotarFeature,
  gerarCenariosComIA,
  lerFeature,
  montarFeature,
  montarCasosJson,
  montarStoryJson,
  relatorioAvaliacao,
} from './atena/index.js';
import { criarIA } from '../integracoes/ia.js';
import { criarHermes } from './hermes.js';
import { criarHefesto } from './hefesto.js';
import { logger } from '../core/log.js';
import { emitir } from '../core/eventos.js';
import { ErroEtapa, erroCom } from '../core/erros.js';
import { conferirConfiguracao, criarTemis } from './temis.js';
import { existsSync } from 'node:fs';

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
      tipo: c.tipo || 'positivo',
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
    `- Cenários gerados por: ${r.cenariosPor || 'regras'}`,
    ...(r.qualidadeCriterios
      ? [`- Qualidade dos critérios: ${r.qualidadeCriterios.pontos}/100 (${r.qualidadeCriterios.vagos} vago(s); veja avaliacao-criterios.md)`]
      : []),
    `- Resultado: ${r.totais.pass} ok · ${r.totais.fail} falha · ${r.totais.skip} sem resultado`,
    '',
    '| Caso | Cenário | Tipo | Status | Tempo |',
    '| --- | --- | --- | --- | --- |',
    ...r.resultados.map(x => `| ${x.chave || '—'} | ${x.nome} | ${x.tipo || 'positivo'} | ${icone[x.status] || ''} ${x.status} | ${x.duracao.toFixed(2)}s |`),
  ];
  const falhas = r.resultados.filter(x => x.erro);
  if (falhas.length) linhas.push('', '## Falhas', ...falhas.map(x => `- **${x.chave || x.cenario}**: ${x.erro}`));
  return linhas.join('\n') + '\n';
}

// Fluxo completo. Se algo falhar, o erro sai resumido e diz qual etapa e qual agente falharam (ErroEtapa).
export async function executarFluxo(cfg, storyKey, opcoes = {}) {
  const atual = { n: 0, agente: 'Zeus', acao: `preparar o fluxo da ${storyKey}` };
  const temis = criarTemis(cfg, storyKey, { saida: opcoes.saida || 'saida' }); // supervisora: prazos, portão de revisão e escalada
  // antes de tudo: falta no .env para aqui, sem ler, criar ou disparar nada
  const faltas = conferirConfiguracao(cfg, { feature: opcoes.feature, existe: existsSync });
  if (faltas.length) {
    const erro = new ErroEtapa({ n: 0, agente: 'Têmis', acao: 'conferir o .env antes de começar' }, Object.assign(new Error(`Falta configurar: ${faltas.join('; ')}`), { categoria: 'configuracao', acao: 'Ajuste o .env (veja docs/configuracao.md) e rode de novo. Nada foi lido, criado ou executado.' }));
    emitir(cfg, { agente: 'Têmis', tipo: 'erro', story: storyKey, etapa: null, msg: erro.message });
    erro.emitido = true;
    erro.escalada = temis.escalar(erro);
    throw erro;
  }
  try {
    const r = await fluxo(cfg, storyKey, opcoes, atual, temis);
    temis.encerrar();
    return r;
  } catch (e) {
    const erro = e instanceof ErroEtapa ? e : new ErroEtapa(atual, e);
    emitir(cfg, { agente: erro.agente, tipo: 'erro', story: storyKey, etapa: erro.etapa || null, msg: `${erro.etapa ? `Etapa ${erro.etapa}/5 · ` : ''}${erro.acao}: ${erro.message}` });
    erro.emitido = true;
    erro.escalada = temis.escalar(erro);
    throw erro;
  }
}

async function fluxo(cfg, storyKey, { saida = 'saida', params = {}, feature = null } = {}, atual, temis) {
  const log = logger('Zeus', cfg);
  const hermes = criarHermes(cfg);
  const hefesto = criarHefesto(cfg);
  const pasta = join(saida, storyKey);
  await mkdir(pasta, { recursive: true });

  // etapa: diz ao painel qual agente está trabalhando agora
  const etapa = (n, agente, texto, acao) => {
    Object.assign(atual, { n, agente, acao });
    temis.iniciarEtapa(n, agente);
    log(`${n}/5 ${texto}`);
    emitir(cfg, { agente: 'Zeus', tipo: 'etapa', story: storyKey, etapa: n, ativo: agente, msg: texto });
  };
  emitir(cfg, { agente: 'Zeus', tipo: 'fluxo_inicio', story: storyKey, dryRun: cfg.dryRun, job: cfg.jenkins.job, feature: feature || null });
  etapa(1, 'Hermes', `Lendo a story ${storyKey}`, `ler a story ${storyKey} no Jira`);
  const story = await hermes.lerStory(storyKey);

  emitir(cfg, { agente: 'Hermes', tipo: 'story', story: storyKey, titulo: story.titulo });
  etapa(2, 'Atena', 'Atena avaliando os critérios e gerando cenários', 'avaliar os critérios e montar os cenários');
  const atena = logger('Atena', cfg);
  const avaliacao = avaliarCriterios(criteriosDaStory(story));
  await writeFile(join(pasta, 'avaliacao-criterios.md'), relatorioAvaliacao(story, avaliacao));
  await writeFile(join(pasta, 'story.json'), JSON.stringify(montarStoryJson(story, avaliacao), null, 2)); // para o QA Automation Kit
  emitir(cfg, { agente: 'Atena', tipo: 'avaliacao', story: storyKey, pontos: avaliacao.pontos, vagos: avaliacao.vagos, total: avaliacao.total });
  if (!avaliacao.semCriterios) {
    atena(`Critérios: ${avaliacao.pontos}/100 · ${avaliacao.ok} ok · ${avaliacao.atencao} atenção · ${avaliacao.vagos} vago(s)`);
    avaliacao.itens.forEach((it, i) => {
      if (it.nota === 'vago') atena(`  ${i + 1}. vago: ${it.problemas.filter(p => p.gravidade === 'alta').map(p => p.detalhe).join('; ')}`);
    });
  }
  let gerado;
  let textoRevisado = null;
  if (feature) {
    // .feature revisado pelo QA ou pela IDE: é a fonte da verdade, nada é gerado de novo
    textoRevisado = await readFile(feature, 'utf8');
    gerado = lerFeature(textoRevisado, story.key);
    if (gerado.storyDaFeature && gerado.storyDaFeature !== story.key) {
      throw erroCom(`Zeus: o arquivo ${feature} é da story ${gerado.storyDaFeature}, não da ${story.key}`, 'dados', 'Use o .feature da story certa ou corrija a tag da story no arquivo.');
    }
    gerado.avisos.forEach(a => atena(`aviso: ${a}`));
    if (!gerado.cenarios.length) throw erroCom(`Zeus: nenhum cenário válido em ${feature}`, 'dados', 'Cada cenário precisa de "Cenário:" e passos Dado/Quando/Então em português.');
    if (avaliacao.vagos > 0) atena('Critérios vagos na story; seguindo com os cenários revisados');
    atena(`${gerado.cenarios.length} cenário(s) do arquivo revisado; ${gerado.cenarios.filter(c => c.chave).length} já com caso no Zephyr`);
  } else {
    if (cfg.bloquearVagos && avaliacao.vagos > 0) {
      atena(`Fluxo parado (ATENA_BLOQUEAR_VAGOS=true): ajuste a story. Detalhes em ${join(pasta, 'avaliacao-criterios.md')}`);
      temis.encerrar();
      emitir(cfg, { agente: 'Zeus', tipo: 'fluxo_fim', story: storyKey, bloqueado: true, totais: { pass: 0, fail: 0, skip: 0 } });
      return { story: story.key, titulo: story.titulo, bloqueado: true, avaliacao, totais: { pass: 0, fail: 0, skip: 0, blocked: 0 }, resultados: [] };
    }
    const ia = criarIA(cfg);
    gerado = ia ? await gerarCenariosComIA(story, ia, { max: cfg.ia.max, log: atena }) : gerarCenarios(story);
    if (!gerado.cenarios.length) throw erroCom(`Zeus: a story ${storyKey} não tem critérios de aceite`, 'dados', 'Peça ao PO a seção "Critérios de aceite" na story, ou aponte o campo próprio em JIRA_CAMPO_CRITERIOS.');
    atena(`${gerado.cenarios.length} cenário(s) por ${gerado.origem}; ${gerado.cenarios.filter(c => c.revisar).length} para revisar`);
  }

  // cenário que já tem caso (tag @PROJ-T12) reaproveita o caso: nada de duplicado no Zephyr
  const existentes = Object.fromEntries(gerado.cenarios.filter(c => c.chave).map(c => [c.id, c.chave]));
  const novos = gerado.cenarios.filter(c => !c.chave);
  emitir(cfg, { agente: 'Atena', tipo: 'cenarios', story: storyKey, total: gerado.cenarios.length, origem: textoRevisado !== null ? 'revisado' : gerado.origem });

  // portão da Têmis: nada vai para o Zephyr sem passar pelas regras (e, fora da máquina local, por uma pessoa)
  const portao = await temis.portao({ pastaStory: pasta, cenarios: gerado.cenarios, novos, avaliacao, revisado: textoRevisado !== null });
  if (!portao.liberado) {
    temis.encerrar();
    emitir(cfg, { agente: 'Zeus', tipo: 'fluxo_fim', story: storyKey, titulo: story.titulo, bloqueado: true, motivo: portao.aguardando ? 'aprovacao' : 'revisao', pontos: avaliacao.pontos, totais: { pass: 0, fail: 0, skip: 0 } });
    return {
      story: story.key, titulo: story.titulo, bloqueado: true, aguardandoAprovacao: portao.aguardando, revisao: portao.revisao,
      avaliacao, totais: { pass: 0, fail: 0, skip: 0, blocked: 0 }, resultados: [],
    };
  }
  etapa(3, 'Hermes', `Hermes criando os casos no Zephyr (${novos.length} novo(s), ${Object.keys(existentes).length} reaproveitado(s))`, 'criar os casos no Zephyr');
  const criadas = novos.length ? await hermes.criarCasos(novos, story.key) : {};
  const chaves = { ...existentes, ...criadas };
  emitir(cfg, { agente: 'Hermes', tipo: 'casos', story: storyKey, novos: Object.keys(criadas).length, reaproveitados: Object.keys(existentes).length });
  // cenário → chave do caso: o QA Automation Kit põe a tag @PROJ-T… em cada teste automatizado
  await writeFile(join(pasta, 'casos.json'), JSON.stringify(montarCasosJson(story.key, cfg.zephyr.cycle, gerado.cenarios, chaves, criadas), null, 2));
  if (textoRevisado !== null) {
    const anotado = anotarFeature(textoRevisado, gerado.cenarios, criadas);
    if (cfg.dryRun) {
      // chaves simuladas não podem ir para o arquivo revisado
      await writeFile(join(pasta, `${storyKey}.dry-run.feature`), anotado);
    } else {
      await writeFile(feature, anotado);
      if (join(pasta, `${storyKey}.feature`) !== join(feature)) await writeFile(join(pasta, `${storyKey}.feature`), anotado);
      if (novos.length) log(`Chaves dos casos novos gravadas em ${feature}`);
    }
  } else {
    await writeFile(join(pasta, `${storyKey}.feature`), montarFeature(gerado, chaves));
  }

  etapa(4, 'Hefesto', `Hefesto executando ${cfg.jenkins.job}`, `executar o job ${cfg.jenkins.job || '(JENKINS_JOB vazio)'} no Jenkins`);
  const build = await hefesto.executar(cfg.jenkins.job, params);
  emitir(cfg, {
    agente: 'Hefesto',
    tipo: 'build',
    story: storyKey,
    job: build.job,
    numero: build.numero ?? null,
    resultado: build.simulado ? 'SIMULADO' : build.resultado,
    pass: build.casos.filter(c => c.status === 'pass').length,
    fail: build.casos.filter(c => c.status === 'fail').length,
  });

  etapa(5, 'Hermes', 'Hermes gravando os resultados no ciclo', `gravar os resultados no ciclo ${cfg.zephyr.cycle || '(ZEPHYR_CYCLE vazio)'}`);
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
    cenariosPor: textoRevisado !== null ? `revisado:${feature}` : gerado.origem,
    qualidadeCriterios: { pontos: avaliacao.pontos, ok: avaliacao.ok, atencao: avaliacao.atencao, vagos: avaliacao.vagos },
    build: build.simulado ? null : { job: build.job, numero: build.numero, resultado: build.resultado, url: build.url },
    totais,
    resultados,
    geradoEm: new Date().toISOString(),
  };
  await writeFile(join(pasta, 'relatorio.json'), JSON.stringify(relatorio, null, 2));
  await writeFile(join(pasta, 'resumo.md'), resumoMarkdown(relatorio));
  log(`Pronto: ${totais.pass} ok, ${totais.fail} falha, ${totais.skip} sem resultado → ${pasta}`);
  emitir(cfg, {
    agente: 'Zeus',
    tipo: 'fluxo_fim',
    story: storyKey,
    titulo: story.titulo,
    totais,
    pontos: avaliacao.pontos,
    build: relatorio.build ? `${relatorio.build.job} #${relatorio.build.numero}` : 'simulado',
  });
  return relatorio;
}
