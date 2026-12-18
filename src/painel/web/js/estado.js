// Painel · estado: o que cada evento muda (agentes, fluxos por story, incidentes, feed, histórico).
// Só regras e dados: nada de desenho nem de HTML aqui (testado fora do navegador).
'use strict';

// ================================================================== agentes
// Os agentes do núcleo têm visual próprio. Qualquer outro nome que aparecer nos eventos (um agente
// registrado no Jano, por exemplo) ganha uma mesa automaticamente, com cores geradas a partir do nome.
const CONHECIDOS = {
  Zeus:    { cor: '#5B4BB7', papel: 'orquestração',        cabelo: '#ECECEC', pele: '#EDC29A', calca: '#2B3A55', extra: 'zeus' },
  Atena:   { cor: '#2F7A4F', papel: 'critérios + cenários', cabelo: '#5B3A1E', pele: '#F2C9A0', calca: '#33415C', extra: 'atena' },
  Hermes:  { cor: '#2563A8', papel: 'Jira + Zephyr',        cabelo: '#2B2B2B', pele: '#C98F63', calca: '#33415C', extra: 'hermes' },
  Hefesto: { cor: '#C2542D', papel: 'execução dos testes',              cabelo: '#7A2E12', pele: '#E0AC7E', calca: '#3B3B3B', extra: 'hefesto' },
  Argos:   { cor: '#7A3E9D', papel: 'monitoramento',        cabelo: '#1F1F2E', pele: '#D9A77E', calca: '#2B3A55', extra: 'argos' },
  'Têmis': { cor: '#23877B', papel: 'supervisão',           cabelo: '#3B2A1A', pele: '#E8B98F', calca: '#2B3A55', extra: 'temis' },
  'Mnemósine': { cor: '#8E3B5E', papel: 'memória e triagem', cabelo: '#C9C3BA', pele: '#E3B48C', calca: '#3A2E4A', extra: 'mnemosine' },
  'Íris':    { cor: '#1F7FBF', papel: 'cobertura por camada', cabelo: '#5A3A22', pele: '#B9825A', calca: '#2B3A55', extra: 'iris' },
  'Héstia':  { cor: '#C2542D', papel: 'guardiã do escritório', cabelo: '#4A2A1C', pele: '#E6B08A', calca: '#3A2E40', extra: 'hestia' },
  Jano:      { cor: '#9A6B2F', papel: 'porteiro dos agentes', cabelo: '#2E2A26', pele: '#D9A77E', calca: '#3A2E4A', extra: 'jano' },
  'Cairós':  { cor: '#B5872F', papel: 'quadro do Jira', cabelo: '#2A2433', pele: '#D9A77E', calca: '#2B3A55', extra: 'cairos' },
  Eco:       { cor: '#3E8E7E', papel: 'avisos (Teams, e-mail)', cabelo: '#6B4A2E', pele: '#EBC39C', calca: '#2B3A55', extra: 'eco' },
  Talos:     { cor: '#A8692F', papel: 'regressões', cabelo: '#7A4A1E', pele: '#C98A4B', calca: '#4A3A2E', extra: 'talos' },
};
// Subagentes (ADR 0039): peças leves dentro de um titular. Não entram em ORDEM nem ganham sala:
// sentam em mesas menores, junto do titular, no andar das equipes, e têm a lista própria à direita.
// Os eventos chegam com o titular em `agente` e o subagente em `subagente`.
const SUBAGENTES = {
  'Métis':    { titular: 'Atena',  papel: 'avalia os critérios', cor: '#4E9A6B', cabelo: '#2E2A26', pele: '#E6B08A', calca: '#33415C', extra: null },
  Nice:       { titular: 'Atena',  papel: 'escreve os cenários', cor: '#7AAF4E', cabelo: '#C9A24A', pele: '#F2C9A0', calca: '#3A2E4A', extra: null },
  'Pã':       { titular: 'Hermes', papel: 'lê a story no Jira', cor: '#3D7FC4', cabelo: '#6B4A2E', pele: '#C98F63', calca: '#33415C', extra: null },
  'Autólico': { titular: 'Hermes', papel: 'cria os casos no Zephyr', cor: '#5A6FC0', cabelo: '#1F1F2E', pele: '#E0AC7E', calca: '#2B3A55', extra: null },
  Eudoro:     { titular: 'Hermes', papel: 'grava os resultados no ciclo', cor: '#2E8FB0', cabelo: '#7A4A1E', pele: '#D9A77E', calca: '#3B3B3B', extra: null },
};
const EQUIPES = {}; // titular → subagentes, na ordem acima
for (const [n, s] of Object.entries(SUBAGENTES)) (EQUIPES[s.titular] ||= []).push(n);
const temEquipe = nome => !!EQUIPES[nome];
const perfil = nome => AGENTES[nome] || SUBAGENTES[nome];
const FEMININOS = new Set(['Atena', 'Têmis', 'Íris', 'Mnemósine', 'Héstia']);
const daDo = nome => (FEMININOS.has(nome) ? 'da' : 'do');
const POR_ANDAR = 10;   // cada sala comporta 10 agentes; o 11º sobe para o próximo andar
const MAX_AGENTES = 30;
const AGENTES = {}, ORDEM = [], estado = {}, atores = {}, MESAS = {};
const SUB_MESAS = {}; // subagente → mesa menor { cx, sy, piso, larg }
const ultimoDaEquipe = {}; // titular → o subagente que falou por último (fica trabalhando enquanto a etapa do titular durar)
for (const n of Object.keys(SUBAGENTES)) estado[n] = { situacao: 'ocioso', ultimo: 0, badgeAte: 0 };
let fluxo = null;
let monitor = null; // último resumo do Argos
let incidente = null; // incidente aberto mais recente (a sala fica em uso enquanto houver algum)
const incidentes = [];  // abertos, um por story/etapa, até a resolução (ADR 0024)
const fluxos = {};      // story → fluxo; `fluxo` é a story em foco no quadro
const FLUXO_DO_EVENTO = new Set(['pedido', 'trabalho_inicio', 'trabalho', 'etapa', 'story', 'avaliacao', 'cenarios', 'casos', 'build', 'fluxo_fim', 'erro', 'plano', 'cobertura', 'triagem', 'revisao', 'aguardando_aprovacao']);
const CORES_STORY = ['#3FA7D6', '#E8A33D', '#B76BD6', '#2F9E6B', '#E5484D', '#5B4BB7', '#D9688A', '#7A8F2E'];
const corDaStory = s => CORES_STORY[hash(String(s)) % CORES_STORY.length];
const algumaRodando = (exceto = null) => Object.values(fluxos).some(o => !o.fim && o.story !== exceto);
const rodando = () => Object.values(fluxos).filter(o => !o.fim);
// guarda só as stories recentes: as em andamento e as 6 últimas que terminaram
function limparFluxosVelhos() {
  const fim = Object.values(fluxos).filter(o => o.fim).sort((a, b) => (b.inicio || 0) - (a.inicio || 0));
  for (const o of fim.slice(6)) delete fluxos[o.story];
}

