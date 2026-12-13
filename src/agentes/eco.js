// Eco: avisos fora do terminal (ADR 0031). Repete para o Teams, um webhook ou o e-mail o que precisa da
// pessoa: a Têmis escalou um erro, uma story espera aprovação, a Mnemósine abriu um bug, um incidente fechou.
// Só fala: não decide nada, não aprova nada e nunca envia token (os eventos já chegam mascarados).
// Recebe os eventos como destino do barramento (o CLI registra) e envia em segundo plano.
import { connect as conectarTcp } from 'node:net';
import { connect as conectarTls } from 'node:tls';
import { hostname } from 'node:os';
import { emitir } from '../core/eventos.js';
import { logger } from '../core/log.js';
import { ehLocal, mascarar } from '../core/config.js';

export const CANAIS = ['teams', 'webhook', 'email'];
export const EVENTOS_PADRAO = ['escalada', 'aprovacao', 'bug', 'resolvido'];
const QUAL = {
  escalada: e => e.tipo === 'escalada',
  aprovacao: e => e.tipo === 'aguardando_aprovacao',
  bug: e => e.tipo === 'bug' && !e.jaExistia && !!e.bug,
  resolvido: e => e.tipo === 'incidente_resolvido' && e.incidente != null,
  falha: e => e.tipo === 'fluxo_fim' && (e.totais?.fail || 0) > 0,
  pedido: e => e.tipo === 'pedido' && e.estado === 'erro',
  regressao: e => e.tipo === 'comparacao' && e.veredito === 'regressao',
};
export const EVENTOS = Object.keys(QUAL);

export function tipoDoAviso(e, eventos = EVENTOS_PADRAO) {
  if (!e || e.agente === 'Eco') return null;
  return eventos.find(t => QUAL[t]?.(e)) || null;
}

// o aviso em si (puro): título curto, texto e o que fazer
export function montarAviso(tipo, e) {
  const s = e.story || '';
  const comum = { tipo, story: s || null, ts: e.ts || new Date().toISOString() };
  switch (tipo) {
    case 'escalada':
      return { ...comum, nivel: 'erro', titulo: `${s ? `${s}: ` : ''}${e.alvo || 'um agente'} parou${e.etapa ? ` na etapa ${e.etapa}/5` : ''}`, texto: `Categoria: ${e.categoria || '—'}`, acao: e.acao || '' };
    case 'aprovacao':
      return { ...comum, nivel: 'alerta', titulo: `${s} espera a sua aprovação`, texto: `${e.novos ?? '?'} caso(s) novo(s) para o Zephyr. Revise saida/${s}/revisao-temis.md.`, acao: `npm run temis -- aprovar ${s}` };
    case 'bug':
      return { ...comum, nivel: 'alerta', titulo: `Bug ${e.bug} aberto${s ? ` (${s})` : ''}`, texto: `Falha nova no caso ${e.caso || '—'}.`, acao: '' };
    case 'resolvido':
      return { ...comum, nivel: 'ok', titulo: `Incidente ${s ? `da ${s} ` : ''}resolvido`, texto: e.via || '', acao: '' };
    case 'falha':
      return { ...comum, nivel: 'erro', titulo: `${s}: ${e.totais.fail} falha(s)`, texto: `${e.totais.pass || 0} ok · ${e.totais.fail} falha${e.build ? ` · ${e.build}` : ''}`, acao: `Veja saida/${s}/resumo.md` };
    case 'pedido':
      return { ...comum, nivel: 'erro', titulo: `Pedido #${e.pedido} (${s}) parou`, texto: e.msg || '', acao: `Corrija e rode: npm run pedir -- retomar ${e.pedido}` };
    case 'regressao':
      return { ...comum, nivel: 'erro', titulo: `${s ? `${s}: ` : ''}${e.totais?.regressoes || 0} regressão(ões)${e.job ? ` no ${e.job}` : ''}`, texto: `Passavam no ${e.de} e falham no ${e.para}${e.regressoes?.length ? `: ${e.regressoes.join(', ')}` : ''}.`, acao: e.job ? `npm run talos -- comparar ${e.job}` : '' };
    default:
      return { ...comum, nivel: 'alerta', titulo: e.msg || tipo, texto: '', acao: '' };
  }
}

const ICONE = { erro: '⚠', alerta: '✋', ok: '✓' };
export const textoDoAviso = a => [`${ICONE[a.nivel] || ''} ${a.titulo}`.trim(), a.texto, a.acao ? `O que fazer: ${a.acao}` : ''].filter(Boolean).join('\n');

