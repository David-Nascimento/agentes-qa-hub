// Eco (ADR 0031): o que vira aviso, como fica em cada canal, silêncio e DRY_RUN. Sem rede.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cartaoTeams, corpoWebhook, criarEco, enderecoMascarado, mensagemEmail, montarAviso, textoDoAviso, tipoDoAviso } from '../../src/agentes/eco.js';
import { carregarConfig, mascarar } from '../../src/core/config.js';

test('o que vira aviso: só o que precisa da pessoa, e nada do próprio Eco', () => {
  assert.equal(tipoDoAviso({ tipo: 'escalada', story: 'P-1' }), 'escalada');
  assert.equal(tipoDoAviso({ tipo: 'aguardando_aprovacao', story: 'P-1' }), 'aprovacao');
  assert.equal(tipoDoAviso({ tipo: 'bug', bug: 'P-9', jaExistia: false }), 'bug');
  assert.equal(tipoDoAviso({ tipo: 'bug', bug: 'P-9', jaExistia: true }), null, 'bug que já existia não avisa');
  assert.equal(tipoDoAviso({ tipo: 'incidente_resolvido', incidente: 3 }), 'resolvido');
  assert.equal(tipoDoAviso({ tipo: 'incidente_resolvido', por: 'david' }), null, 'o pedido da pessoa não; a decisão da Têmis sim');
  assert.equal(tipoDoAviso({ tipo: 'fluxo_fim', totais: { fail: 2 } }), null, '"falha" só quando pedida');
  assert.equal(tipoDoAviso({ tipo: 'fluxo_fim', totais: { fail: 2 } }, ['falha']), 'falha');
  assert.equal(tipoDoAviso({ tipo: 'log', msg: 'x' }), null);
  assert.equal(tipoDoAviso({ agente: 'Eco', tipo: 'escalada' }), null);
});

test('o aviso diz o que fazer; Teams vira cartão, webhook vira "text", e-mail em UTF-8', () => {
  const a = montarAviso('aprovacao', { tipo: 'aguardando_aprovacao', story: 'PROJ-106', novos: 3, ts: '2026-12-11T18:00:00Z' });
  assert.equal(a.titulo, 'PROJ-106 espera a sua aprovação');
  assert.equal(a.acao, 'npm run temis -- aprovar PROJ-106');
  assert.match(textoDoAviso(a), /✋ PROJ-106 espera a sua aprovação\n3 caso\(s\) novo\(s\).*\nO que fazer: npm run temis -- aprovar PROJ-106/);
  const c = cartaoTeams(a);
  assert.equal(c.attachments[0].contentType, 'application/vnd.microsoft.card.adaptive');
  assert.equal(c.attachments[0].content.body[0].color, 'Warning');
  assert.match(JSON.stringify(c), /`npm run temis -- aprovar PROJ-106`/);
  assert.equal(corpoWebhook(a).text, textoDoAviso(a));
  const esc = montarAviso('escalada', { tipo: 'escalada', story: 'PROJ-105', alvo: 'Hefesto', etapa: 4, categoria: 'acesso', acao: 'Renove o token no .env' });
  assert.equal(esc.titulo, 'PROJ-105: Hefesto parou na etapa 4/5');
  const m = mensagemEmail({ de: 'qa@x.dev', para: ['a@x.dev', 'b@x.dev'], assunto: 'Aprovação ✋', texto: 'olá', data: new Date('2026-12-11T18:00:00Z') });
  assert.match(m, /^From: qa@x\.dev\r\nTo: a@x\.dev, b@x\.dev\r\nSubject: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=\r\n/);
  assert.equal(Buffer.from(m.split('\r\n\r\n')[1], 'base64').toString(), 'olá');
});

test('silêncio, DRY_RUN e endereço mascarado; webhook e senha entram na máscara de segredos', async () => {
  const cfg = carregarConfig({ AVISOS_CANAIS: 'webhook,teams', AVISOS_WEBHOOK_URL: 'https://hooks.exemplo.dev/servicos/AAA/BBB/segredo-do-teste', SMTP_SENHA: 'senha-de-teste', AVISOS_SILENCIO_MIN: '30' });
  assert.equal(enderecoMascarado(cfg.avisos.webhook), 'https://hooks.exemplo.dev/***');
  assert.equal(mascarar('url https://hooks.exemplo.dev/servicos/AAA/BBB/segredo-do-teste e senha-de-teste', cfg), 'url *** e ***');
  let t = 0;
  const enviados = [];
  const eco = criarEco(cfg, { agora: () => t, enviarHttp: async (url, corpo) => enviados.push(corpo) });
  assert.deepEqual(eco.canais, ['webhook'], 'teams sem URL fica de fora');
  const e = { tipo: 'escalada', story: 'P-1', etapa: 4, alvo: 'Hefesto' };
  eco.destino(e); eco.destino(e);
  await eco.esvaziar();
  assert.equal(enviados.length, 1, 'o mesmo aviso não repete dentro do silêncio');
  t += 31 * 60000;
  eco.destino(e);
  eco.destino({ ...e, story: 'P-2' });
  await eco.esvaziar();
  assert.equal(enviados.length, 3);
  // DRY_RUN só simula; o "testar" força
  const seco = criarEco(carregarConfig({ AVISOS_CANAIS: 'webhook', AVISOS_WEBHOOK_URL: 'https://hooks.exemplo.dev/x/y', DRY_RUN: 'true' }), { enviarHttp: async () => { throw new Error('não devia enviar'); } });
  assert.deepEqual(await seco.avisar(montarAviso('bug', { bug: 'P-9' })), [{ canal: 'webhook', ok: true, simulado: true }]);
  const [forcado] = await seco.avisar(montarAviso('bug', { bug: 'P-9' }), { forcar: true });
  assert.equal(forcado.ok, false);
  assert.match(forcado.motivo, /não devia enviar/);
});

test('regressão do Talos vira aviso quando "regressao" está em AVISOS_EVENTOS (fora do padrão)', () => {
  const e = { agente: 'Talos', tipo: 'comparacao', veredito: 'regressao', job: 'karate-api-tests', de: '#5', para: '#6', totais: { regressoes: 1 }, regressoes: ['PROJ-T902 Senha inválida'] };
  assert.equal(tipoDoAviso(e), null);
  assert.equal(tipoDoAviso(e, ['regressao']), 'regressao');
  assert.equal(tipoDoAviso({ ...e, veredito: 'ok' }, ['regressao']), null);
  const a = montarAviso('regressao', e);
  assert.equal(a.nivel, 'erro');
  assert.equal(a.titulo, '1 regressão(ões) no karate-api-tests');
  assert.match(a.texto, /Passavam no #5 e falham no #6: PROJ-T902 Senha inválida/);
  assert.equal(a.acao, 'npm run talos -- comparar karate-api-tests');
});