// ---------- incidentes (ADR 0024 e 0028): quem abre e quem resolve é a Têmis, no back.
// O painel só mostra: incidente_aberto põe na sala, incidente_resolvido tira. Nenhuma regra aqui.
function abrirIncidente(e, ts) {
  const id = e.incidente;
  // o mesmo erro de novo na mesma story e etapa: a Têmis substituiu o anterior
  for (let k = incidentes.length - 1; k >= 0; k--) if (incidentes[k].id === id || (incidentes[k].story === (e.story || null) && incidentes[k].etapa === (e.etapa || null))) incidentes.splice(k, 1);
  incidentes.push({ id, story: e.story || null, etapa: e.etapa || null, agente: estado[e.alvo] ? e.alvo : 'Zeus', msg: e.erro || e.msg || 'Erro', ts: e.abertoEm ? Date.parse(e.abertoEm) : ts, categoria: e.categoria || '', ambiente: !!e.ambiente, job: e.job || null, acao: e.acao || '', orientacao: e.categoria || '', oculto: false });
  incidente = incidentes.at(-1);
}
// o retrato que o servidor manda ao conectar (os abertos no banco): substitui a lista
function incidentesAbertos(lista) {
  const ocultos = new Set(incidentes.filter(i => i.oculto).map(i => i.id));
  incidentes.length = 0;
  for (const e of lista) abrirIncidente(e, agora());
  for (const i of incidentes) i.oculto = ocultos.has(i.id);
  incidente = incidentes.at(-1) || null;
}
function resolverIncidentes(e) {
  if (e.tipo !== 'incidente_resolvido' || !incidentes.length) return [];
  // decisão da Têmis (com id) ou o pedido da pessoa (npm run temis -- resolver, sem id)
  const fechar = e.incidente != null ? incidentes.filter(i => i.id === e.incidente) : incidentes.filter(i => !e.story || i.story === e.story);
  if (!fechar.length) return [];
  const via = e.via && e.via !== 'manual' ? e.via : `resolvido por ${e.por || 'QA'}`;
  for (const i of fechar) {
    incidentes.splice(incidentes.indexOf(i), 1);
    for (const h of historico) if (h.erro && h.story === i.story && !h.resolvido) h.resolvido = via;
  }
  incidente = incidentes.at(-1) || null;
  return fechar.map(i => ({ story: i.story, etapa: i.etapa, agente: i.agente, via }));
}
let replay = null;    // { eventos, i, pausado, vel, story } quando revendo uma story
const todos = [];     // todos os eventos recebidos (para o replay)
const NOMES_ETAPA = ['story', 'critério', 'casos', 'build', 'grava'];