// Teams (fluxo "Workflows"/Power Automate ou conector de entrada): cartão adaptável
export function cartaoTeams(a) {
  const cor = { erro: 'Attention', alerta: 'Warning', ok: 'Good' }[a.nivel] || 'Default';
  return {
    type: 'message',
    attachments: [{
      contentType: 'application/vnd.microsoft.card.adaptive',
      content: {
        $schema: 'http://adaptivecards.io/schemas/adaptive-card.json', type: 'AdaptiveCard', version: '1.4',
        body: [
          { type: 'TextBlock', text: `${ICONE[a.nivel] || ''} ${a.titulo}`.trim(), weight: 'Bolder', size: 'Medium', color: cor, wrap: true },
          ...(a.texto ? [{ type: 'TextBlock', text: a.texto, wrap: true }] : []),
          ...(a.acao ? [{ type: 'TextBlock', text: `O que fazer: \`${a.acao}\``, wrap: true, isSubtle: true }] : []),
          { type: 'TextBlock', text: `Agentes de QA · ${a.ts.slice(0, 16).replace('T', ' ')} UTC`, size: 'Small', isSubtle: true },
        ],
      },
    }],
  };
}

// webhook genérico (Slack, Google Chat, Discord com /slack e afins aceitam "text")
export const corpoWebhook = a => ({ text: textoDoAviso(a), aviso: a });

// ------------------------------------------------------------------ e-mail (SMTP sem dependência)
const b64 = s => Buffer.from(String(s), 'utf8').toString('base64');
const quebrar = (s, n = 76) => s.match(new RegExp(`.{1,${n}}`, 'g'))?.join('\r\n') || '';
export function mensagemEmail({ de, para, assunto, texto, data = new Date() }) {
  return [
    `From: ${de}`,
    `To: ${para.join(', ')}`,
    `Subject: =?UTF-8?B?${b64(assunto)}?=`,
    `Date: ${data.toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    quebrar(b64(texto)),
  ].join('\r\n');
}

// SMTP mínimo: TLS direto (465) ou STARTTLS (587). Sem TLS só para servidor local (como o HTTPS dos sistemas).
export function enviarEmail(smtp, { de, para, assunto, texto }, { tempoMs = 15000 } = {}) {
  return new Promise((ok, falha) => {
    const local = ehLocal(`smtp://${smtp.host}`);
    const tlsDireto = Number(smtp.porta) === 465;
    let sock = tlsDireto ? conectarTls({ host: smtp.host, port: smtp.porta, servername: smtp.host }) : conectarTcp({ host: smtp.host, port: smtp.porta });
    let buffer = '';
    let esperando = null;
    const timer = setTimeout(() => fim(new Error('SMTP: sem resposta do servidor')), tempoMs);
    const fim = erro => { clearTimeout(timer); try { sock.destroy(); } catch { /* já fechado */ } if (erro) falha(erro); else ok(); };
    const aoDado = d => {
      buffer += d.toString('utf8');
      // resposta completa: última linha "NNN texto" (sem hífen depois do código)
      const linhas = buffer.split('\r\n');
      const ultima = linhas[linhas.length - 2];
      if (ultima && /^\d{3} /.test(ultima) && esperando) { const r = buffer; buffer = ''; const e = esperando; esperando = null; e(r); }
    };
    const resposta = () => new Promise(r => { esperando = r; });
    const comando = async (linha, codigos) => {
      if (linha !== null) sock.write(`${linha}\r\n`);
      const r = await resposta();
      if (!codigos.includes(Number(r.slice(0, 3)))) throw Object.assign(new Error(`SMTP: ${String(linha || 'conexão').split(' ')[0]} recusado (${r.trim().split('\r\n').pop()})`), { status: Number(r.slice(0, 3)) });
      return r;
    };
    sock.on('data', aoDado);
    sock.on('error', e => fim(new Error(`SMTP: ${e.code || e.message}`)));
    (async () => {
      await comando(null, [220]);
      const nome = hostname() || 'agentes-qa';
      let ehlo = await comando(`EHLO ${nome}`, [250]);
      if (!tlsDireto) {
        if (/STARTTLS/i.test(ehlo)) {
          await comando('STARTTLS', [220]);
          sock.removeListener('data', aoDado);
          sock = await new Promise((r, x) => { const s = conectarTls({ socket: sock, servername: smtp.host }, () => r(s)); s.once('error', x); });
          sock.on('data', aoDado);
          sock.on('error', e => fim(new Error(`SMTP: ${e.code || e.message}`)));
          ehlo = await comando(`EHLO ${nome}`, [250]);
        } else if (!local) throw new Error('SMTP: o servidor não oferece STARTTLS; sem TLS só para servidor local (use a porta 465 ou 587 com TLS)');
      }
      if (smtp.usuario) {
        await comando('AUTH LOGIN', [334]);
        await comando(b64(smtp.usuario), [334]);
        await comando(b64(smtp.senha || ''), [235]);
      }
      await comando(`MAIL FROM:<${de.replace(/^.*<|>.*$/g, '')}>`, [250]);
      for (const p of para) await comando(`RCPT TO:<${p.replace(/^.*<|>.*$/g, '')}>`, [250, 251]);
      await comando('DATA', [354]);
      const corpo = mensagemEmail({ de, para, assunto, texto }).replace(/\r\n\./g, '\r\n..');
      await comando(`${corpo}\r\n.`, [250]);
      sock.write('QUIT\r\n');
      fim();
    })().catch(fim);
  });
}

