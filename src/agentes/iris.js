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

const ICONE = { pass: '✅', fail: '❌', skip: '⚪', blocked: '⛔' };

// execucoes: [{ camada, onde, origem, ref, build: { casos } } | { camada, erro }]
export function casarCamadas(cenarios, chaves, execucoes) {
  const ok = execucoes.filter(x => x.build);
  const porCamada = Object.fromEntries(ok.map(x => [x.camada, casarResultados(cenarios, chaves, x.build.casos, x.onde)]));
  return cenarios.map((c, i) => {
    const camadas = {};
    for (const x of ok) {
      const r = porCamada[x.camada][i];
      if (r.encontrado) camadas[x.camada] = { status: r.status, duracao: r.duracao, erro: r.erro, teste: r.teste, origem: x.origem, ref: x.ref };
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

// ---------------------------------------------------------------- o agente
export function criarIris(cfg) {
  const log = logger('Íris', cfg);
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
  return { avaliar };
}
