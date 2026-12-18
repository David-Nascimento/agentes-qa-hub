// Íris: a cobertura por camada (ADR 0016). Uma story testada em API, web e app, cada camada no seu executor
// (o Hefesto executa). A Íris junta o resultado de todas por cenário e mede a cobertura: o que cada camada
// rodou, o que ficou sem resultado, o que as tags @api/@web/@app pediam e não veio, e os testes sem cenário.
// Regras puras; o agente só registra no log e avisa o painel.
//
//   cenário "Senha errada mostra mensagem"   api ✅   web ❌   app —
//   → status do cenário: fail (basta uma camada falhar); passou só se nenhuma falhou e alguma passou
import { casarResultados } from './zeus.js';
import { logger } from '../core/log.js';
import { emitir } from '../core/eventos.js';
import { erroCom } from '../core/erros.js';
import { normalizar, lerRegras, palavrasDe } from '../core/config.js';

export { normalizar, lerRegras };

const ICONE = { pass: '✅', fail: '❌', skip: '⚪', blocked: '⛔' };

// execucoes: [{ camada, onde, origem, ref, build: { casos } } | { camada, erro }]
export function casarCamadas(cenarios, chaves, execucoes) {
  const ok = execucoes.filter(x => x.build);
  const porCamada = Object.fromEntries(ok.map(x => [x.camada, casarResultados(cenarios, chaves, x.build.casos, x.onde)]));
  return cenarios.map((c, i) => {
    const camadas = {};
    for (const x of ok) {
      const r = porCamada[x.camada][i];
      if (r.encontrado) camadas[x.camada] = { status: r.status, duracao: r.duracao, erro: r.erro, teste: r.teste, origem: x.origem, ref: x.ref, ...(r.exemplos ? { exemplos: r.exemplos } : {}), ...(r.testes ? { testes: r.testes } : {}) };
    }
    const lista = Object.entries(camadas);
    const falhas = lista.filter(([, r]) => r.status === 'fail');
    const status = falhas.length ? 'fail' : lista.some(([, r]) => r.status === 'pass') ? 'pass' : 'skip';
    const base = porCamada[ok[0]?.camada]?.[i] || { cenario: c.id, tipo: c.tipo || 'positivo', nome: c.nome, chave: chaves[c.id] };
    return {
      cenario: base.cenario,
      tipo: base.tipo,
      nome: base.nome,
      chave: base.chave,
      status,
      duracao: lista.reduce((a, [, r]) => a + (r.duracao || 0), 0),
      erro: falhas.length
        ? falhas.map(([n, r]) => `[${n}] ${r.erro}`).join(' · ')
        : lista.length ? '' : `Cenário não encontrado em nenhuma camada (${execucoes.map(x => x.camada).join(', ')})`,
      camadas,
      ...(c.camadas ? { esperadas: c.camadas } : {}),
      encontrado: lista.length > 0,
    };
  });
}

// Cobertura: o que cada camada rodou, o que ficou sem resultado e o que era esperado e não veio
export function cobertura(resultados, execucoes) {
  const camadas = execucoes.map(x => {
    if (!x.build) return { nome: x.camada, rotulo: x.rotulo, erro: x.erro };
    const usados = new Set(resultados.map(r => r.camadas?.[x.camada]?.teste).filter(Boolean));
    const casos = x.build.casos || [];
    const semCenario = casos.filter(t => !usados.has(t.nome));
    return {
      nome: x.camada,
      rotulo: x.rotulo,
      numero: x.build.numero ?? null,
      resultado: x.build.resultado,
      lidos: casos.length,
      pass: resultados.filter(r => r.camadas?.[x.camada]?.status === 'pass').length,
      fail: resultados.filter(r => r.camadas?.[x.camada]?.status === 'fail').length,
      semCenario: semCenario.length,
      exemplosSemCenario: semCenario.slice(0, 5).map(t => t.nome),
    };
  });
  const semCobertura = resultados.filter(r => !r.encontrado).map(r => ({ chave: r.chave, nome: r.nome }));
  const faltando = resultados.flatMap(r => (r.esperadas || []).filter(c => !r.camadas?.[c]).map(c => ({ chave: r.chave, nome: r.nome, camada: c })));
  const total = resultados.length;
  return { camadas, semCobertura, faltando, cobertos: total - semCobertura.length, total };
}