// cronômetro: fecha a etapa aberta no instante ts
function fecharEtapa(f, ts) {
  const aberta = f?.tempos?.[f.etapa];
  if (aberta && aberta.fim == null) aberta.fim = ts;
}
function duracoes(f) {
  return Object.entries(f?.tempos || {}).filter(([, v]) => v.fim != null).map(([n, v]) => ({ n: +n, s: Math.max(0, (v.fim - v.inicio) / 1000) }));
}
function gargalo(f) {
  const d = duracoes(f);
  const total = d.reduce((a, b) => a + b.s, 0);
  if (d.length < 2 || total <= 0) return null;
  const maior = d.reduce((a, b) => (b.s > a.s ? b : a));
  return { n: maior.n, nome: NOMES_ETAPA[maior.n - 1] || `etapa ${maior.n}`, s: maior.s, pct: Math.round((maior.s / total) * 100) };
}
// terminou com 0 ok e algum teste pulado ou sem resultado: tão duvidoso quanto UNSTABLE (amarelo)
// ou com cenário esperado que não voltou no relatório (ADR 0041)
const semAprovado = f => !!(f.fim && ((f.cenariosSemResultado || 0) > 0 || (f.cenariosSuspeitos || 0) > 0 || (f.relatorioVelho || 0) > 0 || (f.totais && !(f.totais.pass > 0) && (f.totais.skip || 0) + (f.totais.blocked || 0) > 0)));
// situação de cada etapa de uma story: feita, agora, erro, bloqueada (barrada ou esperando aprovação),
// instavel (build UNSTABLE) ou falta. Etapa que não aconteceu fica cinza (falta), não verde: casos sem
// nenhum caso criado nem reaproveitado, e a gravação sem nada gravado (tarefa executar ou ciclo vazio).
function estadoDaEtapa(f, i) {
  const n = i + 1;
  if (f.erro && f.etapa === n) return 'erro';
  if (n === 4 && f.build && (f.etapa > 4 || f.fim)) {
    if (f.build.resultado === 'FAILURE' || f.build.resultado === 'ABORTED') return 'erro';
    if (f.build.resultado === 'UNSTABLE' || semAprovado(f)) return 'instavel';
  }
  if (f.fim && !f.erro && !f.bloqueado) {
    if (n === 3 && f.casosNovos === 0 && !f.casosReuso) return 'falta';
    if (n === 5 && (f.parcial === 'executar' || f.gravados === 0)) return 'falta';
  }
  if (f.fim && f.bloqueado && f.etapa === n) return 'bloqueada';
  if (f.etapa > n || (f.fim && !f.bloqueado && f.etapa >= n)) return 'feita';
  if (f.etapa === n && !f.fim) return f.aguardando ? 'bloqueada' : 'agora';
  return 'falta';
}
const feed = [], historico = [];
const pedidos = new Map(); // fila do escritório (ADR 0026): id → { id, story, tarefas, estado, ts }

function garantirAgente(nome) {
  if (!nome || AGENTES[nome]) return;
  if (!/^[\p{L}][\p{L}\d _-]{0,19}$/u.test(nome) || ORDEM.length >= MAX_AGENTES) return;
  const h = hash(nome);
  AGENTES[nome] = CONHECIDOS[nome] || {
    cor: `hsl(${h % 360} 52% 40%)`,
    papel: 'agente',
    cabelo: `hsl(${(h >> 3) % 360} 30% 22%)`,
    pele: ['#F2C9A0', '#C98F63', '#E0AC7E', '#8D5A3B'][h % 4],
    calca: '#33415C',
    extra: null,
  };
  ORDEM.push(nome);
  estado[nome] = { situacao: 'ocioso', ultimo: 0, badgeAte: 0 };
  distribuirMesas();
  atores[nome] = { nome, x: 0, y: 0, piso: MESAS[nome].piso, oculto: false, local: `mesa:${nome}`, caminho: [], destino: null, chegou: null, pose: 'sentado', fase: 0, carregando: null, bolha: null, emote: null, pulaAte: 0 };
  for (const a of Object.values(atores)) if (!a.caminho.length) teleportar(a, a.local);
}
// ================================================================== estado (vem dos eventos)
function marcar(nome, situacao, ts = agora(), duracao = 0) {
  const s = estado[nome];
  if (!s) return;
  s.situacao = situacao;
  s.ultimo = ts;
  s.badgeAte = duracao ? ts + duracao : 0;
}