// ------------------------------------------------------------------ o agente
export function criarEco(cfg, { enviarHttp = postarJson, smtp = enviarEmail, agora = () => Date.now() } = {}) {
  const log = logger('Eco', cfg);
  const av = cfg.avisos || {};
  const canais = (av.canais || []).filter(c => configurado(av, c));
  const eventos = av.eventos?.length ? av.eventos : EVENTOS_PADRAO;
  const ultimos = new Map(); // silêncio: o mesmo aviso da mesma story não repete dentro de N minutos
  const pendentes = new Set();

  async function enviarPara(canal, a) {
    if (canal === 'teams') return enviarHttp(av.teams, cartaoTeams(a));
    if (canal === 'webhook') return enviarHttp(av.webhook, corpoWebhook(a));
    if (canal === 'email') return smtp(av.email, { de: av.email.de, para: av.email.para, assunto: `[Agentes de QA] ${a.titulo}`, texto: textoDoAviso(a) });
    throw new Error(`canal desconhecido: ${canal}`);
  }

  // envia um aviso por todos os canais; nunca lança (aviso é acessório)
  async function avisar(a, { forcar = false, so = null } = {}) {
    const alvo = (so ? [so] : canais).filter(c => configurado(av, c));
    if (!alvo.length) return [];
    if (cfg.dryRun && !av.emDryRun && !forcar) {
      log(`[dry-run] avisaria (${alvo.join(', ')}): ${a.titulo}`);
      return alvo.map(canal => ({ canal, ok: true, simulado: true }));
    }
    const res = [];
    for (const canal of alvo) {
      try {
        await enviarPara(canal, a);
        res.push({ canal, ok: true });
      } catch (e) {
        const motivo = mascarar(e.message || String(e), cfg);
        log(`não consegui avisar pelo ${canal}: ${motivo}`);
        res.push({ canal, ok: false, motivo });
      }
    }
    const ok = res.filter(r => r.ok).map(r => r.canal);
    emitir(cfg, { agente: 'Eco', tipo: 'aviso', story: a.story, aviso: a.tipo, canais: ok, falhas: res.filter(r => !r.ok).map(r => r.canal), msg: ok.length ? `Avisei (${ok.join(', ')}): ${a.titulo}` : `Não consegui avisar: ${a.titulo}` });
    return res;
  }

  // destino do barramento: decide se o evento vira aviso e envia em segundo plano
  function destino(e) {
    const tipo = tipoDoAviso(e, eventos);
    if (!tipo || !canais.length) return;
    const chave = `${tipo}|${e.story || ''}|${e.etapa || ''}|${e.bug || ''}`;
    const t = agora();
    const silencioMs = (av.silencioMin ?? 30) * 60000;
    if (ultimos.has(chave) && t - ultimos.get(chave) < silencioMs) return;
    ultimos.set(chave, t);
    // escritório de pé por semanas: as chaves que já passaram do silêncio saem da memória
    if (ultimos.size > 500) for (const [k, quando] of ultimos) if (t - quando >= silencioMs) ultimos.delete(k);
    const p = avisar(montarAviso(tipo, e)).finally(() => pendentes.delete(p));
    pendentes.add(p);
  }

  return {
    ligado: canais.length > 0,
    canais,
    eventos,
    destino,
    avisar,
    // espera os avisos em andamento (antes de o processo sair)
    esvaziar: () => Promise.allSettled([...pendentes]),
  };
}

export function configurado(av, canal) {
  if (canal === 'teams') return !!av.teams;
  if (canal === 'webhook') return !!av.webhook;
  if (canal === 'email') return !!(av.email?.host && av.email?.de && av.email?.para?.length);
  return false;
}

// endereço do webhook mascarado (o caminho do Teams e do Slack é o próprio segredo)
export const enderecoMascarado = url => { try { const u = new URL(url); return `${u.protocol}//${u.host}/***`; } catch { return '***'; } };

async function postarJson(url, corpo) {
  if (!/^https:\/\//i.test(url) && !ehLocal(url)) throw new Error('o webhook precisa ser HTTPS');
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo), signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
}