export function coberturaMarkdown(resultados, cob) {
  const nomes = cob.camadas.map(c => c.nome);
  const linhas = ['', '## Cobertura por camada', '', `${cob.cobertos} de ${cob.total} cenário(s) com resultado em pelo menos uma camada.`, ''];
  linhas.push('| Camada | Execução | ok | falha | Testes sem cenário |', '| --- | --- | --- | --- | --- |');
  for (const c of cob.camadas) {
    linhas.push(c.erro
      ? `| ${c.nome} | ${c.rotulo} | — | — | ⛔ não rodou: ${c.erro} |`
      : `| ${c.nome} | ${c.rotulo}${c.numero != null ? ` #${c.numero}` : ''} (${c.resultado}) | ${c.pass} | ${c.fail} | ${c.semCenario}${c.exemplosSemCenario.length ? ` (${c.exemplosSemCenario.slice(0, 2).join('; ')}${c.semCenario > 2 ? '…' : ''})` : ''} |`);
  }
  linhas.push('', `| Caso | Cenário | ${nomes.join(' | ')} |`, `| --- | --- | ${nomes.map(() => '---').join(' | ')} |`);
  for (const r of resultados) {
    const cel = n => (r.camadas?.[n] ? ICONE[r.camadas[n].status] : r.esperadas?.includes(n) ? '⚠️ falta' : '—');
    linhas.push(`| ${r.chave || '—'} | ${r.nome} | ${nomes.map(cel).join(' | ')} |`);
  }
  if (cob.faltando.length) linhas.push('', `⚠️ ${cob.faltando.length} cobertura(s) esperada(s) pelas tags @api/@web/@app sem resultado.`);
  if (cob.semCobertura.length) linhas.push('', `Sem resultado em nenhuma camada: ${cob.semCobertura.map(r => r.chave || r.nome).join(', ')}.`);
  return linhas.join('\n');
}

// ---------------------------------------------------------------- o plano (ADR 0018)
// Antes de executar, a Íris decide em quais camadas a story roda, pelos sinais que ela mesma dá:
// pedido no comando (--camadas) > componente, label e campo próprio da story > tags @api/@web/@app do .feature.
// Cada camada tem regras (EXECUTOR_<C>_QUANDO=componente:App Mobile,label:mobile,tag:@app,campo:App);
// sem regras, vale o próprio nome da camada em qualquer sinal (app também casa com "mobile").
// Sem nenhum sinal: IRIS_SEM_SINAL=todas (padrão) roda todas; nenhuma para com um erro de configuração.
export const SINONIMOS = { app: ['mobile'], mobile: ['app'], web: ['frontend', 'front'], api: ['backend', 'back'] };
function regrasDa(camada) {
  if (camada.quando?.length) return camada.quando;
  return [camada.nome, ...(SINONIMOS[camada.nome] || [])].map(v => ({ tipo: '*', valor: normalizar(v), palavra: true }));
}

// os sinais da story e do .feature, cada um com tipo e texto original
export function sinaisDaStory(story = {}, cenarios = []) {
  const s = [];
  for (const c of story.componentes || []) s.push({ tipo: 'componente', valor: c });
  for (const l of story.labels || []) s.push({ tipo: 'label', valor: l });
  for (const v of story.campoCamadas || []) s.push({ tipo: 'campo', valor: v });
  const tags = [...new Set(cenarios.flatMap(c => c.camadas || []))];
  for (const t of tags) s.push({ tipo: 'tag', valor: `@${t}` });
  return s;
}

function casa(regra, sinal) {
  if (regra.tipo !== '*' && regra.tipo !== sinal.tipo) return false;
  const v = normalizar(sinal.valor);
  const alvo = regra.valor.replace(/^@/, '');
  if (regra.tipo === '*' || regra.palavra) return v.replace(/^@/, '') === alvo || palavrasDe(v).map(p => p.replace(/^@/, '')).includes(alvo);
  return v.replace(/^@/, '') === alvo;
}

// camadas: as configuradas; pedido: 'todas' | ['web','app'] | null; semSinal: 'todas' | 'nenhuma'
export function escolherCamadas(story, cenarios, camadas, { pedido = null, semSinal = 'todas' } = {}) {
  const nomes = camadas.map(c => c.nome);
  if (pedido) {
    const lista = pedido === 'todas' ? nomes : pedido.map(normalizar);
    const desconhecidas = lista.filter(n => !nomes.includes(n));
    return {
      origem: 'pedido',
      escolhidas: camadas.filter(c => lista.includes(c.nome)).map(c => ({ nome: c.nome, motivos: [pedido === 'todas' ? '--camadas todas' : `--camadas ${pedido.join(',')}`] })),
      puladas: camadas.filter(c => !lista.includes(c.nome)).map(c => ({ nome: c.nome, motivo: 'fora do pedido --camadas' })),
      desconhecidas,
      sinais: [],
    };
  }
  const sinais = sinaisDaStory(story, cenarios);
  const escolhidas = [];
  const puladas = [];
  for (const c of camadas) {
    const regras = regrasDa(c);
    const motivos = [...new Set(sinais.filter(s => regras.some(r => casa(r, s))).map(s => `${s.tipo} ${s.valor}`))];
    if (motivos.length) escolhidas.push({ nome: c.nome, motivos });
    else puladas.push({ nome: c.nome, motivo: 'nenhum sinal da story para esta camada' });
  }
  // tags que pedem uma camada que não existe no .env: a Íris avisa (a camada fica "faltando" na cobertura)
  const desconhecidas = [...new Set(sinais.filter(s => s.tipo === 'tag').map(s => s.valor.slice(1)).filter(n => !nomes.includes(n)))];
  if (escolhidas.length) return { origem: 'sinais', escolhidas, puladas, desconhecidas, sinais };
  return {
    origem: semSinal === 'nenhuma' ? 'nenhuma' : 'todas',
    escolhidas: semSinal === 'nenhuma' ? [] : camadas.map(c => ({ nome: c.nome, motivos: [sinais.length ? 'nenhum sinal casou com as camadas: rodando todas' : 'story sem sinal de camada: rodando todas'] })),
    puladas: semSinal === 'nenhuma' ? camadas.map(c => ({ nome: c.nome, motivo: 'story sem sinal de camada (IRIS_SEM_SINAL=nenhuma)' })) : [],
    desconhecidas,
    sinais,
  };
}

export function planoTexto(plano) {
  const esc = plano.escolhidas.map(c => `${c.nome} (${c.motivos.join(', ')})`).join(' · ') || 'nenhuma';
  const pul = plano.puladas.length ? ` · fora: ${plano.puladas.map(c => c.nome).join(', ')}` : '';
  return `Plano: ${esc}${pul}`;
}

export function planoMarkdown(plano) {
  if (!plano) return '';
  const linhas = ['## Plano das camadas (Íris)', '', '| Camada | Roda? | Por quê |', '|---|---|---|'];
  for (const c of plano.escolhidas) linhas.push(`| ${c.nome} | sim | ${c.motivos.join(', ')} |`);
  for (const c of plano.puladas) linhas.push(`| ${c.nome} | não | ${c.motivo} |`);
  if (plano.desconhecidas?.length) linhas.push('', `Pedidas e sem camada no .env: ${plano.desconhecidas.join(', ')}.`);
  return linhas.join('\n') + '\n';
}

// ---------------------------------------------------------------- job pelo componente (ADR 0019)
// JENKINS_JOB pode ser fixo, um modelo com {componente} (Projetos/{componente}/main) ou "auto":
// a Íris procura no Jenkins o job cujo caminho tem uma pasta com o nome do componente da story.
// Componente multibranch: vale a primeira branch de JENKINS_BRANCH (padrão main, master, develop).
// JENKINS_JOBS_COMPONENTES dá as exceções. Story com dois componentes roda os dois jobs.
export const jobDinamico = job => /\{componente\}/i.test(job || '') || String(job || '').trim().toLowerCase() === 'auto';
export const slugDoComponente = c => normalizar(c).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export function resolverJobs(modelo, story = {}, { jobs = null, mapa = {}, branches = ['main', 'master', 'develop'] } = {}) {
  const componentes = [...new Set((story.componentes || []).filter(Boolean))];
  if (!componentes.length) {
    return { erro: `a story ${story.key || ''} não tem componente no Jira, e o JENKINS_JOB (${modelo}) depende dele`.replace('  ', ' '),
      acao: 'marque o componente na story, ou rode com um job fixo: JENKINS_JOB=<caminho> (npm run hefesto -- jobs lista os caminhos)' };
  }
  const existentes = jobs ? jobs.map(j => j.job) : null;
  const achar = caminho => existentes?.find(j => normalizar(j) === normalizar(caminho));
  const itens = [];
  const faltas = [];
  for (const comp of componentes) {
    const slug = slugDoComponente(comp);
    // 1. exceção declarada
    const chave = Object.keys(mapa).find(k => slugDoComponente(k) === slug);
    if (chave) { itens.push({ componente: comp, job: mapa[chave], motivo: `JENKINS_JOBS_COMPONENTES (${chave})` }); continue; }
    // 2. modelo com {componente}: tenta o nome como está e o nome em minúsculas com hífens
    if (/\{componente\}/i.test(modelo)) {
      const candidatos = [...new Set([comp, slug, comp.toLowerCase()])].map(c => modelo.replace(/\{componente\}/gi, c));
      if (!existentes) { itens.push({ componente: comp, job: candidatos[0], motivo: `modelo ${modelo}` }); continue; }
      const job = candidatos.map(achar).find(Boolean);
      if (job) itens.push({ componente: comp, job, motivo: `modelo ${modelo}` });
      else faltas.push(`${comp}: ${candidatos[candidatos.length > 1 ? 1 : 0]} não existe no Jenkins`);
      continue;
    }
    // 3. auto: uma pasta do caminho com o nome do componente
    if (!existentes) { faltas.push(`${comp}: sem a lista de jobs do Jenkins para procurar`); continue; }
    const comPasta = existentes.filter(j => j.split('/').some(seg => slugDoComponente(seg) === slug));
    let escolhidos = comPasta;
    if (escolhidos.length > 1) {
      // multibranch: a branch preferida, na ordem de JENKINS_BRANCH
      const ramo = j => j.split('/').pop();
      const pref = branches.find(b => escolhidos.some(j => normalizar(ramo(j)) === normalizar(b)));
      if (pref) escolhidos = escolhidos.filter(j => normalizar(ramo(j)) === normalizar(pref));
    }
    if (escolhidos.length === 1) itens.push({ componente: comp, job: escolhidos[0], motivo: comPasta.length > 1 ? `pasta ${slug}, branch ${escolhidos[0].split('/').pop()}` : `pasta ${slug}` });
    else if (!escolhidos.length) faltas.push(`${comp}: nenhum job do Jenkins tem uma pasta "${slug}"`);
    else faltas.push(`${comp}: ${escolhidos.length} jobs possíveis (${escolhidos.slice(0, 4).join(', ')}${escolhidos.length > 4 ? '…' : ''})`);
  }
  if (faltas.length) {
    return { itens, erro: `não achei o job de ${faltas.length > 1 ? 'alguns componentes' : 'um componente'}: ${faltas.join('; ')}`,
      acao: 'confira o nome do componente no Jira e as pastas do Jenkins (npm run hefesto -- jobs); para nomes diferentes, use JENKINS_JOBS_COMPONENTES=componente=caminho/do/job; para várias branches, JENKINS_BRANCH' };
  }
  return { itens };
}

// JENKINS_JOB apontando para uma pasta (ou sigla) do Jenkins: disparar a pasta não roda nada (o Jenkins não
// devolve a fila). Um job só dentro dela: é esse; vários: o do componente da story, como no JENKINS_JOB=auto. Puro.
export function jobNaPasta(pasta, story = {}, { jobs = [], mapa = {}, branches } = {}) {
  const dentro = jobs.filter(j => j.job.startsWith(`${pasta}/`));
  if (!dentro.length) {
    return { erro: `o JENKINS_JOB (${pasta}) é uma pasta do Jenkins sem job que rode dentro`, acao: 'aponte o JENKINS_JOB para o job (npm run hefesto -- jobs lista os caminhos)' };
  }
  if (dentro.length === 1) return { itens: [{ componente: null, job: dentro[0].job, motivo: `único job da pasta ${pasta}` }] };
  const r = (story.componentes || []).length ? resolverJobs('auto', story, { jobs: dentro, mapa, branches }) : null;
  if (r && !r.erro) return r;
  // sem componente que resolva: o job com o nome da pasta (sigla) e, entre as branches, main e master primeiro
  const sigla = slugDoComponente(pasta.split('/').pop());
  const comNome = dentro.filter(j => j.job.slice(pasta.length + 1).split('/').some(s => slugDoComponente(s).includes(sigla)));
  let cand = comNome.length ? comNome : dentro;
  const ramo = j => normalizar(j.job.split('/').pop());
  const pref = (branches || ['main', 'master', 'develop']).find(b => cand.some(j => ramo(j) === normalizar(b)));
  if (pref) cand = cand.filter(j => ramo(j) === normalizar(pref));
  if (cand.length === 1) return { itens: [{ componente: null, job: cand[0].job, motivo: `pasta ${pasta}${comNome.length ? ', pelo nome' : ''}${pref ? `, branch ${pref}` : ''}` }] };
  const motivo = r?.erro || `${cand.length} jobs possíveis (${cand.slice(0, 4).map(j => j.job).join(', ')}${cand.length > 4 ? '…' : ''})`;
  return { erro: `o JENKINS_JOB (${pasta}) é uma pasta com ${dentro.length} jobs: ${motivo}`, acao: r?.acao || 'marque o componente na story ou aponte o JENKINS_JOB para o job (npm run hefesto -- jobs lista os caminhos)' };
}

// ---------------------------------------------------------------- o agente
export function criarIris(cfg) {
  const log = logger('Íris', cfg);
  function planejar(story, cenarios, pedido = null) {
    const plano = escolherCamadas(story, cenarios, cfg.camadas || [], { pedido, semSinal: cfg.iris?.semSinal || 'todas' });
    if (plano.desconhecidas.length && plano.origem === 'pedido') {
      throw erroCom(`--camadas pede ${plano.desconhecidas.join(', ')}, ${plano.desconhecidas.length > 1 ? 'que não existem' : 'que não existe'} no .env`, 'configuracao',
        `use uma destas: ${(cfg.camadas || []).map(c => c.nome).join(', ')} (ou declare EXECUTOR_${plano.desconhecidas[0].toUpperCase()}=…)`);
    }
    if (!plano.escolhidas.length) {
      throw erroCom(`a story ${story?.key || ''} não diz em qual camada roda`, 'configuracao',
        'marque componente ou label na story, use tags @api/@web/@app no .feature, passe --camadas ou deixe IRIS_SEM_SINAL=todas');
    }
    log(planoTexto(plano));
    if (plano.desconhecidas.length) log(`Pedidas e sem camada no .env: ${plano.desconhecidas.join(', ')}`);
    emitir(cfg, {
      agente: 'Íris', tipo: 'plano', story: story?.key || '', origem: plano.origem,
      escolhidas: plano.escolhidas.map(c => ({ nome: c.nome, motivo: c.motivos[0] })),
      puladas: plano.puladas.map(c => c.nome),
    });
    return plano;
  }
  function avaliar(cenarios, chaves, execucoes, story = '') {
    const resultados = casarCamadas(cenarios, chaves, execucoes);
    const cob = cobertura(resultados, execucoes);
    log(`Cobertura: ${cob.cobertos}/${cob.total} cenário(s) com resultado · ${cob.camadas.map(c => (c.erro ? `${c.nome} não rodou` : `${c.nome} ${c.pass} ok/${c.fail} falha${c.semCenario ? `/${c.semCenario} sem cenário` : ''}`)).join(' · ')}${cob.faltando.length ? ` · ${cob.faltando.length} esperada(s) sem resultado` : ''}`);
    emitir(cfg, {
      agente: 'Íris', tipo: 'cobertura', story, cobertos: cob.cobertos, total: cob.total,
      camadas: cob.camadas.map(c => ({ nome: c.nome, pass: c.pass ?? 0, fail: c.fail ?? 0, semCenario: c.semCenario ?? 0, erro: c.erro ? String(c.erro).slice(0, 120) : null })),
      faltando: cob.faltando.length,
    });
    return { resultados, cobertura: cob };
  }
  return { planejar, avaliar };
}
