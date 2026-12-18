// Zeus: orquestra o fluxo completo.
//   Story (Jira) → Atena (cenários) → Hermes (casos no Zephyr) → Hefesto (Jenkins) → Hermes (resultados no ciclo)
// Grava em saida/<STORY>/ o .feature, o relatório em JSON e um resumo em Markdown.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  criarMetis,
  criarNice,
  anotarFeature,
  lerFeature,
  montarFeature,
  montarCasosJson,
  montarStoryJson,
  relatorioAvaliacao,
} from './atena/index.js';
import { criarIA } from '../integracoes/ia.js';
import { criarHermes } from './hermes.js';
import { cfgDaCamada, criarHefesto, descreverExecutor } from './hefesto.js';
import { coberturaMarkdown, criarIris, jobDinamico, jobNaPasta, planoMarkdown, resolverJobs, slugDoComponente } from './iris.js';
import { ehPastaDoJenkins } from '../integracoes/jenkins.js';
import { bugsMarkdown, candidatosABug, criarMnemosine, frase, rascunhoDeBug, triagemMarkdown, ROTULO } from './mnemosine.js';
import { logger } from '../core/log.js';
import { comStory, emitir, storyAtual } from '../core/eventos.js';
import { ErroEtapa, erroCom, orientar, resumirErro } from '../core/erros.js';
import { conferirConfiguracao, criarTemis, faltasDaCamada } from './temis.js';
import { ehChaveDeStory } from '../core/config.js';
import { criarTalos, talosMarkdown } from './talos.js';
import { agentesDoPonto, agentesMarkdown, chamarAgente, erroDoAgente, lerRegistro, montarEntrada, PONTOS } from './jano.js';
import { existsSync } from 'node:fs';
import { lerJsonOu } from '../core/arquivos.js';

// Casa cada caso do relatório do Jenkins com a chave do Zephyr: pela chave no nome (PROJ-T12) ou pelo nome do cenário.
const normalizar = s =>
  String(s)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();

