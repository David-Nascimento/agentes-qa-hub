// Painel · interface: placar, feed, histórico, cartão do incidente e legenda do modo TV (HTML).
'use strict';

// ================================================================== placar, feed e histórico (HTML)
const formatarS = s => !Number.isFinite(s) ? '—' : s < 90 ? `${s.toFixed(1).replace('.', ',')} s` : `${(s / 60).toFixed(1).replace('.', ',')} min`;
function texto(el, v) { if (el.textContent !== String(v)) el.textContent = v; }
let assinaturaListas = '';
function atualizarPainel() {
  const f = fluxoVisivel();
  atualizarFiltro();
  atualizarCartao();
  atualizarListaAgentes();
  atualizarListaSubagentes();
  texto($('p-story'), f.story || '—');
  texto($('p-etapa'), f.etapa ? `${f.etapa}/5` : '—');
  texto($('p-criterios'), f.pontos != null ? `${f.pontos}/100` : '—');
  texto($('p-cenarios'), f.cenarios ?? '—');
  texto($('p-casos'), f.casosNovos != null ? `${f.casosNovos} novos${f.casosReuso ? ` · ${f.casosReuso} reuso` : ''}` : '—');
  texto($('p-build'), f.build ? (f.build.numero ? `#${f.build.numero} ${f.build.resultado}` : f.build.resultado) : '—');
  texto($('p-ok'), f.totais ? f.totais.pass : (f.build ? f.build.pass : '—'));
  const nFalhas = f.totais ? f.totais.fail : (f.build ? f.build.fail : '—');
  texto($('p-falha'), f.triagem?.nova ? `${nFalhas} · ${f.triagem.nova} nova` : nFalhas);
  const gg = gargalo(f);
  texto($('p-gargalo'), gg ? `${gg.nome} ${gg.pct}%` : '—');
  atualizarIncidente();
  atualizarLegendaTV();
  atualizarLinhaDoTempo(f);
  atualizarEsteira(f);

  const assinatura = `${feed.length}:${feed[0]?.ts}:${feed[0]?.msg}|${historico.length}:${historico[0]?.ts}:${historico.map(h => h.aprovadoPor ?? '').join()}|${monitor?.ts}|${todos.length > 0}|${[...pedidos.values()].map(p => p.id + p.estado).join()}|${filtroStory}`;
  if (assinatura === assinaturaListas) return;
  assinaturaListas = assinatura;
  const ulFeed = $('feed');
  ulFeed.innerHTML = feed.length ? '' : '<li class="vazio">Esperando os agentes…</li>';
  const doFeed = feed.filter(i => daStory(i.story));
  if (feed.length && !doFeed.length) ulFeed.innerHTML = `<li class="vazio">Nada da ${filtroStory} ainda.</li>`;
  for (const i of doFeed.slice(0, 60)) {
    const li = document.createElement('li');
    if (i.erro) li.className = 'erro';
    const tm = document.createElement('time'); tm.textContent = hora(i.ts);
    const ag = document.createElement('span'); ag.className = 'ag'; ag.textContent = i.sub ? `${i.agente} › ${i.sub}` : i.agente; ag.style.color = AGENTES[i.agente]?.cor || '#333';
    const msg = document.createElement('span'); msg.textContent = i.msg;
    li.append(tm, ag, msg); ulFeed.append(li);
  }
  if (monitor) {
    const ul = $('monitor');
    ul.replaceChildren();
    const linhaMon = (nome, direita, classe) => {
      const li = document.createElement('li');
      if (classe) li.className = classe;
      const a = document.createElement('span'); a.className = 'nome'; a.textContent = nome; a.title = nome;
      const b = document.createElement('span'); b.className = 'dir';
      if (direita instanceof Node) b.append(direita); else b.textContent = direita || '';
      li.append(a, b); ul.append(li);
    };
    const quando = `${hora(monitor.ts)}${monitor.proxima ? ` · próxima ${hora(Date.parse(monitor.proxima))}` : ''}`;
    linhaMon('Pipelines', quando, 'titulo');
    for (const p of monitor.pipelines || []) {
      const pill = document.createElement('span');
      const falhou = /FAILURE|UNSTABLE|ABORTED|failure|cancelled|timed_out/.test(p.resultado || '');
      pill.className = `pill ${p.rodando ? 'bloq' : falhou ? 'falha' : 'ok'}`;
      pill.textContent = p.rodando ? `#${p.rodando} rodando` : p.numero ? `#${p.numero} ${p.resultado} · ${formatarS(p.duracaoS)}` : 'sem builds';
      linhaMon(p.nome.replace(/^GitHub [^/\s]+\//, 'GitHub '), pill);
    }
    if ((monitor.lentos || []).length) {
      linhaMon('Cenários mais lentos', '', 'titulo');
      for (const c of monitor.lentos) linhaMon(`${c.instavel ? '⚠ ' : ''}${c.nome}`, `${formatarS(c.duracaoS)} (média ${formatarS(c.mediaS)})`);
    }
    for (const f of monitor.fora || []) linhaMon(`Sem resposta: ${f}`, '', 'titulo');
  }
  // fila do escritório: o que está rodando, o que espera e o que acabou de terminar
  const ulFila = $('fila');
  const lista = [...pedidos.values()].filter(p => daStory(p.story)).sort((a, b) => (ORDEM_PEDIDO[a.estado] - ORDEM_PEDIDO[b.estado]) || b.id - a.id).slice(0, 12);
  if (lista.length) {
    ulFila.innerHTML = '';
    for (const p of lista) {
      const li = document.createElement('li'); li.className = p.estado;
      const a = document.createElement('span'); a.textContent = `#${p.id} ${p.story}${p.tarefas?.length && p.tarefas[0] !== 'gravar' ? ` · ${p.tarefas.join(', ')}` : ''}`;
      const b = document.createElement('span'); b.className = 'estado'; b.textContent = { aguardando: 'na fila', rodando: 'rodando', feito: 'feito', erro: 'erro', cancelado: 'cancelado' }[p.estado] || p.estado;
      if (p.resumo) li.title = p.resumo;
      li.append(a, b); ulFila.append(li);
    }
  }
  const ulHist = $('historico');
  ulHist.innerHTML = historico.length ? '' : '<li class="vazio">Nenhuma story rodada ainda.</li>';
  for (const h of historico.filter(x => daStory(x.story))) {
    const li = document.createElement('li');
    const l1 = document.createElement('div'); l1.className = 'linha1';
    const nome = document.createElement('span'); nome.textContent = h.story;
    const pill = document.createElement('span');
    if (h.erro) { pill.className = 'pill falha'; pill.textContent = `erro na etapa ${h.etapaErro || '?'}`; }
    else if (h.motivo === 'aprovacao') { pill.className = h.aprovadoPor != null ? 'pill ok' : 'pill bloq'; pill.textContent = h.aprovadoPor != null ? `aprovada${h.aprovadoPor ? ' · ' + h.aprovadoPor : ''}` : 'aguardando aprovação'; }
    else if (h.motivo === 'revisao') { pill.className = 'pill falha'; pill.textContent = 'barrada pela Têmis'; }
    else if (h.bloqueado) { pill.className = 'pill bloq'; pill.textContent = 'bloqueada'; }
    else if (h.parcial === 'cenarios' || h.parcial === 'casos') { pill.className = 'pill ok'; pill.textContent = h.parcial === 'cenarios' ? 'cenários prontos' : 'casos criados'; }
    else if (h.totais.fail > 0 || h.resultado === 'FAILURE' || h.resultado === 'ABORTED') { pill.className = 'pill falha'; pill.textContent = h.totais.fail > 0 ? `${h.totais.pass} ok · ${h.totais.fail} falha` : `build ${h.resultado}`; }
    else if (h.resultado === 'UNSTABLE' || h.cenariosSemResultado > 0 || h.cenariosSuspeitos > 0 || h.relatorioVelho > 0 || (!(h.totais.pass > 0) && h.totais.skip > 0)) { pill.className = 'pill bloq'; pill.textContent = `${h.cenariosSemResultado > 0 ? `${h.cenariosSemResultado} cenário(s) não rodou(aram)` : h.cenariosSuspeitos > 0 ? `${h.cenariosSuspeitos} em tempo zero` : h.relatorioVelho > 0 ? 'relatório velho' : 'instável'} · ${h.totais.pass ?? 0} ok${h.totais.skip ? ` · ${h.totais.skip} sem resultado` : ''}`; }
    else { pill.className = 'pill ok'; pill.textContent = `${h.totais.pass ?? 0} ok`; }
    if (h.ref && todos.includes(h.ref)) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'rever'; b.textContent = '▶ Rever';
      b.title = `Assistir de novo a ${h.story}`;
      b.addEventListener('click', () => iniciarReplay(h.ref));
      nome.append(b);
    }
    l1.append(nome, pill);
    const l2 = document.createElement('div'); l2.className = 'linha2';
    l2.textContent = `${h.titulo ? h.titulo + ' · ' : ''}critérios ${h.pontos ?? '—'}/100${h.build ? ' · ' + h.build : ''}${h.triagem?.nova ? ` · ${h.triagem.nova} falha nova` : ''}${h.gargalo ? ` · gargalo: ${h.gargalo.nome} ${h.gargalo.pct}%` : ''} · ${hora(h.ts)}`;
    li.append(l1, l2); ulHist.append(li);
  }
}

const ORDEM_PEDIDO = { rodando: 0, aguardando: 1, erro: 2, feito: 3, cancelado: 4 };
const aberto = ts => { const m = Math.max(0, Math.round((agora() - ts) / 60000)); return m < 1 ? 'agora há pouco' : m < 60 ? `há ${m} min` : `há ${Math.floor(m / 60)} h ${m % 60} min`; };
// linha do tempo (embaixo do escritório): as 5 etapas da story em foco, com o tempo de cada uma,
// a etapa em curso contando e o gargalo marcado
function atualizarLinhaDoTempo(f) {
  const el = $('linha-tempo');
  if (!f.story) { if (el.dataset.chave !== '') { el.dataset.chave = ''; el.innerHTML = '<span class="lt-vazio">Linha do tempo: esperando uma story</span>'; } return; }
  const gg = gargalo(f);
  const seg = NOMES_ETAPA.map((nome, i) => {
    const n = i + 1, tt = f.tempos?.[n];
    const s = tt ? Math.max(0, ((tt.fim ?? (f.fim ? tt.inicio : agora())) - tt.inicio) / 1000) : 0;
    const fixo = f.fim ? estadoDaEtapa(f, n - 1) : null; // UNSTABLE amarelo, etapa pulada cinza
    const estadoSeg = f.erro && f.etapa === n ? 'erro' : fixo === 'instavel' || (fixo === 'erro' && n === 4) ? fixo : fixo === 'falta' && tt ? 'falta' : tt && tt.fim != null ? 'feita' : tt && !f.fim ? 'agora' : 'falta';
    return { n, nome, s, estadoSeg, gargalo: gg && gg.n === n };
  });
  const total = seg.reduce((a, b) => a + b.s, 0) || 1;
  const chave = `${f.story}|${seg.map(x => `${x.estadoSeg}${x.s.toFixed(1)}${x.gargalo ? 'g' : ''}`).join(',')}`;
  if (el.dataset.chave === chave) return;
  el.dataset.chave = chave;
  el.replaceChildren();
  const rot = document.createElement('span'); rot.className = 'lt-story'; rot.textContent = f.story; rot.style.borderColor = f.cor || '#5B4BB7';
  el.append(rot);
  const barra = document.createElement('div'); barra.className = 'lt-barra';
  for (const x of seg) {
    const d = document.createElement('div');
    d.className = `lt-seg ${x.estadoSeg}${x.gargalo ? ' gargalo' : ''}`;
    d.style.flexGrow = x.s > 0 ? String(Math.max(0.12, x.s / total)) : '0.12';
    const nome = document.createElement('b'); nome.textContent = x.nome;
    const tempo = document.createElement('span'); tempo.textContent = x.s > 0 ? formatarS(x.s) : x.estadoSeg === 'falta' ? '—' : '…';
    d.append(nome, tempo);
    d.title = `${x.n}/5 ${x.nome}${x.gargalo ? ' · gargalo' : ''}`;
    barra.append(d);
  }
  const tot = document.createElement('span'); tot.className = 'lt-total'; tot.textContent = formatarS(seg.reduce((a, b) => a + b.s, 0));
  el.append(barra, tot);
}
// quadro da esteira (ADR 0035): fica por cima do escritório, reto e legível; antes era desenhado na parede.
// A story em foco com as 5 etapas, o tempo de cada uma, o status, o gargalo e o resultado; as outras em andamento, uma linha cada.
const SITUACAO_ESTEIRA = {
  erro: ['ERRO · SALA DE INCIDENTE', 'erro'], aguardando: ['AGUARDANDO APROVAÇÃO', 'espera'], bloqueada: ['BLOQUEADA', 'espera'],
  cenarios: ['CENÁRIOS PRONTOS', 'ok'], casos: ['CASOS CRIADOS', 'ok'], falhas: ['COM FALHAS', 'erro'], instavel: ['INSTÁVEL · UNSTABLE', 'espera'], ok: ['CONCLUÍDA', 'ok'],
  andamento: ['EM ANDAMENTO', 'andamento'], parada: ['AGUARDANDO STORY', ''],
};
function situacaoNaEsteira(f) {
  if (!f.story) return 'parada';
  if (f.erro) return 'erro';
  if (f.aguardando && !f.aprovado) return 'aguardando';
  if (f.fim) {
    if (f.bloqueado) return 'bloqueada';
    if (f.parcial === 'cenarios' || f.parcial === 'casos') return f.parcial;
    const res = f.resultado || f.build?.resultado;
    if (f.totais?.fail || res === 'FAILURE' || res === 'ABORTED') return 'falhas';
    return res === 'UNSTABLE' || semAprovado(f) ? 'instavel' : 'ok';
  }
  return f.etapa ? 'andamento' : 'parada';
}
function tempoDaEtapaNaEsteira(f, n) {
  const tt = f.tempos?.[n];
  if (!tt) return '—';
  return formatarS(Math.max(0, ((tt.fim ?? (f.fim ? tt.inicio : agora())) - tt.inicio) / 1000));
}
function atualizarEsteira(f) {
  const el = $('esteira');
  const gg = gargalo(f), sit = situacaoNaEsteira(f);
  const outras = filtroStory ? [] : Object.values(fluxos).filter(o => o !== f && (!o.fim || incidentes.some(i => i.story === o.story)));
  // no fim vale o resultado dos casos da story (como no placar), não a contagem do build inteiro do job
  const resumo = [f.pontos != null ? `crit. ${f.pontos}/100` : null, f.totais ? `${f.totais.pass ?? 0} ok · ${f.totais.fail ?? 0} falha` : f.build ? `${f.build.pass} ok · ${f.build.fail} falha` : null, gg ? `gargalo ${gg.nome} ${gg.pct}%` : null].filter(Boolean).join(' · ');
  const etapas = NOMES_ETAPA.map((nome, i) => ({ nome, estado: f.story ? estadoDaEtapa(f, i) : 'falta', tempo: tempoDaEtapaNaEsteira(f, i + 1), gargalo: gg && gg.n === i + 1 }));
  const chave = JSON.stringify([f.story, f.titulo, sit, resumo, etapas, outras.map(o => [o.story, o.etapa, o.cor, incidentes.some(i => i.story === o.story)])]);
  if (el.dataset.chave === chave) return;
  el.dataset.chave = chave;
  el.replaceChildren();
  const novo = (tag, classe, txt) => { const e = document.createElement(tag); if (classe) e.className = classe; if (txt != null) e.textContent = txt; return e; };
  const cabeca = novo('div', 'es-cabeca');
  cabeca.append(novo('b', null, 'Quadro da esteira'), novo('span', null, outras.length ? `${outras.length + 1} stories` : ''));
  const bloco = novo('div', 'es-story');
  bloco.style.setProperty('--cor', f.cor || '#5B4BB7');
  const topo = novo('div', 'es-topo');
  const [txtSit, classeSit] = SITUACAO_ESTEIRA[sit];
  topo.append(novo('span', 'es-id', f.story || '—'), novo('span', 'es-nome', f.titulo || ''), novo('span', `es-sit ${classeSit}`, txtSit));
  const lista = novo('ol');
  for (const e of etapas) {
    const li = novo('li', `${e.estado}${e.gargalo ? ' gargalo' : ''}`);
    li.append(novo('b', null, e.nome), novo('span', null, e.tempo));
    li.title = `${e.nome}${e.gargalo ? ' · gargalo' : ''}`;
    lista.append(li);
  }
  bloco.append(topo, lista);
  if (resumo) bloco.append(novo('div', 'es-resumo', resumo));
  el.append(cabeca, bloco);
  for (const o of outras.slice(0, 2)) {
    const erro = incidentes.some(i => i.story === o.story);
    const linha = novo('div', 'es-outra');
    linha.style.setProperty('--cor', o.cor || corDaStory(o.story));
    const pontos = novo('span', 'es-pontos');
    for (let i = 0; i < 5; i++) pontos.append(novo('i', estadoDaEtapa(o, i)));
    linha.append(novo('span', 'es-id', o.story), pontos, novo('span', 'es-etapa', erro ? 'incidente' : `${o.etapa || 0}/5 ${NOMES_ETAPA[(o.etapa || 1) - 1] || ''}`));
    el.append(linha);
  }
  if (outras.length > 2) el.append(novo('div', 'es-mais', `+${outras.length - 2} story(s)`));
}
function atualizarIncidente() {
  const card = $('incidente');
  const visivel = incidentes.filter(i => !i.oculto).at(-1);
  if (!visivel) { card.hidden = true; return; }
  card.hidden = false;
  const outros = incidentes.length - 1;
  texto($('incidente-onde'), `${visivel.story ? visivel.story + ' · ' : ''}${visivel.etapa ? `Etapa ${visivel.etapa}/5 · ` : ''}${visivel.agente}${outros ? ` · +${outros} aberto(s)` : ''}`);
  texto($('incidente-msg'), visivel.msg.replace(/^Etapa \d+\/5 · /, ''));
  texto($('incidente-quando'), `aberto ${aberto(visivel.ts)} (às ${hora(visivel.ts)}) · fecha quando ${visivel.ambiente ? 'qualquer story' : `a ${visivel.story}`} ${visivel.etapa ? `passar da etapa ${visivel.etapa}` : 'começar o fluxo'} ou com npm run temis -- resolver ${visivel.story || ''}`.trim());
  const acao = $('incidente-acao');
  acao.hidden = !visivel.acao;
  if (visivel.acao) texto(acao, `Têmis (${visivel.orientacao || visivel.categoria}): ${visivel.acao}`);
}
// Fechar só esconde o cartão: o incidente continua aberto (sala em uso) até a resolução
$('incidente-fechar').addEventListener('click', () => { const v = incidentes.filter(i => !i.oculto).at(-1); if (v) v.oculto = true; atualizarIncidente(); });

// legenda do modo TV: o que está acontecendo agora, em uma linha
function atualizarLegendaTV() {
  if (!document.body.classList.contains('tv')) return;
  const el = $('legenda-tv');
  const f = fluxo || {};
  let frase = 'Aguardando a próxima story';
  if (incidente) frase = `Incidente aberto ${aberto(incidente.ts)} · ${incidente.story ? `${incidente.story} · ` : ''}${incidente.agente}${incidente.etapa ? ` na etapa ${incidente.etapa}/5` : ''}: ${incidente.msg.replace(/^Etapa \d+\/5 · /, '')}`;
  else if (f.story && !f.fim) frase = `${f.story} · ${{ 1: '1/5 Hermes busca a story no Jira', 2: '2/5 Atena avalia os critérios e gera os cenários', 3: '3/5 Hermes cadastra os casos no Zephyr', 4: '4/5 Hefesto roda os testes no Jenkins', 5: '5/5 Hermes grava os resultados no ciclo' }[f.etapa] || 'Zeus recebe a story'}`;
  else if (f.story && f.fim) {
    const gg = gargalo(f);
    frase = `${f.story} ${f.bloqueado ? 'bloqueada: critérios vagos' : `concluída: ${f.totais?.pass ?? 0} ok · ${f.totais?.fail ?? 0} falha`}${gg ? ` · gargalo: ${gg.nome} (${gg.pct}%)` : ''}`;
  }
  if (replay) frase = `Replay · ${frase}`;
  texto(el, frase);
  el.className = incidente ? 'erro' : '';
}

// ================================================================== uso no dia a dia
// filtro por story: aparece quando há mais de uma story; só muda o que se vê
const seletorStory = $('filtro-story');
let assinaturaFiltro = '';
function atualizarFiltro() {
  const lista = storiesConhecidas();
  if (filtroStory && !lista.includes(filtroStory)) lista.push(filtroStory);
  const assinatura = `${lista.join()}|${filtroStory}`;
  if (assinatura === assinaturaFiltro) return;
  assinaturaFiltro = assinatura;
  $('filtro-caixa').hidden = lista.length < 2 && !filtroStory;
  seletorStory.replaceChildren(new Option('Todas', ''), ...lista.map(s => new Option(s, s)));
  seletorStory.value = filtroStory || '';
}
seletorStory.addEventListener('change', () => { filtroStory = seletorStory.value || null; assinaturaListas = ''; atualizarPainel(); });

// cartão do agente (clique no escritório): o que ele fez nas últimas horas, a última falha e o comando útil
let agenteAberto = null, assinaturaCartao = '';
const NOME_SITUACAO = { trabalhando: 'trabalhando', ocioso: 'ocioso', ok: 'terminou bem', erro: 'com erro', dormindo: 'cochilando' };
function abrirCartao(nome) { agenteAberto = nome; assinaturaCartao = ''; atualizarCartao(); }
function fecharCartao() { agenteAberto = null; $('cartao-agente').hidden = true; }
function atualizarCartao() {
  const card = $('cartao-agente');
  if (!agenteAberto || !perfil(agenteAberto)) { card.hidden = true; return; }
  const r = resumoDoAgente(agenteAberto);
  const assinatura = JSON.stringify([r.situacao, r.total, r.feitos[0]?.ts, r.ultimaFalha?.ts, r.comando, Math.floor(agora() / 30000)]);
  card.hidden = false;
  if (assinatura === assinaturaCartao) return;
  assinaturaCartao = assinatura;
  card.style.borderColor = r.cor;
  $('ca-cor').style.background = r.cor;
  texto($('ca-nome'), r.nome);
  texto($('ca-papel'), r.papel);
  texto($('ca-desc'), r.descricao);
  const sit = $('ca-sit'); texto(sit, NOME_SITUACAO[r.situacao] || r.situacao); sit.className = `ca-sit ${r.situacao}`;
  texto($('ca-tit-feitos'), `Últimas ${r.horas} h · ${r.total} ${r.total === 1 ? 'ação' : 'ações'}${r.stories.length ? ` · ${r.stories.join(', ')}` : ''}`);
  const ul = $('ca-feitos'); ul.replaceChildren();
  if (!r.feitos.length) { const li = document.createElement('li'); li.className = 'vazio'; li.textContent = 'Nada registrado nas últimas horas.'; ul.append(li); }
  for (const i of r.feitos) {
    const li = document.createElement('li'); if (i.erro) li.className = 'erro';
    const tm = document.createElement('time'); tm.textContent = hora(i.ts);
    const msg = document.createElement('span'); msg.textContent = curto(i.msg, 90); msg.title = i.msg || '';
    li.append(tm, msg); ul.append(li);
  }
  const falha = $('ca-falha');
  if (r.incidente) texto(falha, `Incidente aberto ${aberto(r.incidente.ts)}${r.incidente.story ? ` na ${r.incidente.story}` : ''}: ${curto(r.incidente.msg, 110)}`);
  else if (r.ultimaFalha) texto(falha, `${hora(r.ultimaFalha.ts)}${r.ultimaFalha.story ? ` · ${r.ultimaFalha.story}` : ''} · ${curto(r.ultimaFalha.msg, 110)}`);
  else texto(falha, 'Nenhuma falha registrada.');
  falha.className = r.incidente || r.ultimaFalha ? 'tem' : '';
  texto($('ca-cmd'), r.comando);
}
$('ca-fechar').addEventListener('click', fecharCartao);
$('ca-copiar').addEventListener('click', () => {
  const b = $('ca-copiar');
  navigator.clipboard?.writeText($('ca-cmd').textContent).then(() => { b.textContent = 'Copiado'; setTimeout(() => { b.textContent = 'Copiar'; }, 1500); }).catch(() => {});
});

// lista lateral: todos os agentes, com papel e situação; clicar abre o cartão e leva ao andar dele
let assinaturaLista = '';
function atualizarListaAgentes() {
  const andares = totalAndares();
  const linhas = ORDEM.map(n => ({ nome: n, papel: AGENTES[n]?.papel || 'agente', cor: AGENTES[n]?.cor || '#888',
    situacao: atores[n] && dormindo(n) ? 'dormindo' : estado[n]?.situacao || 'ocioso', piso: MESAS[n]?.piso ?? 0 }));
  const assinatura = JSON.stringify([linhas, agenteAberto, andares]);
  if (assinatura === assinaturaLista) return;
  assinaturaLista = assinatura;
  texto($('la-total'), `${linhas.length}`);
  const ul = $('la-lista'); ul.replaceChildren();
  for (const l of linhas) {
    const li = document.createElement('li');
    const b = document.createElement('button'); b.type = 'button';
    b.style.setProperty('--cor', l.cor);
    if (l.nome === agenteAberto) b.className = 'aberto';
    const cor = document.createElement('span'); cor.className = 'la-cor';
    const nome = document.createElement('span'); nome.className = 'la-nome'; nome.textContent = l.nome;
    const sit = document.createElement('span'); sit.className = `la-sit ${l.situacao}`; sit.textContent = NOME_SITUACAO[l.situacao] || l.situacao;
    const papel = document.createElement('span'); papel.className = 'la-papel';
    papel.textContent = andares > 1 ? `${l.papel} · ${l.piso === 0 ? 'térreo' : `${l.piso}º andar`}` : l.papel;
    b.title = `${l.nome}: ${l.papel}`;
    b.append(cor, nome, sit, papel);
    b.addEventListener('click', () => {
      if (agenteAberto === l.nome) { fecharCartao(); assinaturaLista = ''; return; }
      seguir = false; pisoVisivel = l.piso; abrirCartao(l.nome); assinaturaLista = '';
    });
    li.append(b); ul.append(li);
  }
}

// lista da direita (ADR 0039): os subagentes, separados dos agentes e agrupados pelo titular
let assinaturaSubs = '';
function atualizarListaSubagentes() {
  const grupos = Object.entries(EQUIPES).map(([tit, subs]) => ({ tit, cor: AGENTES[tit]?.cor || '#888',
    subs: subs.map(n => ({ nome: n, papel: SUBAGENTES[n].papel, cor: SUBAGENTES[n].cor, situacao: estado[n]?.situacao || 'ocioso' })) }));
  const assinatura = JSON.stringify([grupos, agenteAberto]);
  if (assinatura === assinaturaSubs) return;
  assinaturaSubs = assinatura;
  texto($('ls-total'), `${Object.keys(SUBAGENTES).length}`);
  const ul = $('ls-lista'); ul.replaceChildren();
  for (const gr of grupos) {
    const cab = document.createElement('li'); cab.className = 'ls-titular'; cab.style.setProperty('--cor', gr.cor);
    const nome = document.createElement('b'); nome.textContent = gr.tit;
    const qt = document.createElement('small'); qt.textContent = `${gr.subs.length} subagente${gr.subs.length === 1 ? '' : 's'}`;
    cab.append(nome, qt); ul.append(cab);
    for (const l of gr.subs) {
      const li = document.createElement('li');
      const b = document.createElement('button'); b.type = 'button';
      b.style.setProperty('--cor', l.cor);
      if (l.nome === agenteAberto) b.className = 'aberto';
      const cor = document.createElement('span'); cor.className = 'la-cor';
      const n = document.createElement('span'); n.className = 'la-nome'; n.textContent = l.nome;
      const sit = document.createElement('span'); sit.className = `la-sit ${l.situacao}`; sit.textContent = NOME_SITUACAO[l.situacao] || l.situacao;
      const papel = document.createElement('span'); papel.className = 'la-papel'; papel.textContent = l.papel;
      b.title = `${l.nome}, subagente ${daDo(gr.tit)} ${gr.tit}: ${l.papel}`;
      b.append(cor, n, sit, papel);
      b.addEventListener('click', () => {
        if (agenteAberto === l.nome) { fecharCartao(); assinaturaSubs = ''; return; }
        seguir = false; pisoVisivel = SUB_MESAS[l.nome]?.piso ?? pisoVisivel; abrirCartao(l.nome); assinaturaSubs = '';
      });
      li.append(b); ul.append(li);
    }
  }
}