function aplicar(e, recente) {
  garantirAgente(e.agente);
  garantirAgente(e.ativo);
  garantirAgente(e.para);
  // agente registrado (Jano, ADR 0025) pode trazer a cor dele
  if (e.tipo === 'trabalho_inicio' && e.para && AGENTES[e.para] && !CONHECIDOS[e.para] && /^#[0-9a-f]{6}$/i.test(e.cor || '')) AGENTES[e.para].cor = e.cor;
  const ts = e.ts ? Date.parse(e.ts) : agora();
  const t = recente ? agora() : ts;
  // várias stories (ADR 0024): cada evento vai para o fluxo da story dele; sem story, para o fluxo em foco
  let f = e.story && e.tipo !== 'fluxo_inicio' ? fluxos[e.story] || null : fluxo;
  if (f && FLUXO_DO_EVENTO.has(e.tipo)) fluxo = f; // o quadro mostra a story que acabou de andar
  e._resolveu = resolverIncidentes(e);
  switch (e.tipo) {
    case 'fluxo_inicio':
      f = fluxo = fluxos[e.story] = { story: e.story, titulo: '', etapa: 0, ativo: null, inicio: ts, dryRun: e.dryRun, job: e.job, fim: false, tempos: {}, cor: corDaStory(e.story) };
      limparFluxosVelhos();
      if (!algumaRodando(e.story)) for (const n of ORDEM) marcar(n, 'ocioso', t);
      marcar('Zeus', 'trabalhando', t);
      break;
    case 'etapa':
      if (!f) f = fluxo = fluxos[e.story || '?'] = { story: e.story, etapa: 0, tempos: {}, cor: corDaStory(e.story || '?') };
      fecharEtapa(f, ts);
      f.tempos ||= {};
      f.tempos[e.etapa] = { inicio: ts, fim: null };
      f.etapa = e.etapa;
      f.ativo = e.ativo;
      // quem trabalha numa etapa de outra story continua trabalhando
      const ocupados = new Set(Object.values(fluxos).filter(o => o !== f && !o.fim && o.ativo).map(o => o.ativo));
      for (const n of ORDEM) if (n !== 'Zeus' && n !== e.ativo && !ocupados.has(n) && estado[n].situacao === 'trabalhando') marcar(n, 'ocioso', t);
      marcar(e.ativo, 'trabalhando', t);
      marcar('Zeus', 'trabalhando', t);
      break;
    case 'story': if (f) f.titulo = e.titulo; break;
    case 'avaliacao': if (f) { f.pontos = e.pontos; f.vagos = e.vagos; } break;
    case 'cenarios': if (f) { f.cenarios = e.total; f.origem = e.origem; } break;
    case 'casos': if (f) { f.casosNovos = e.novos; f.casosReuso = e.reaproveitados; } break;
    case 'build':
      if (f) {
        // com camadas (api, web, app) chega um build por camada: o placar soma e o quadro lista as camadas
        const antes = e.camada && f.build?.camadas ? f.build : null;
        f.build = antes
          ? { ...antes, pass: antes.pass + e.pass, fail: antes.fail + e.fail, camadas: [...antes.camadas, e.camada], resultado: e.fail > 0 ? 'UNSTABLE' : antes.resultado }
          : { job: e.job, numero: e.numero, resultado: e.resultado, pass: e.pass, fail: e.fail, camadas: e.camada ? [e.camada] : null };
      }
      marcar(e.agente || 'Hefesto', e.fail > 0 || e.resultado === 'FAILURE' ? 'erro' : 'ok', t, 8000);
      break;
    case 'fluxo_fim':
      if (f) { fecharEtapa(f, ts); f.fim = true; f.totais = e.totais; f.etapa = e.bloqueado || e.parcial ? f.etapa : 5; f.ativo = null; f.bloqueado = !!e.bloqueado; f.parcial = e.parcial || null; f.resultado = e.buildResultado || null; f.gravados = e.gravados ?? null; f.cenariosSemResultado = e.cenariosSemResultado || 0; f.cenariosSuspeitos = e.cenariosSuspeitos || 0; f.relatorioVelho = e.relatorioVelho || 0; }
      if (!replay) {
        historico.unshift({ story: e.story, titulo: e.titulo || f?.titulo || '', totais: e.totais || {}, pontos: e.pontos ?? f?.pontos, build: e.build, resultado: e.buildResultado || f?.build?.resultado || null, cenariosSemResultado: e.cenariosSemResultado || 0, cenariosSuspeitos: e.cenariosSuspeitos || 0, relatorioVelho: e.relatorioVelho || 0, bloqueado: !!e.bloqueado, motivo: e.motivo || null, parcial: e.parcial || null, triagem: e.triagem || f?.triagem || null, ts, gargalo: gargalo(f), ref: e });
        historico.splice(30);
      }
      if (!algumaRodando(e.story)) for (const n of ORDEM) if (estado[n].situacao === 'trabalhando') marcar(n, 'ocioso', t); else estado[n].ultimo = t;
      marcar('Zeus', e.bloqueado || (e.totais && e.totais.fail > 0) || ['UNSTABLE', 'FAILURE', 'ABORTED'].includes(e.buildResultado) ? 'erro' : 'ok', t, 9000);
      break;
    case 'erro':
      marcar(estado[e.agente] ? e.agente : 'Zeus', 'erro', t, 9000);
      if (f && !f.fim) {
        fecharEtapa(f, ts);
        f.fim = true;
        f.erro = true;
        if (!replay) {
          historico.unshift({ story: f.story, titulo: f.titulo || '', totais: {}, pontos: f.pontos, build: '', erro: true, etapaErro: e.etapa || f.etapa, ts, gargalo: gargalo(f), ref: e });
          historico.splice(30);
        }
      }
      break;
    case 'triagem':
      if (f) f.triagem = e.contagem || {};
      break;
    case 'revisao':
      if (f && !f.fim) f.revisao = e.aprovado ? 'ok' : 'bloqueada';
      marcar('Têmis', e.aprovado ? 'ok' : 'erro', t, 6000);
      break;
    case 'aguardando_aprovacao':
      if (f && !f.fim) f.aguardando = true;
      marcar('Têmis', 'trabalhando', t);
      break;
    case 'aprovacao':
      if (f && f.story === e.story) { f.aguardando = false; f.aprovado = e.por || true; }
      for (const h of historico) if (h.story === e.story && h.motivo === 'aprovacao') h.aprovadoPor = e.por || '';
      marcar('Têmis', 'ok', t, 5000);
      break;
    case 'tentativa':
      marcar('Têmis', 'trabalhando', t);
      break;
    case 'prazo':
    case 'lenta':
      if (f && !f.fim && e.etapa) { f.prazos ||= {}; f.prazos[e.etapa] = e.tipo; }
      marcar('Têmis', 'trabalhando', t);
      break;
    case 'escalada':
      marcar('Têmis', 'erro', t, 9000);
      break;
    case 'monitor_inicio':
      marcar('Argos', 'trabalhando', t);
      break;
    case 'monitor':
      monitor = { ...e, ts };
      marcar('Argos', (e.pipelines || []).some(p => /FAILURE|UNSTABLE|failure|timed_out/.test(p.resultado || '')) || (e.fora || []).length ? 'erro' : 'ok', t, 6000);
      break;
    case 'alerta':
      marcar('Argos', e.nivel === 'erro' ? 'erro' : 'trabalhando', t, e.nivel === 'erro' ? 6000 : 0);
      break;
    case 'log':
      if (e.subagente && SUBAGENTES[e.subagente]?.titular === e.agente) { marcar(e.subagente, 'trabalhando', t); ultimoDaEquipe[e.agente] = e.subagente; }
      if (estado[e.agente] && estado[e.agente].situacao !== 'erro' && (!f || f.fim || e.agente === f.ativo || e.agente === 'Zeus')) marcar(e.agente, 'trabalhando', t);
      break;
    case 'quadro':
      marcar('Cairós', 'ok', t, 5000);
      break;
    case 'quadro_rodada':
      marcar('Cairós', 'trabalhando', t, 2500);
      break;
    case 'comparacao':
      // ADR 0037: regressão deixa o Talos preocupado; só a cobertura mudou, alerta; nada mudou, ok
      marcar('Talos', e.veredito === 'regressao' ? 'erro' : e.veredito === 'atencao' ? 'trabalhando' : 'ok', t, 8000);
      break;
    case 'aviso':
      marcar('Eco', (e.canais || []).length ? 'ok' : 'erro', t, 5000);
      break;
    case 'incidente_aberto':
      abrirIncidente(e, ts);
      break;
    case 'incidente_orientado':
      { const alvo = incidentes.find(i => i.id === e.incidente); if (alvo) Object.assign(alvo, { acao: e.acao || alvo.acao, orientacao: e.categoria || alvo.orientacao, categoria: e.categoria || alvo.categoria, ambiente: !!e.ambiente }); }
      break;
    case 'incidente_resolvido':
      marcar('Têmis', 'ok', t, 6000);
      break;
    case 'pedido': {
      // fila do escritório: aguardando → rodando → feito | erro (o banco é a fonte; aqui só a visão)
      const p = pedidos.get(e.pedido) || { id: e.pedido, story: e.story, tarefas: e.tarefas || [], criado: ts };
      Object.assign(p, { estado: e.estado, ts, resumo: e.resumo || e.msg || p.resumo || '', tarefas: e.tarefas || p.tarefas });
      pedidos.set(e.pedido, p);
      if (pedidos.size > 40) for (const [k, v] of pedidos) if (['feito', 'erro', 'cancelado'].includes(v.estado)) { pedidos.delete(k); if (pedidos.size <= 40) break; }
      marcar('Héstia', e.estado === 'rodando' || e.estado === 'aguardando' ? 'trabalhando' : e.estado === 'erro' ? 'erro' : 'ok', t, 5000);
      break;
    }
    case 'escritorio':
      marcar('Héstia', e.estado === 'aberto' ? 'ok' : 'ocioso', t, 5000);
      break;
    case 'trabalho_inicio':
      if (f) f.extra = e.para;
      marcar('Jano', 'trabalhando', t);
      marcar(e.para, 'trabalhando', t);
      break;
    case 'trabalho':
      if (f) { f.extra = null; (f.pareceres ||= []).push({ agente: e.agente, status: e.status }); }
      marcar('Jano', 'ocioso', t);
      marcar(e.agente, e.status === 'falha' ? 'erro' : 'ok', t, 8000);
      break;
  }
  for (const i of e._resolveu || []) { feed.unshift({ ts, agente: 'Têmis', msg: `Incidente ${i.story ? `da ${i.story} ` : ''}(etapa ${i.etapa || '?'}) resolvido: ${i.via}`, erro: false }); feed.splice(80); }
  if (e.tipo === 'pedido') { const txt = { aguardando: e.retomado ? 'volta para a fila (retoma do último ponto)' : 'na fila', rodando: e.tentativa > 1 ? 'retomando' : 'começou', feito: e.resumo ? e.resumo.replace(/^\S+\s/, '') : 'terminou', erro: `parou: ${e.msg || 'erro'}` }[e.estado] || e.estado; feed.unshift({ ts, agente: 'Héstia', msg: `Pedido #${e.pedido} ${e.story}${e.tarefas?.length ? ` (${e.tarefas.join(', ')})` : ''}: ${txt}`, erro: e.estado === 'erro' }); feed.splice(80); }
  if (e.tipo === 'quadro') { feed.unshift({ ts, agente: 'Cairós', msg: e.msg || `${e.story} caiu em ${e.status}`, erro: false }); feed.splice(80); }
  if (e.tipo === 'comparacao') { feed.unshift({ ts, agente: 'Talos', msg: e.msg || `${e.job || 'JUnit'} ${e.de} → ${e.para}: ${e.veredito}`, erro: e.veredito === 'regressao' }); feed.splice(80); }
  if (e.tipo === 'aviso') { feed.unshift({ ts, agente: 'Eco', msg: e.msg || 'Aviso enviado', erro: !(e.canais || []).length }); feed.splice(80); }
  if (e.tipo === 'bug') { feed.unshift({ ts, agente: 'Mnemósine', msg: e.jaExistia ? `${e.caso}: o mesmo erro já tem o bug ${e.bug}` : `Bug ${e.bug} aberto para ${e.caso}`, erro: false }); feed.splice(80); }
  if (e.tipo === 'trabalho_inicio') { feed.unshift({ ts, agente: 'Jano', msg: `${e.para} (${e.papel || 'agente registrado'}) entra no fluxo da ${e.story || 'story'}`, erro: false }); feed.splice(80); }
  if (e.tipo === 'trabalho') { feed.unshift({ ts, agente: e.agente, msg: `Parecer ${e.status}: ${e.resumo || ''}`, erro: e.status === 'falha' }); feed.splice(80); }
  if (e.tipo === 'triagem') {
    const rot = { nova: 'nova', recorrente: 'recorrente', conhecida: 'conhecida', instavel: 'instável' };
    feed.unshift({ ts, agente: e.agente || 'Mnemósine', msg: `Triagem: ${(e.itens || []).map(i => `${i.chave || i.nome} ${rot[i.tipo] || i.tipo}${i.camada ? ` no ${i.camada}` : ''}${i.bug ? ` (${i.bug})` : i.provavel ? ` (possível ${i.provavel})` : ''}`).join(' · ')}`, erro: (e.contagem?.nova || 0) > 0 });
    feed.splice(80);
  }
  if (e.tipo === 'plano') {
    feed.unshift({ ts, agente: 'Íris', msg: `Plano: ${(e.escolhidas || []).map(c => `${c.nome} (${c.motivo})`).join(' · ')}${(e.puladas || []).length ? ` · fora: ${e.puladas.join(', ')}` : ''}`, erro: false });
    feed.splice(80);
  }
  if (e.tipo === 'cobertura') {
    feed.unshift({ ts, agente: 'Íris', msg: `Cobertura: ${e.cobertos}/${e.total} cenário(s) · ${(e.camadas || []).map(c => (c.erro ? `${c.nome} não rodou` : `${c.nome} ${c.pass} ok/${c.fail} falha`)).join(' · ')}${e.faltando ? ` · ${e.faltando} esperada(s) faltando` : ''}`, erro: (e.camadas || []).some(c => c.erro) });
    feed.splice(80);
  }
  const DA_TEMIS = { revisao: 1, aguardando_aprovacao: 1, aprovacao: 1, tentativa: 1, prazo: 1, lenta: 1, escalada: 1 };
  if (DA_TEMIS[e.tipo]) {
    const msg = e.tipo === 'revisao'
      ? (e.aprovado ? `Revisão ok${e.avisos ? ` · ${e.avisos} aviso(s)` : ''}: liberado para gravar` : `Gravação bloqueada: ${e.msg || ''}`)
      : e.tipo === 'escalada' ? `Escalado (${e.categoria}): ${e.acao || ''}` : e.msg;
    feed.unshift({ ts, agente: 'Têmis', msg, erro: (e.tipo === 'revisao' && !e.aprovado) || e.tipo === 'escalada' });
    feed.splice(80);
  }
  if (e.tipo === 'log' || e.tipo === 'erro' || e.tipo === 'alerta') {
    const sub = SUBAGENTES[e.subagente]?.titular === e.agente ? e.subagente : undefined;
    feed.unshift({ ts, agente: e.agente, ...(sub ? { sub } : {}), msg: e.msg, erro: e.tipo === 'erro' || e.nivel === 'erro' || (e.tipo !== 'alerta' && /falh|erro|FAILURE/i.test(e.msg || '')) });
    feed.splice(80);
  }
  // cada linha nova do feed ganha a story do evento e vai para o caderno do agente
  for (const i of feed) { if (i.visto) break; i.visto = true; if (i.story === undefined) i.story = e.story || null; anotarNoCaderno(i); }
}

// ================================================================== uso no dia a dia
// Caderno de cada agente (cartão ao clicar): as linhas do feed que são dele, com a story do evento.
const cadernos = {};   // nome → últimas 40 linhas { ts, msg, erro, story }
function anotarNoCaderno(i) {
  if (!i.agente) return;
  for (const n of i.sub ? [i.agente, i.sub] : [i.agente]) { // a linha do subagente vale para ele e para o titular
    const c = (cadernos[n] ||= []);
    c.unshift(i); c.splice(40);
  }
}
// o comando útil de cada agente: só texto para copiar, o painel não roda nada
const COMANDOS = {
  Zeus: 'npm run zeus -- {story}', Atena: 'npm run atena -- avaliar {story}', Hermes: 'npm run hermes -- story {story}',
  Hefesto: 'npm run hefesto -- jobs', Argos: 'npm run argos -- uma', 'Têmis': 'npm run temis -- incidentes',
  'Mnemósine': 'npm run mnemosine -- erros', 'Íris': 'npm run iris -- plano {story}', 'Héstia': 'npm run pedir -- fila',
  Jano: 'npm run jano', 'Cairós': 'npm run cairos -- agora', Eco: 'npm run eco -- testar', Talos: 'npm run talos -- comparar',
};
// o que cada agente faz, em uma frase (mesmo texto da tabela do README)
const DESCRICOES = {
  Zeus: 'Orquestra o fluxo da story: chama cada agente na ordem, casa cada resultado com o caso certo e gera .feature, resumo e relatório.',
  Atena: 'Avalia a qualidade dos critérios de aceite (nota de 0 a 100) e gera os cenários BDD em Gherkin, por regras ou com IA.',
  Hermes: 'O mensageiro: lê a story no Jira, cria os casos no Zephyr ligados a ela e grava o resultado de cada caso no ciclo.',
  Hefesto: 'Roda os testes no Jenkins, no GitHub Actions ou na máquina (ou lê um JUnit) e explica o motivo de cada falha.',
  Argos: 'Vigia sozinho, só lendo, os jobs do Jenkins, as pipelines do GitHub e o tempo dos cenários; avisa falha, lentidão e instabilidade.',
  'Têmis': 'Supervisora: cronometra as etapas, tenta de novo só quando é seguro, escala o erro com o que fazer e revisa os cenários antes de gravar.',
  'Mnemósine': 'Memória dos testes: classifica cada falha (nova, recorrente, conhecida, instável), reconhece o mesmo erro e propõe ou abre o bug sem duplicar.',
  'Íris': 'Escolhe em quais camadas a story roda (API, web, app) e mostra o que cada camada cobriu e o que faltou.',
  'Héstia': 'Guardiã do escritório: pega os pedidos da fila, entrega ao Zeus com ponto de controle e, se cair, retoma sem duplicar.',
  Jano: 'Porteiro dos agentes de fora: põe no fluxo agentes de qualquer linguagem registrados em registro/<nome>.json.',
  'Cairós': 'Olha o quadro do Jira e, quando uma story cai em "Pronto para teste" ou "Em teste", põe na fila do escritório.',
  Talos: 'Compara a execução com a linha de base, caso a caso: o que passava e agora falha, o que sumiu, o que voltou a passar e o que ficou mais lento.',
  Eco: 'Repete no Teams, num webhook ou por e-mail o que precisa de você: escalada, aprovação, bug aberto, incidente resolvido.',
  'Métis': 'Subagente da Atena: dá a nota dos critérios de aceite e aponta os vagos. A Atena confere e responde pelo resultado.',
  Nice: 'Subagente da Atena: escreve os cenários em Gherkin, por regras ou com IA. A Atena decide quando gerar e entrega ao fluxo.',
  'Pã': 'Subagente do Hermes: lê a story no Jira, com os critérios e os sinais de camada. Só leitura.',
  'Autólico': 'Subagente do Hermes: cria os casos no Zephyr e, antes, procura um igual para não duplicar.',
  Eudoro: 'Subagente do Hermes: grava o resultado de cada caso no ciclo do Zephyr.',
};
function resumoDoAgente(nome, agoraMs = agora(), horas = 4) {
  const linhas = cadernos[nome] || [];
  const recentes = linhas.filter(i => agoraMs - i.ts <= horas * 3600000);
  const ultimaFalha = linhas.find(i => i.erro) || null;
  const story = recentes.find(i => i.story)?.story || fluxo?.story || 'PROJ-101';
  const sub = SUBAGENTES[nome];
  const comando = (COMANDOS[nome] || (sub && COMANDOS[sub.titular]) || 'npm run jano').replace('{story}', story);
  const aberto = incidentes.find(i => i.agente === nome) || null;
  const s = estado[nome] || {};
  return {
    nome, papel: sub ? `subagente ${daDo(sub.titular)} ${sub.titular} · ${sub.papel}` : AGENTES[nome]?.papel || 'agente',
    descricao: DESCRICOES[nome] || 'Agente registrado no Jano: entra no fluxo das stories que combinam com o registro dele.', cor: perfil(nome)?.cor || '#888',
    situacao: atores[nome] && dormindo(nome) ? 'dormindo' : s.situacao || 'ocioso',
    horas, total: recentes.length, feitos: recentes.slice(0, 6),
    stories: [...new Set(recentes.map(i => i.story).filter(Boolean))],
    ultimaFalha, incidente: aberto, comando: aberto ? 'npm run temis -- incidentes' : comando,
  };
}
// filtro por story (quando várias rodam): só muda o que se vê
let filtroStory = null;
const daStory = story => !filtroStory || story === filtroStory;
function storiesConhecidas() {
  const vistas = new Set();
  for (const o of Object.values(fluxos)) if (o.story) vistas.add(o.story);
  for (const p of pedidos.values()) if (p.story) vistas.add(p.story);
  for (const h of historico) if (h.story) vistas.add(h.story);
  return [...vistas].sort();
}
function fluxoVisivel() {
  if (!filtroStory) return fluxo || {};
  return fluxos[filtroStory] || { story: filtroStory };
}

function envelhecer() {
  const t = agora();
  for (const [n, s] of Object.entries(estado)) {
    const tit = SUBAGENTES[n]?.titular;
    const emEtapa = tit ? ultimoDaEquipe[tit] === n && rodando().some(o => o.ativo === tit) : rodando().some(o => o.ativo === n || n === 'Zeus');
    if (s.situacao === 'trabalhando' && !emEtapa && t - s.ultimo > 8000) s.situacao = 'ocioso';
    if ((s.situacao === 'ok' || s.situacao === 'erro') && s.badgeAte && t > s.badgeAte) { s.situacao = 'ocioso'; s.badgeAte = 0; }
  }
}
const dormindo = (nome) => {
  if (nome === 'Argos') return false; // o gigante de cem olhos nunca dorme
  const s = estado[nome], a = atores[nome];
  return a.pose === 'sentado' && s.situacao === 'ocioso' && !algumaRodando() && agora() - s.ultimo > 20000;
};