// Casa cada cenário com o resultado: pela chave no nome do teste (PROJ-T12…), pelo nome igual
// ou pelo nome no fim do título (Playwright e Cypress põem o describe antes: "Login › PROJ-T12 …").
// Formas do nome de um teste no relatório, para casar com o nome do cenário (ADR 0019):
// Karate "[1.1:7] Nome", "Cenário: Nome", outline "Nome [2]" / "#2" / "(example 2)",
// Playwright "arquivo > describe > Nome", Cypress "Feature -- Nome", pytest "arquivo::test_nome_do_teste".
export function variantesDoTeste(nome) {
  let n = String(nome || '').trim();
  n = n.replace(/^\[[\d.:]+\]\s*/, '');
  n = n.replace(/^(esquema do cen[aá]rio|cen[aá]rio|scenario outline|scenario)\s*:\s*/i, '');
  n = n.replace(/\s*(\[\d+\]|#\d+|\((example|exemplo) \d+\))\s*$/i, '');
  const ultimo = n.split(/\s+(?:>|›|--)\s+|::/).pop().trim();
  const py = ultimo.replace(/^test_?/i, '').replace(/_/g, ' ');
  return [...new Set([n, ultimo, py].map(normalizar).filter(Boolean))];
}

// Esquema do Cenário (ADR 0029): o relatório traz uma linha por exemplo, com o nome igual ("Login [2]")
// ou com os valores no lugar de <coluna> ("Login como admin"). Todas valem para o mesmo caso.
export function casaEsquema(alvo, formas) {
  const partes = alvo.split(/<[^>]+>/);
  if (partes.length === 1) return formas.includes(alvo) || (alvo.length > 8 && formas.some(f => f.endsWith(alvo)));
  const re = new RegExp(`(^|\\s)${partes.map(p => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.+?')}$`);
  return formas.includes(alvo) || formas.some(f => re.test(f));
}
// o caso do esquema passa só se todas as linhas passaram; o comentário diz quantas
export function juntarExemplos(c, chave, achados, onde = 'Jenkins') {
  const conta = { pass: 0, fail: 0, skip: 0, blocked: 0 };
  for (const r of achados) conta[r.status] = (conta[r.status] || 0) + 1;
  const esperado = c.exemplos?.linhas?.length || 0;
  const falhas = achados.filter(r => r.status === 'fail');
  const faltam = esperado > achados.length ? esperado - achados.length : 0;
  const pendentes = achados.filter(r => !['pass', 'fail'].includes(r.status));
  const status = !achados.length ? 'skip'
    : conta.fail ? 'fail'
      : conta.blocked || faltam ? 'blocked'
        : pendentes.length ? 'skip'
          : conta.pass === achados.length ? 'pass' : 'skip';
  const avisos = [];
  if (falhas.length) avisos.push(`${falhas.length} de ${achados.length} exemplo(s) falharam: ${falhas[0].erro || falhas[0].nome}`);
  if (faltam) avisos.push(`${faltam} de ${esperado} exemplo(s) esperados não apareceram no relatório do ${onde}`);
  if (pendentes.length) avisos.push(`${pendentes.length} exemplo(s) sem aprovação (skip, blocked ou status desconhecido)`);
  return {
    cenario: c.id, tipo: c.tipo || 'positivo', nome: c.nome, chave, status,
    encontrado: achados.length > 0,
    teste: achados.length ? `${achados.length} exemplo(s)` : null,
    duracao: achados.reduce((s, r) => s + (r.duracao || 0), 0),
    erro: !achados.length ? `Esquema não encontrado no relatório do ${onde}` : avisos.join('; '), 
    exemplos: { total: achados.length, esperado, ...conta, ...(faltam ? { faltam } : {}) },
    testes: achados.map(r => r.nome),
  };
}

// casa cada cenário com um teste do relatório: chave no nome/classe (qualquer caixa) > nome igual > nome no fim
export function casarResultados(cenarios, chaves, casosJenkins, onde = 'Jenkins') {
  const formas = casosJenkins.map(r => variantesDoTeste(r.nome));
  // um teste com o nome exato de um cenário simples é dele, não de um esquema parecido
  const simples = new Set(cenarios.filter(c => !c.esquema).map(c => normalizar(c.nome)));
  const deSimples = formas.map(f => f.some(x => simples.has(x)));
  return cenarios.map(c => {
    const chave = chaves[c.id];
    const alvo = normalizar(c.nome);
    const reChave = chave ? new RegExp(`(^|[^A-Za-z0-9])${chave.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^0-9])`, 'i') : null;
    const porChave = r => reChave && reChave.test(`${r.nome} ${r.classe || ''} ${r.nome.replace(/_/g, '-')} ${(r.classe || '').replace(/_/g, '-')}`);
    if (c.esquema) return juntarExemplos(c, chave, casosJenkins.filter((r, i) => porChave(r) || (!deSimples[i] && casaEsquema(alvo, formas[i]))), onde);
    const achado =
      casosJenkins.find(porChave) ||
      casosJenkins.find((r, i) => formas[i].includes(alvo)) ||
      casosJenkins.find((r, i) => alvo.length > 8 && formas[i].some(f => f.endsWith(alvo)));
    return {
      cenario: c.id,
      tipo: c.tipo || 'positivo',
      nome: c.nome,
      chave,
      status: achado ? achado.status : 'skip',
      encontrado: !!achado,
      teste: achado?.nome || null,
      duracao: achado?.duracao || 0,
      erro: achado?.erro || (achado ? '' : `Cenário não encontrado no relatório do ${onde}`),
    };
  });
}

export function resumoMarkdown(r) {
  const icone = { pass: '✅', fail: '❌', skip: '⚪', blocked: '⛔' };
  const linhas = [
    `# ${r.story} — ${r.titulo}`,
    '',
    `- Execução: ${r.build ? `${r.build.job}${r.build.numero != null ? ` #${r.build.numero}` : ''} (${r.build.resultado})` : 'não executada'}`,
    `- Ciclo Zephyr: ${r.ciclo || '—'}${r.parcial === 'executar' ? ' (tarefa "executar": resultados não gravados no ciclo)' : ''}`,
    `- Cenários gerados por: ${r.cenariosPor || 'regras'}`,
    ...(r.qualidadeCriterios
      ? [`- Qualidade dos critérios: ${r.qualidadeCriterios.pontos}/100 (${r.qualidadeCriterios.vagos} vago(s); veja avaliacao-criterios.md)`]
      : []),
    `- Resultado: ${r.totais.pass} ok · ${r.totais.fail} falha · ${r.totais.skip} sem resultado`,
    ...(r.build && r.cenariosSemResultado ? [`- ⚠ ${r.cenariosSemResultado} cenário(s) esperado(s) sem resultado no relatório: a execução não é aprovada sem evidência de cada cenário`] : []),
    ...(r.build && (r.relatorioVelho || []).length ? [`- ⚠ JUnit de outra execução (${r.relatorioVelho.slice(0, 3).join(', ')}): gravado antes do comando ou velho demais, não é evidência desta execução`] : []),
    ...(r.build && r.cenariosSuspeitos ? [`- ⚠ ${r.cenariosSuspeitos} cenário(s) aprovado(s) em tempo zero, rápido demais para chegar ao serviço: ${(r.suspeitos || []).slice(0, 5).join('; ')}`] : []),
    '',
    '| Caso | Cenário | Tipo | Status | Tempo |',
    '| --- | --- | --- | --- | --- |',
    ...r.resultados.map(x => `| ${x.chave || '—'} | ${x.nome}${x.exemplos ? ` (esquema: ${x.exemplos.pass}/${Math.max(x.exemplos.esperado || 0, x.exemplos.total)} exemplos ok)` : ''} | ${x.tipo || 'positivo'} | ${icone[x.status] || ''} ${x.status} | ${x.duracao.toFixed(2)}s |`),
  ];
  if (r.testesSemCenario?.length) {
    linhas.push('', `## Testes do relatório que não casaram com nenhum cenário (${r.testesSemCenario.length})`, '',
      'Cenário sem resultado costuma ser nome diferente entre o `.feature` e o teste. Ponha a chave do caso (ex.: PROJ-T123) no nome do teste ou deixe os nomes iguais.', '',
      ...r.testesSemCenario.slice(0, 15).map(n => `- ${n}`));
  }
  const falhas = r.resultados.filter(x => x.erro);
  if (falhas.length) linhas.push('', '## Falhas', ...falhas.map(x => `- **${x.chave || x.cenario}**${x.triagem ? ` (${ROTULO[x.triagem.tipo]})` : ''}: ${x.erro}`));
  if (r.plano) linhas.push(planoMarkdown(r.plano));
  if (r.cobertura) linhas.push(coberturaMarkdown(r.resultados, r.cobertura));
  const tri = triagemMarkdown(r.resultados);
  if (tri) linhas.push(tri);
  for (const t of r.talos || []) linhas.push('', talosMarkdown(t, { nivel: 2, titulo: `Regressões · Talos${t.camada ? ` (${t.camada})` : ''}`, de: t.de, para: t.para, motivo: t.motivo }).trimEnd());
  const ag = agentesMarkdown(r.agentes);
  if (ag) linhas.push(ag);
  return linhas.join('\n') + '\n';
}

// Fluxo completo. Se algo falhar, o erro sai resumido e diz qual etapa e qual agente falharam (ErroEtapa).
export async function executarFluxo(cfg, storyKey, opcoes = {}) {
  // a chave vira pasta em saida/: fora do formato do Jira, para antes de qualquer arquivo ou chamada
  if (!ehChaveDeStory(storyKey)) throw erroCom(`Zeus: "${String(storyKey).slice(0, 60)}" não é uma chave de story (ex.: PROJ-101)`, 'configuracao', 'Use a chave do Jira: letras maiúsculas, hífen e número.');
  // cada story roda no seu contexto: eventos e logs saem com a story certa (ADR 0024)
  if (storyAtual() !== storyKey) return comStory(storyKey, () => executarFluxo(cfg, storyKey, opcoes), { varias: !!opcoes.varias });
  const atual = { n: 0, agente: 'Zeus', acao: `preparar o fluxo da ${storyKey}` };
  const temis = criarTemis(cfg, storyKey, { saida: opcoes.saida || 'saida' }); // supervisora: prazos, portão de revisão e escalada
  // antes de tudo: falta no .env para aqui, sem ler, criar ou disparar nada
  // com várias camadas, as camadas são conferidas depois do plano da Íris (só as escolhidas); um pedido --camadas já vale aqui
  const pedido = Array.isArray(opcoes.camadas) ? opcoes.camadas : null;
  const faltas = conferirConfiguracao(cfg, { feature: opcoes.feature, existe: existsSync, camadas: cfg.camadas?.length ? (pedido || []) : null, ate: opcoes.ate });
  if (faltas.length) {
    const erro = new ErroEtapa({ n: 0, agente: 'Têmis', acao: 'conferir o .env antes de começar' }, Object.assign(new Error(`Falta configurar: ${faltas.join('; ')}`), { categoria: 'configuracao', acao: 'Ajuste o .env (veja docs/configuracao.md) e rode de novo. Nada foi lido, criado ou executado.' }));
    emitir(cfg, { agente: 'Têmis', tipo: 'erro', story: storyKey, etapa: null, categoria: 'configuracao', msg: erro.message });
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
    // categoria e job ajudam o painel a saber quando o incidente foi resolvido (ADR 0024)
    const { categoria } = orientar(erro.cause || erro, { etapa: erro.etapa, cfg, story: storyKey });
    emitir(cfg, { agente: erro.agente, tipo: 'erro', story: storyKey, etapa: erro.etapa || null, categoria, job: atual.job || cfg.jenkins?.job || null, msg: `${erro.etapa ? `Etapa ${erro.etapa}/5 · ` : ''}${erro.acao}: ${erro.message}` });
    erro.emitido = true;
    erro.escalada = temis.escalar(erro);
    throw erro;
  }
}

// Até onde o fluxo vai (ADR 0026): cada tarefa inclui as anteriores.
// cenarios = etapas 1 e 2 (só gera e avalia, nada vai para o Zephyr) · casos = até criar os casos ·
// executar = roda os testes e mostra o resultado sem gravar no ciclo · gravar (ou tudo) = o fluxo inteiro.
export const TAREFAS = ['cenarios', 'casos', 'executar', 'gravar'];
const nivel = t => TAREFAS.indexOf(t === 'tudo' ? 'gravar' : t);

async function fluxo(cfg, storyKey, { saida = 'saida', params = {}, feature = null, camadas: pedidoCamadas = null, registro: registroDado = null, ate = 'gravar', agentes: soAgentes = null, retomada = null, retomando = false } = {}, atual, temis) {
  // retomada (ADR 0026): o que cada etapa já produziu num pedido anterior que caiu no meio
  const ponto = { ler: n => (retomada ? retomada.ler(n) : null), gravar: (n, d) => retomada?.gravar(n, d) };
  const ateN = nivel(ate);
  if (ateN < 0) throw erroCom(`Zeus: tarefa desconhecida "${ate}"`, 'configuracao', `Use uma destas: ${TAREFAS.join(', ')} ou tudo.`);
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
  // agentes registrados (Jano, ADR 0025): o Zeus recebe todos e chama cada um no ponto certo do fluxo
  const registroTodo = registroDado || (cfg.registro?.pasta ? await lerRegistro(cfg.registro.pasta) : { agentes: [], avisos: [] });
  // pedido com nomes de agentes nas tarefas: só esses entram (os outros do registro ficam de fora)
  const registro = soAgentes ? { ...registroTodo, agentes: registroTodo.agentes.filter(a => soAgentes.includes(a.nome.toLowerCase())) } : registroTodo;
  const jano = logger('Jano', cfg);
  for (const a of registro.avisos || []) jano(`registro ignorado: ${a}`);
  const pareceres = [];
  async function agentesNoPonto(ponto, dados) {
    for (const def of agentesDoPonto(registro, ponto, dados.story)) {
      Object.assign(atual, { n: PONTOS[ponto].etapa, agente: def.nome, acao: `ouvir o agente ${def.nome} (${def.papel})` });
      jano(`${def.nome} (${def.papel}) entra depois de ${PONTOS[ponto].depois}`);
      emitir(cfg, { agente: 'Jano', tipo: 'trabalho_inicio', story: storyKey, para: def.nome, de: PONTOS[ponto].de, ponto, papel: def.papel, cor: def.cor });
      const r = await chamarAgente(def, montarEntrada(def, ponto, { ...dados, dryRun: cfg.dryRun, pasta }));
      logger(def.nome, cfg)(`${r.status}: ${r.resumo} (${(r.ms / 1000).toFixed(1).replace('.', ',')} s)`);
      emitir(cfg, { agente: def.nome, tipo: 'trabalho', story: storyKey, ponto, status: r.status, resumo: r.resumo, itens: r.itens.length });
      pareceres.push({ agente: def.nome, papel: def.papel, ponto, ...r });
      if (r.status === 'falha' && def.bloqueia) throw erroDoAgente(def, r);
    }
  }
  // fim antecipado pedido nas tarefas (ADR 0026): encerra a supervisão e avisa o painel
  const parar = (tarefa, x) => {
    temis.encerrar();
    log(`Tarefa "${tarefa}" concluída: o fluxo para aqui, como pedido`);
    emitir(cfg, { agente: 'Zeus', tipo: 'fluxo_fim', story: storyKey, titulo: x.story.titulo, parcial: tarefa, totais: { pass: 0, fail: 0, skip: 0 } });
    return { story: storyKey, titulo: x.story.titulo, parcial: tarefa, avaliacao: x.avaliacao, cenarios: x.cenarios, casos: x.casos || null, totais: { pass: 0, fail: 0, skip: 0, blocked: 0 }, resultados: [], ...(pareceres.length ? { agentes: pareceres } : {}) };
  };
  emitir(cfg, { agente: 'Zeus', tipo: 'fluxo_inicio', story: storyKey, dryRun: cfg.dryRun, job: cfg.jenkins.job, feature: feature || null });
  etapa(1, 'Hermes', `Lendo a story ${storyKey}`, `ler a story ${storyKey} no Jira`);
  const story = await hermes.lerStory(storyKey);

  emitir(cfg, { agente: 'Hermes', tipo: 'story', story: storyKey, titulo: story.titulo });
  await agentesNoPonto('leitura', { story });
  etapa(2, 'Atena', 'Atena avaliando os critérios e gerando cenários', 'avaliar os critérios e montar os cenários');
  const atena = logger('Atena', cfg);
  // a Atena divide o trabalho (ADR 0039): a Métis avalia os critérios e a Nice escreve os cenários
  const metis = criarMetis(cfg), nice = criarNice(cfg);
  const avaliacao = metis.avaliar(story);
  await writeFile(join(pasta, 'avaliacao-criterios.md'), relatorioAvaliacao(story, avaliacao));
  await writeFile(join(pasta, 'story.json'), JSON.stringify(montarStoryJson(story, avaliacao), null, 2)); // para o QA Automation Kit
  emitir(cfg, { agente: 'Atena', tipo: 'avaliacao', story: storyKey, pontos: avaliacao.pontos, vagos: avaliacao.vagos, total: avaliacao.total });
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
    gerado = ponto.ler('cenarios');
    if (gerado) atena(`retomando: ${gerado.cenarios.length} cenário(s) do pedido anterior (não gera de novo)`);
    // com IA, gerar de novo pode mudar os cenários e invalidar a aprovação: usa os que a pessoa aprovou (ADR 0034)
    else if (ia && (gerado = cenariosAprovados(await lerJsonOu(join(pasta, CENARIOS_EM_REVISAO), null), await lerJsonOu(join(pasta, 'aprovacao-temis.json'), null)))) {
      atena(`${gerado.cenarios.length} cenário(s) aprovados antes (não gera de novo)`);
    } else {
      gerado = await nice.gerar(story, ia);
      if (gerado.cenarios.length) ponto.gravar('cenarios', gerado);
    }
    if (!gerado.cenarios.length) throw erroCom(`Zeus: a story ${storyKey} não tem critérios de aceite`, 'dados', 'Peça ao PO a seção "Critérios de aceite" na story, ou aponte o campo próprio em JIRA_CAMPO_CRITERIOS.');
    atena(`${gerado.cenarios.length} cenário(s) por ${gerado.origem}; ${gerado.cenarios.filter(c => c.revisar).length} para revisar`);
  }

  // cenário que já tem caso (tag @PROJ-T12) reaproveita o caso: nada de duplicado no Zephyr
  const existentes = Object.fromEntries(gerado.cenarios.filter(c => c.chave).map(c => [c.id, c.chave]));
  const novos = gerado.cenarios.filter(c => !c.chave);
  emitir(cfg, { agente: 'Atena', tipo: 'cenarios', story: storyKey, total: gerado.cenarios.length, origem: textoRevisado !== null ? 'revisado' : gerado.origem });

  await agentesNoPonto('cenarios', { story, cenarios: gerado.cenarios });
  // tarefa "cenarios": para aqui, antes do portão (nada vai para o Zephyr)
  if (ateN === nivel('cenarios')) {
    if (textoRevisado === null) await writeFile(join(pasta, `${storyKey}.feature`), montarFeature(gerado, existentes));
    return parar('cenarios', { story, avaliacao, cenarios: gerado.cenarios.length });
  }
  // portão da Têmis: nada vai para o Zephyr sem passar pelas regras (e, fora da máquina local, por uma pessoa)
  const portao = await temis.portao({ pastaStory: pasta, cenarios: gerado.cenarios, novos, avaliacao, revisado: textoRevisado !== null });
  if (!portao.liberado) {
    if (portao.aguardando) await writeFile(join(pasta, CENARIOS_EM_REVISAO), JSON.stringify({ hash: portao.revisao.hash, gerado }));
    temis.encerrar();
    emitir(cfg, { agente: 'Zeus', tipo: 'fluxo_fim', story: storyKey, titulo: story.titulo, bloqueado: true, motivo: portao.aguardando ? 'aprovacao' : 'revisao', pontos: avaliacao.pontos, totais: { pass: 0, fail: 0, skip: 0 } });
    return {
      story: story.key, titulo: story.titulo, bloqueado: true, aguardandoAprovacao: portao.aguardando, revisao: portao.revisao,
      avaliacao, totais: { pass: 0, fail: 0, skip: 0, blocked: 0 }, resultados: [],
    };
  }
  etapa(3, 'Hermes', `Hermes criando os casos no Zephyr (${novos.length} novo(s), ${Object.keys(existentes).length} reaproveitado(s))`, 'criar os casos no Zephyr');
  const casosAntes = ponto.ler('casos');
  if (casosAntes) log(`retomando: ${Object.keys(casosAntes.criadas).length} caso(s) já criados no pedido anterior (não cria de novo)`);
  // cada caso criado vai para o ponto de controle na hora; numa retomada, o Hermes ainda confere no
  // Zephyr os que podem ter sido criados no instante da queda (ADR 0028)
  const parcial = ponto.ler('casos_parcial') || {};
  const achadas = { ...(casosAntes?.achadas || {}) }; // já estavam no Zephyr (rodada anterior da mesma story)
  const todas = casosAntes ? casosAntes.criadas : novos.length
    ? await hermes.criarCasos(novos, story.key, {
      jaCriadas: parcial,
      conferirAntes: retomando || cfg.hermes?.conferirAntes !== false,
      aoAchar: (id, chave) => { achadas[id] = chave; },
      aoCriar: (id, chave) => { parcial[id] = chave; ponto.gravar('casos_parcial', parcial); },
    })
    : {};
  // criadas = só as novas de verdade; as achadas contam como reaproveitadas
  const criadas = Object.fromEntries(Object.entries(todas).filter(([id]) => !achadas[id]));
  const reaproveitadas = { ...existentes, ...achadas };
  const chaves = { ...existentes, ...todas };
  if (!casosAntes) ponto.gravar('casos', { criadas: todas, achadas });
  if (Object.keys(achadas).length) log(`${Object.keys(achadas).length} caso(s) desta story já estavam no Zephyr: reaproveitados, sem duplicar`);
  emitir(cfg, { agente: 'Hermes', tipo: 'casos', story: storyKey, novos: Object.keys(criadas).length, reaproveitados: Object.keys(reaproveitadas).length });
  await agentesNoPonto('casos', { story, cenarios: gerado.cenarios, casos: chaves });
  // cenário → chave do caso: o QA Automation Kit põe a tag @PROJ-T… em cada teste automatizado
  await writeFile(join(pasta, 'casos.json'), JSON.stringify(montarCasosJson(story.key, cfg.zephyr.cycle, gerado.cenarios, chaves, criadas), null, 2));
  if (textoRevisado !== null) {
    const anotado = anotarFeature(textoRevisado, gerado.cenarios, todas);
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
  if (ateN === nivel('casos')) return parar('casos', { story, avaliacao, cenarios: gerado.cenarios.length, casos: chaves });

  // etapa 4: uma camada (EXECUTOR) ou várias (CAMADAS ou EXECUTOR_<C>), cada uma no seu executor.
  // Com várias, a Íris escolhe antes quais rodam para esta story (ADR 0018).
  const comCamadas = (cfg.camadas || []).length > 0;
  let plano = comCamadas ? criarIris(cfg).planejar(story, gerado.cenarios, pedidoCamadas) : null;
  let camadas = comCamadas ? cfg.camadas.filter(c => plano.escolhidas.some(x => x.nome === c.nome)) : [null];
  // JENKINS_JOB com {componente} ou "auto": cada componente da story roda o seu job (ADR 0019)
  camadas = await expandirPorComponente(camadas);
  const multi = comCamadas || camadas.length > 1;
  if (multi && !plano) {
    plano = { origem: 'componentes', escolhidas: camadas.map(c => ({ nome: c.nome, motivos: [`componente ${c.componente} → ${c.jenkinsJob} (${c.motivoJob})`] })), puladas: [], desconhecidas: [] };
    emitir(cfg, { agente: 'Íris', tipo: 'plano', story: storyKey, origem: 'componentes', escolhidas: plano.escolhidas.map(c => ({ nome: c.nome, motivo: c.motivos[0] })), puladas: [] });
  }
  async function expandirPorComponente(lista) {
    const logIris = logger('Íris', cfg);
    const ehJenkins = c => (c ? c.tipo : cfg.executor?.tipo || 'jenkins') === 'jenkins';
    const jobDe = c => (c ? c.jenkinsJob : cfg.jenkins.job);
    // JENKINS_JOB fixo que é uma pasta do Jenkins: procura o job que roda dentro dela (só leitura)
    const pastas = new Set();
    if (!cfg.dryRun) {
      for (const c of lista.filter(x => ehJenkins(x) && jobDe(x) && !jobDinamico(jobDe(x)))) {
        try { if (ehPastaDoJenkins(await hefesto.classeDoJob(jobDe(c)))) pastas.add(c); } catch { /* o disparo mostra o erro de verdade */ }
      }
    }
    const precisa = lista.filter(c => ehJenkins(c) && (jobDinamico(jobDe(c)) || pastas.has(c)));
    if (!precisa.length) return lista;
    Object.assign(atual, { n: 4, agente: 'Íris', acao: 'achar o job do Jenkins de cada componente da story' });
    let jobs = null;
    try { jobs = await hefesto.listarJobs(); } catch (e) {
      if (precisa.some(c => pastas.has(c) || /^auto$/i.test(jobDe(c).trim()))) throw e; // auto e pasta precisam da lista
      log(`Sem a lista de jobs do Jenkins (${resumirErro(e)}); uso o modelo sem conferir`);
    }
    const saida = [];
    for (const c of lista) {
      if (!precisa.includes(c)) { saida.push(c); continue; }
      const modelo = c ? c.jenkinsJob : cfg.jenkins.job;
      const opcoesJobs = { jobs, mapa: cfg.jenkins.jobsComponentes, branches: cfg.jenkins.branches };
      const r = pastas.has(c) ? jobNaPasta(modelo, story, opcoesJobs) : resolverJobs(modelo, story, opcoesJobs);
      if (r.erro) throw erroCom(r.erro, 'configuracao', r.acao);
      for (const it of r.itens) {
        const base = c || { nome: '', tipo: 'jenkins', github: cfg.executor?.github, local: cfg.executor?.local, junit: cfg.executor?.junit, quando: [] };
        const slug = it.componente ? slugDoComponente(it.componente) : '';
        const nome = !c ? slug : r.itens.length > 1 && slug ? `${c.nome}·${slug}` : c.nome;
        logIris(`${it.componente ? `Componente ${it.componente}` : `Pasta ${modelo}`} → ${it.job} (${it.motivo})`);
        saida.push({ ...base, nome, base: c?.nome || null, componente: it.componente, jenkinsJob: it.job, motivoJob: it.motivo });
      }
    }
    return saida; // um componente só e sem camadas: uma execução, com o job resolvido (sem mexer no cfg)
  }
  const descricoes = camadas.map(c => descreverExecutor(cfgDaCamada(cfg, c)));
  const paralelo = multi && camadas.length > 1 && cfg.iris?.paralelo;
  etapa(4, 'Hefesto',
    multi ? `Hefesto executando ${camadas.length} ${plano?.origem === 'componentes' ? 'componente(s)' : 'camada(s)'}${paralelo ? ' em paralelo' : ''}: ${camadas.map((c, i) => `${c.nome} (${descricoes[i].rotulo})`).join(' · ')}` : `Hefesto executando: ${descricoes[0].rotulo}`,
    multi ? `executar as camadas ${camadas.map(c => c.nome).join(', ')}` : descricoes[0].acao);
  async function rodar(camada, i) {
    const cfgC = cfgDaCamada(cfg, camada);
    const nome = camada?.nome || '';
    // a Têmis confere o .env da camada escolhida; faltando algo, ela não roda e as outras seguem
    const faltas = multi ? faltasDaCamada(cfg, camada, existsSync) : [];
    if (faltas.length) {
      const msg = `camada ${nome} não rodou: falta configurar ${faltas.join('; ')}`;
      log(`${msg} → ajuste o .env (docs/configuracao.md)`);
      emitir(cfg, { agente: 'Têmis', tipo: 'log', nivel: 'erro', story: storyKey, camada: nome, msg });
      const causa = erroCom(`Falta configurar: ${faltas.map(f => `[${nome}] ${f}`).join('; ')}`, 'configuracao', 'Ajuste o .env (veja docs/configuracao.md) e rode de novo.');
      return { camada: nome, rotulo: descricoes[i].rotulo, erro: `falta configurar ${faltas.join('; ')} → ajuste o .env (docs/configuracao.md)`, causa };
    }
    try {
      atual.job = cfgC.jenkins.job;
      const liberar = temis.usarJob(cfgC.jenkins.job);
      // build disparado antes de uma queda: o Hefesto acompanha esse em vez de disparar outro (ADR 0033)
      const chaveBuild = `build_em_curso:${nome || '-'}`;
      const b = await (multi ? criarHefesto(cfgC) : hefesto).executar(cfgC.jenkins.job, params, {
        retomar: ponto.ler(chaveBuild),
        aoIniciar: x => ponto.gravar(chaveBuild, x),
      }).finally(liberar);
      const tipoEx = cfgC.executor?.tipo || 'jenkins';
      const origem = tipoEx === 'github' ? `GitHub ${b.job}` : tipoEx === 'jenkins' ? `Jenkins ${b.job}` : b.job;
      emitir(cfg, {
        agente: 'Hefesto', tipo: 'build', story: storyKey, ...(nome ? { camada: nome } : {}),
        job: b.job, numero: b.numero ?? null, resultado: b.simulado ? 'SIMULADO' : b.resultado,
        pass: b.casos.filter(c => c.status === 'pass').length, fail: b.casos.filter(c => c.status === 'fail').length,
        duracaoMs: b.duracaoMs ?? null,
      });
      return { camada: nome, rotulo: descricoes[i].rotulo, onde: descricoes[i].onde, origem, ref: b.numero != null ? `#${b.numero}` : '', build: b };
    } catch (e) {
      if (!multi) throw e;
      // uma camada fora não derruba as outras: o relatório mostra que ela não rodou e o que fazer
      const { acao } = orientar(e, { etapa: 4, cfg: cfgC, story: storyKey });
      const msg = `camada ${nome} não rodou: ${resumirErro(e)}`;
      log(`${msg} → ${acao}`);
      emitir(cfg, { agente: 'Hefesto', tipo: 'log', nivel: 'erro', story: storyKey, camada: nome, msg: `${msg} → ${acao}` });
      return { camada: nome, rotulo: descricoes[i].rotulo, erro: `${resumirErro(e)} → ${acao}`, causa: e };
    }
  }
  // retomando: os builds do pedido anterior já rodaram; não dispara de novo
  const execucoes = ponto.ler('execucao') || [];
  if (execucoes.length) log(`retomando: ${execucoes.filter(x => x.build).length} execução(ões) do pedido anterior (não roda de novo)`);
  else {
    if (paralelo) execucoes.push(...await Promise.all(camadas.map(rodar))); // a ordem do .env se mantém
    else for (const [i, camada] of camadas.entries()) execucoes.push(await rodar(camada, i));
    if (!execucoes.some(x => x.build)) throw execucoes[0].causa; // nenhuma camada rodou
    ponto.gravar('execucao', execucoes.map(({ causa: _c, ...x }) => x));
  }
  const rodaram = execucoes.filter(x => x.build);
  const simulado = rodaram.every(x => x.build.simulado);
  const build = rodaram[0].build;
  // Talos (ADR 0037): o build de agora contra a linha de base do job (ou o anterior). Só lê o Jenkins;
  // se não der para comparar (primeiro build, sem relatório), vira um log e o fluxo segue.
  let talos = ponto.ler('talos');
  if (!talos) {
    talos = [];
    if (cfg.talos?.noFluxo !== false && !simulado) {
      for (const x of rodaram) {
        const ehJenkins = (cfgDaCamada(cfg, camadas.find(c => (c?.nome || '') === x.camada) || null).executor?.tipo || 'jenkins') === 'jenkins';
        if (!ehJenkins || x.build.numero == null || x.build.simulado) continue;
        try {
          const c = await criarTalos(cfg, { saida }).compararBuilds(x.build.job, { para: x.build.numero });
          talos.push({ camada: x.camada || null, job: c.job, de: c.de, para: c.para, motivo: c.motivo, veredito: c.veredito, totais: c.totais, regressoes: c.regressoes, pulados: c.pulados, sumiram: c.sumiram, corrigidos: c.corrigidos, novos: c.novos, maisLentos: c.maisLentos, arquivo: c.arquivo });
        } catch (e) {
          log(`Talos não comparou ${x.build.job} #${x.build.numero}: ${resumirErro(e)}`);
        }
      }
    }
    ponto.gravar('talos', talos);
  }
  await agentesNoPonto('execucao', {
    story, cenarios: gerado.cenarios, casos: chaves,
    execucoes: execucoes.map(x => ({ camada: x.camada || null, job: x.build?.job || null, numero: x.build?.numero ?? null, resultado: x.build?.simulado ? 'SIMULADO' : x.build?.resultado || null, erro: x.erro || null, casos: (x.build?.casos || []).slice(0, 500).map(c => ({ nome: c.nome, status: c.status, erro: c.erro ? String(c.erro).slice(0, 300) : null })) })),
  });

  // ZEPHYR_CYCLE=auto: o ciclo que o job criou e imprimiu no console (o Hefesto leu)
  const ciclo = cfg.zephyr.cicloAuto ? rodaram.map(x => x.build.ciclo).find(Boolean) || null : cfg.zephyr.cycle;
  etapa(5, 'Hermes', 'Hermes gravando os resultados no ciclo', `gravar os resultados no ciclo ${ciclo || (cfg.zephyr.cicloAuto ? '(ZEPHYR_CYCLE=auto: ciclo não achado no log)' : '(ZEPHYR_CYCLE vazio)')}`);
  // Íris junta as camadas e mede a cobertura; Mnemósine faz a triagem com o histórico e a memória de erros
  const avaliado = multi ? criarIris(cfg).avaliar(gerado.cenarios, chaves, execucoes, storyKey) : null;
  const casados = multi ? avaliado.resultados : casarResultados(gerado.cenarios, chaves, build.casos, rodaram[0].onde);
  const cob = avaliado?.cobertura || null;
  // o que veio no relatório e não casou com nenhum cenário: mostra a diferença de nomes (ADR 0019)
  const usados = new Set(casados.flatMap(r => r.testes || [r.teste]).filter(Boolean));
  const naoCasados = multi ? [] : (build.casos || []).filter(t => !usados.has(t.nome)).map(t => t.nome);
  const semResultado = casados.filter(r => !r.encontrado).length;
  // cenário esperado sem evidência (ADR 0041): não apareceu no relatório, ou o esquema veio com exemplo faltando
  const cenariosSemResultado = semEvidencia(casados);
  // aprovado em tempo zero (ADR 0042): passou rápido demais para a chamada ter chegado ao serviço
  const limiteMs = cfg.evidencia?.tempoMinimoMs ?? 5;
  const rapidos = rodaram.map(x => testesSuspeitos(x.build.casos || [], limiteMs));
  const suspeitos = simulado ? [] : cenariosSuspeitos(casados, new Set(rapidos.flatMap(x => [...x.nomes])));
  if (!simulado && limiteMs > 0 && rapidos.some(x => x.semTempo)) log('o relatório não traz o tempo dos testes (todos com 0 s): a regra do tempo zero não se aplica a ele');
  // relatório velho (ADR 0043): o JUnit é de outra execução (antes do comando, ou passou da idade)
  const relatorioVelho = simulado ? [] : [...new Set(rodaram.flatMap(x => x.build.relatorioVelho || []))];
  if (suspeitos.length) log(`${suspeitos.length} cenário(s) aprovado(s) em menos de ${limiteMs} ms, rápido demais para chegar ao serviço: ${suspeitos.slice(0, 3).map(s => s.nome).join('; ')}`);
  if (!multi && semResultado && (build.casos || []).length) {
    log(`${semResultado} cenário(s) sem teste no relatório; ${naoCasados.length} teste(s) do relatório sem cenário${naoCasados.length ? ` (ex.: ${naoCasados.slice(0, 2).join('; ')})` : ''}. Veja resumo.md`);
  }
  const paraTriar = multi
    ? casados.map(r => ({ ...r, execucoes: Object.entries(r.camadas).map(([camada, x]) => ({ camada, status: x.status, origem: x.origem, ref: x.ref })) }))
    : casados;
  const triado = ponto.ler('triagem') || await criarMnemosine(cfg, { saida }).triarExecucao(paraTriar, { origem: rodaram[0].origem, ref: rodaram[0].ref, simulado, story: storyKey });
  ponto.gravar('triagem', triado);
  const resultados = triado.resultados.map(({ execucoes: _e, encontrado: _f, teste: _t, ...r }) => r);
  const triagem = triado.contagem;

  // tarefa "executar": mostra o resultado sem gravar no ciclo
  const gravar = !simulado && ateN >= nivel('gravar');

  // bugs das falhas novas (ADR 0030): "propor" deixa o rascunho; "abrir" cria no Jira (só no fluxo inteiro)
  const modoBugs = cfg.mnemosine?.bugs || 'off';
  let bugs = [];
  if (modoBugs !== 'off' && !simulado) {
    const pedirBugs = candidatosABug(resultados);
    if (pedirBugs.length) {
      const mnem = criarMnemosine(cfg, { saida });
      const origemBug = rodaram.map(x => `${x.build.job}${x.build.numero != null ? ` #${x.build.numero}` : ''}`).join(' · ');
      bugs = ponto.ler('bugs') || await mnem.abrirBugs(storyKey, pedirBugs.map(r => rascunhoDeBug(r, { story: storyKey, origem: origemBug, ref: rodaram[0].ref })), { abrir: modoBugs === 'abrir' && gravar });
      ponto.gravar('bugs', bugs);
      await writeFile(join(pasta, 'bugs-propostos.json'), JSON.stringify(bugs, null, 2));
      await writeFile(join(pasta, 'bugs-propostos.md'), bugsMarkdown(storyKey, bugs));
      for (const b of bugs) if (b.bug) { const r = resultados.find(x => x.chave === b.caso); if (r?.triagem) Object.assign(r.triagem, { bug: b.bug, bugAberto: !b.jaExistia }); }
      const abertos = bugs.filter(b => b.bug && !b.jaExistia).length;
      log(modoBugs === 'abrir' && gravar
        ? `Mnemósine: ${abertos} bug(s) aberto(s)${bugs.some(b => b.jaExistia) ? `, ${bugs.filter(b => b.jaExistia).length} já existia(m)` : ''} · saida/${storyKey}/bugs-propostos.md`
        : `Mnemósine: ${bugs.length} bug(s) proposto(s) em saida/${storyKey}/bugs-propostos.md (abra com npm run mnemosine -- abrir-bugs ${storyKey})`);
    }
  }
  if (ateN === nivel('executar')) log('Tarefa "executar": resultados no resumo, sem gravar no ciclo do Zephyr');
  const gravados = new Set(ponto.ler('gravados') || []);
  if (gravar && !ciclo) {
    throw erroCom(`Zeus: ZEPHYR_CYCLE=auto, mas ${rodaram.map(x => `${x.build.job}${x.build.numero != null ? ` #${x.build.numero}` : ''}`).join(', ')} não imprimiu o ciclo no console`, 'dados',
      'O job precisa imprimir "[TEST_CYCLE] [CHAVE-DO-CICLO]" no log; ou defina ZEPHYR_CYCLE com a chave do ciclo.');
  }
  if (gravar) {
    const origemTexto = rodaram.map(x => `${x.camada ? `${x.camada}: ` : ''}${x.build.job}${x.build.numero != null ? ` #${x.build.numero}` : ''}`).join(' · ');
    for (const r of resultados) {
      if (!r.chave || (multi && !Object.keys(r.camadas).length)) continue;
      const marca = r.triagem && r.triagem.tipo !== 'voltou' ? `[falha ${ROTULO[r.triagem.tipo]}${r.triagem.bug ? `: ${r.triagem.bug}` : ''}] ` : '';
      const ex = r.exemplos ? ` · exemplos: ${r.exemplos.pass} ok, ${r.exemplos.fail} falha de ${Math.max(r.exemplos.esperado || 0, r.exemplos.total)}${r.exemplos.faltam ? ` (${r.exemplos.faltam} sem resultado)` : ''}` : '';
      const rapido = suspeitos.some(s => s.nome === r.nome && s.chave === r.chave) ? ` — [suspeito: aprovado em menos de ${limiteMs} ms]` : '';
      const comentario = `${origemTexto}${ex}${rapido}${r.erro ? ` — ${marca}${r.erro.slice(0, multi ? 400 : 200)}` : ''}`;
      if (gravados.has(r.chave)) continue; // já gravado antes de o pedido cair: não grava duas vezes
      await hermes.gravarResultado(r.chave, r, { comentario, ciclo });
      gravados.add(r.chave);
      ponto.gravar('gravados', [...gravados]);
    }
  }

  // o ciclo vai para a story só quando todos os builds terminam SUCCESS (o Zephyr mostra a execução na story)
  let cicloVinculado = null;
  if (gravar && ciclo && cfg.zephyr.vincularCiclo !== false && rodaram.every(x => x.build.resultado === 'SUCCESS')) {
    try {
      const v = await hermes.vincularCiclo(story.key, ciclo);
      if (v.vinculado) cicloVinculado = ciclo;
    } catch (e) {
      log(`não liguei o ciclo ${ciclo} à ${story.key}: ${resumirErro(e)} (os resultados já estão gravados)`);
    }
  }

  const totais = { pass: 0, fail: 0, skip: 0, blocked: 0 };
  for (const r of resultados) totais[r.status] = (totais[r.status] || 0) + 1;
  const relatorio = {
    story: story.key,
    titulo: story.titulo,
    ciclo,
    ...(gravar ? { gravados: gravados.size } : {}),
    ...(simulado ? {} : { cenariosSemResultado }),
    ...(suspeitos.length ? { cenariosSuspeitos: suspeitos.length, suspeitos: suspeitos.map(s => s.nome) } : {}),
    ...(relatorioVelho.length ? { relatorioVelho } : {}),
    ...(cicloVinculado ? { cicloVinculado } : {}),
    cenariosPor: textoRevisado !== null ? `revisado:${feature}` : gerado.origem,
    qualidadeCriterios: { pontos: avaliacao.pontos, ok: avaliacao.ok, atencao: avaliacao.atencao, vagos: avaliacao.vagos },
    ...(naoCasados.length && semResultado ? { testesSemCenario: naoCasados.slice(0, 50) } : {}),
    build: simulado ? null : multi
      ? { job: rodaram.map(x => x.camada).join(' + '), numero: null, resultado: rodaram.some(x => x.build.resultado !== 'SUCCESS') ? 'UNSTABLE' : 'SUCCESS' }
      : { job: build.job, numero: build.numero, resultado: build.resultado, url: build.url },
    ...(multi ? { execucoes: execucoes.map(x => ({ camada: x.camada, rotulo: x.rotulo, numero: x.build?.numero ?? null, resultado: x.build?.resultado || null, url: x.build?.url || '', erro: x.erro || null })), cobertura: cob, plano: { origem: plano.origem, escolhidas: plano.escolhidas, puladas: plano.puladas, desconhecidas: plano.desconhecidas } } : {}),
    totais,
    triagem,
    resultados,
    ...(bugs.length ? { bugs: bugs.map(({ descricao: _d, ...b }) => b) } : {}),
    ...(talos.length ? { talos } : {}),
    ...(ateN === nivel('executar') ? { parcial: 'executar' } : {}),
    geradoEm: new Date().toISOString(),
  };
  await agentesNoPonto('fim', { story, cenarios: gerado.cenarios, casos: chaves, resultados, totais });
  if (pareceres.length) relatorio.agentes = pareceres;
  await writeFile(join(pasta, 'relatorio.json'), JSON.stringify(relatorio, null, 2));
  await writeFile(join(pasta, 'resumo.md'), resumoMarkdown(relatorio));
  const porTipo = frase(triagem);
  log(`Pronto: ${totais.pass} ok, ${totais.fail} falha${porTipo ? ` (${porTipo})` : ''}, ${totais.skip} sem resultado → ${pasta}`);
  emitir(cfg, {
    agente: 'Zeus',
    tipo: 'fluxo_fim',
    story: storyKey,
    titulo: story.titulo,
    ...(relatorio.parcial ? { parcial: relatorio.parcial } : {}),
    totais,
    triagem,
    pontos: avaliacao.pontos,
    build: relatorio.build ? `${relatorio.build.job}${relatorio.build.numero != null ? ` #${relatorio.build.numero}` : ''}` : 'simulado',
    // o painel pinta o build (UNSTABLE amarelo) e deixa cinza a gravação que não aconteceu; a Têmis fecha o incidente de testes no SUCCESS
    buildResultado: relatorio.build?.resultado || null,
    gravados: gravar ? gravados.size : 0,
    ...(cicloVinculado ? { cicloVinculado } : {}),
    ...(!simulado && cenariosSemResultado ? { cenariosSemResultado } : {}),
    ...(suspeitos.length ? { cenariosSuspeitos: suspeitos.length } : {}),
    ...(relatorioVelho.length ? { relatorioVelho: relatorioVelho.length } : {}),
  });
  return relatorio;
}

// Várias stories (ADR 0024): roda até `paralelo` ao mesmo tempo, cada uma no seu contexto.
// Uma story que falha não para as outras. Devolve [{ story, r } | { story, erro }] na ordem pedida.
export async function executarVarias(cfg, stories, opcoes = {}, paralelo = cfg.zeus?.paralelo || 1) {
  const fila = [...new Set(stories)];
  const saida = new Array(fila.length);
  let proxima = 0;
  const varias = fila.length > 1;
  async function trabalhador() {
    while (proxima < fila.length) {
      const i = proxima++;
      const story = fila[i];
      try { saida[i] = { story, r: await executarFluxo(cfg, story, { ...opcoes, varias }) }; }
      catch (erro) { saida[i] = { story, erro }; }
    }
  }
  await Promise.all(Array.from({ length: Math.max(1, Math.min(paralelo, fila.length)) }, trabalhador));
  return saida;
}

// Puro: a execução não pode ser aprovada? Teste reprovado; build que não terminou SUCCESS (UNSTABLE,
// FAILURE, ABORTED); ou um build real sem nenhum teste aprovado e com teste pulado ou sem resultado.
// Na dúvida não aprova: quem aprova é evidência, não ausência de erro.
export function execucaoComFalha(r) {
  if (!r) return false;
  const t = r.totais || {};
  if ((t.fail || 0) > 0) return true;
  const res = r.build?.resultado;
  if (res && res !== 'SUCCESS') return true;
  // cenário que a story pediu e não voltou com resultado: o build verde não prova que ele rodou (ADR 0041)
  if (r.build && (r.cenariosSemResultado || 0) > 0) return true;
  // aprovado em tempo zero não prova que a chamada chegou ao serviço (ADR 0042)
  if (r.build && (r.cenariosSuspeitos || 0) > 0) return true;
  // JUnit de outra execução não prova nada sobre esta (ADR 0043)
  if (r.build && (r.relatorioVelho || []).length > 0) return true;
  return !!r.build && !(t.pass > 0) && (t.skip || 0) + (t.blocked || 0) > 0;
}

// Puro: quantos cenários esperados ficaram sem evidência. Não achado no relatório (em nenhuma camada) ou
// Esquema do Cenário com exemplo que não apareceu. Teste pulado pelo executor não entra aqui: esse já deixa
// o build UNSTABLE.
// Puro: os testes aprovados rápido demais para terem chegado ao serviço (ADR 0042). Um relatório em que todo
// teste vem com tempo 0 não mede tempo (reporter sem "time"): aí a regra não se aplica e isso é dito.
export function testesSuspeitos(casos = [], limiteMs = 5) {
  if (!(limiteMs > 0) || !casos.length) return { nomes: new Set(), semTempo: false };
  if (casos.every(c => !(c.duracao > 0))) return { nomes: new Set(), semTempo: true };
  return { nomes: new Set(casos.filter(c => c.status === 'pass' && (c.duracao || 0) * 1000 < limiteMs).map(c => c.nome)), semTempo: false };
}
// Puro: os cenários aprovados cuja evidência é um teste suspeito (simples, exemplo de esquema ou camada)
export function cenariosSuspeitos(casados = [], nomes = new Set()) {
  if (!nomes.size) return [];
  const testesDe = r => [r.teste, ...(r.testes || []), ...Object.values(r.camadas || {}).flatMap(x => [x.teste, ...(x.testes || [])])].filter(Boolean);
  return casados.filter(r => r.status === 'pass' && testesDe(r).some(n => nomes.has(n))).map(r => ({ nome: r.nome, chave: r.chave || null }));
}

export const semEvidencia = casados => casados.filter(r => !r.encontrado || (r.exemplos?.faltam || 0) > 0).length;

// uma linha por story: como terminou
export function linhaDoResultado(story, r, erro = null) {
  if (erro) return `✗ ${story}: erro${erro.etapa ? ` na etapa ${erro.etapa}/5` : ''} · ${erro.message}`;
  if (r.aguardandoAprovacao) return `⏸ ${story}: esperando aprovação (npm run temis -- aprovar ${story})`;
  if (r.parcial === 'cenarios') return `✓ ${story}: ${r.cenarios} cenário(s) prontos (tarefa cenarios) · saida/${story}/${story}.feature`;
  if (r.parcial === 'casos') return `✓ ${story}: ${Object.keys(r.casos || {}).length} caso(s) no Zephyr (tarefa casos)`;
  if (r.bloqueado) return `⛔ ${story}: bloqueada${r.revisao && !r.revisao.aprovado ? ' pela Têmis' : ': revisar critérios'}`;
  const semResultado = (r.totais.skip || 0) + (r.totais.blocked || 0);
  const motivos = [
    r.build?.resultado && r.build.resultado !== 'SUCCESS' ? `build ${r.build.resultado}` : null,
    r.cenariosSemResultado ? `${r.cenariosSemResultado} cenário(s) esperado(s) não rodaram` : null,
    r.cenariosSuspeitos ? `${r.cenariosSuspeitos} aprovado(s) em tempo zero` : null,
    (r.relatorioVelho || []).length ? 'relatório de outra execução' : null,
  ].filter(Boolean);
  const build = motivos.length ? ` · ${motivos.join(' · ')}` : '';
  return `${execucaoComFalha(r) ? '✗' : '✓'} ${story}: ${r.totais.pass} ok · ${r.totais.fail} falha${semResultado ? ` · ${semResultado} sem resultado` : ''}${build}${r.parcial === 'executar' ? ' (sem gravar no ciclo)' : ''}`;
}

// Puro: como a story terminou, numa palavra que uma esteira (Jenkins, GitHub Actions) entende sem ler o log.
// ok · falhas (teste reprovado: a esteira funcionou e achou defeito) · aguardando_aprovacao · bloqueada ·
// parcial (parou na tarefa pedida) · erro (a esteira não conseguiu terminar)
// cenários que esperam a aprovação da Têmis, guardados com a impressão digital revisada
export const CENARIOS_EM_REVISAO = 'cenarios-em-revisao.json';
// devolve os cenários guardados só se a aprovação é exatamente desses cenários (mesma impressão digital)
export function cenariosAprovados(salvo, aprovacao) {
  if (!salvo?.hash || !Array.isArray(salvo.gerado?.cenarios) || !salvo.gerado.cenarios.length) return null;
  return aprovacao?.hash === salvo.hash ? salvo.gerado : null;
}

export function situacaoDoFluxo(story, r, erro = null) {
  const base = { story, ts: new Date().toISOString(), linha: linhaDoResultado(story, r, erro) };
  if (erro) return { ...base, situacao: 'erro', etapa: erro.etapa || null, msg: String(erro.message || erro).slice(0, 300) };
  const totais = r.totais || { pass: 0, fail: 0, skip: 0, blocked: 0 };
  if (r.aguardandoAprovacao) return { ...base, situacao: 'aguardando_aprovacao', totais };
  if (r.bloqueado) return { ...base, situacao: 'bloqueada', totais };
  if (r.parcial === 'cenarios' || r.parcial === 'casos') return { ...base, situacao: 'parcial', tarefa: r.parcial, totais };
  return { ...base, situacao: execucaoComFalha(r) ? 'falhas' : 'ok', totais, ...(r.build?.resultado ? { build: r.build.resultado } : {}), ...(r.cenariosSemResultado ? { cenariosSemResultado: r.cenariosSemResultado } : {}), ...(r.cenariosSuspeitos ? { cenariosSuspeitos: r.cenariosSuspeitos } : {}), ...((r.relatorioVelho || []).length ? { relatorioVelho: r.relatorioVelho } : {}), ...(r.parcial ? { tarefa: r.parcial } : {}) };
}

// resumo do lote, uma linha por story
export function resumoVarias(itens) {
  const linhas = itens.map(({ story, r, erro }) => linhaDoResultado(story, r, erro));
  const ruins = itens.filter(i => i.erro || i.r.bloqueado || execucaoComFalha(i.r)).length;
  return [`Zeus · ${itens.length} stories`, ...linhas, ruins ? `${ruins} de ${itens.length} precisam de atenção.` : 'Todas passaram.'].join('\n');
}
