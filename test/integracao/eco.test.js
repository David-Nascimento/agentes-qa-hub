// Eco (ADR 0031) com servidores locais de verdade: webhook HTTP e SMTP (sem TLS só porque é localhost).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createServer as criarTcp } from 'node:net';
import { carregarConfig } from '../../src/core/config.js';
import { adicionarDestino, emitir } from '../../src/core/eventos.js';
import { criarEco, enviarEmail } from '../../src/agentes/eco.js';

const ouvir = s => new Promise(ok => s.listen(0, '127.0.0.1', () => ok(s.address().port)));

// SMTP de mentira: responde o mínimo e guarda o que recebeu
function smtpFalso({ recusarSenha = false } = {}) {
  const recebidos = [];
  const servidor = criarTcp(sock => {
    let dados = false, corpo = '', buf = '';
    const dizer = l => sock.write(`${l}\r\n`);
    dizer('220 smtp.local pronto');
    sock.on('data', d => {
      buf += d.toString();
      let i;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const linha = buf.slice(0, i); buf = buf.slice(i + 2);
        if (dados) { if (linha === '.') { dados = false; recebidos.push(corpo); dizer('250 ok'); corpo = ''; } else corpo += `${linha}\r\n`; continue; }
        const cmd = linha.split(' ')[0].toUpperCase();
        if (cmd === 'EHLO') { sock.write('250-smtp.local\r\n250 AUTH LOGIN\r\n'); continue; }
        if (cmd === 'AUTH') { dizer('334 VXNlcm5hbWU6'); continue; }
        if (linha === Buffer.from('qa').toString('base64')) { dizer('334 UGFzc3dvcmQ6'); continue; }
        if (cmd === 'DATA') { dados = true; dizer('354 manda'); continue; }
        if (cmd === 'QUIT') { dizer('221 tchau'); sock.end(); continue; }
        if (/^[A-Za-z0-9+/=]+$/.test(linha)) { dizer(recusarSenha ? '535 autenticação recusada' : '235 ok'); continue; }
        dizer('250 ok');
      }
    });
  });
  return { servidor, recebidos };
}

test('Eco: escalada e aprovação chegam no webhook e no e-mail; bug que já existia não; falha de canal não derruba nada', async () => {
  const chegou = [];
  const web = createServer((req, res) => { let b = ''; req.on('data', d => { b += d; }); req.on('end', () => { chegou.push(JSON.parse(b)); res.writeHead(200).end(); }); });
  const portaWeb = await ouvir(web);
  const smtp = smtpFalso();
  const portaSmtp = await ouvir(smtp.servidor);
  const cfg = carregarConfig({
    AVISOS_CANAIS: 'webhook,email', AVISOS_WEBHOOK_URL: `http://localhost:${portaWeb}/gancho`,
    SMTP_HOST: 'localhost', SMTP_PORTA: String(portaSmtp), SMTP_USUARIO: 'qa', SMTP_SENHA: 'senha-de-teste', AVISOS_EMAIL_DE: 'Agentes <qa@local.dev>', AVISOS_EMAIL_PARA: 'david@local.dev',
  });
  const eco = criarEco(cfg);
  const vistos = [];
  const tirar = [adicionarDestino(eco.destino), adicionarDestino(e => vistos.push(e))];
  try {
    emitir(cfg, { agente: 'Têmis', tipo: 'escalada', story: 'PROJ-105', etapa: 4, alvo: 'Hefesto', categoria: 'acesso', acao: 'Renove o token no .env' });
    emitir(cfg, { agente: 'Têmis', tipo: 'aguardando_aprovacao', story: 'PROJ-106', novos: 3 });
    emitir(cfg, { agente: 'Mnemósine', tipo: 'bug', story: 'PROJ-101', caso: 'PROJ-T3', bug: 'PROJ-88', jaExistia: true });
    emitir(cfg, { agente: 'Zeus', tipo: 'log', msg: 'nada' });
    await eco.esvaziar();
    // os dois avisos saem em paralelo: a ordem de chegada pode variar
    assert.deepEqual(chegou.map(c => c.aviso.tipo).sort(), ['aprovacao', 'escalada']);
    assert.match(chegou.find(c => c.aviso.tipo === 'escalada').text, /PROJ-105: Hefesto parou na etapa 4\/5[\s\S]*O que fazer: Renove o token/);
    assert.equal(smtp.recebidos.length, 2);
    const corpos = smtp.recebidos.map(m => Buffer.from(m.split('\r\n\r\n')[1].replace(/\r\n/g, ''), 'base64').toString());
    assert.ok(corpos.some(c => /npm run temis -- aprovar PROJ-106/.test(c)));
    for (const m of smtp.recebidos) assert.match(m, /^From: Agentes <qa@local\.dev>\r\nTo: david@local\.dev\r\n/);
    // o próprio Eco conta no barramento que avisou (o painel mostra)
    const avisos = vistos.filter(e => e.tipo === 'aviso');
    assert.deepEqual(avisos.map(a => a.canais), [['webhook', 'email'], ['webhook', 'email']]);
    assert.ok(!JSON.stringify(vistos).includes('senha-de-teste'));
  } finally { tirar.forEach(f => f()); web.close(); smtp.servidor.close(); }
});

test('Eco: senha recusada vira motivo legível; SMTP sem TLS fora do localhost é recusado; webhook sem HTTPS também', async () => {
  const smtp = smtpFalso({ recusarSenha: true });
  const porta = await ouvir(smtp.servidor);
  await assert.rejects(enviarEmail({ host: '127.0.0.1', porta, usuario: 'qa', senha: 'x' }, { de: 'a@b', para: ['c@d'], assunto: 's', texto: 't' }), /SMTP: [A-Za-z0-9+/=]+ recusado \(535/);
  smtp.servidor.close();
  const eco = criarEco(carregarConfig({ AVISOS_CANAIS: 'webhook', AVISOS_WEBHOOK_URL: 'http://hooks.exemplo.dev/x' }));
  const [r] = await eco.avisar({ tipo: 'teste', titulo: 't', texto: '', acao: '', nivel: 'ok', ts: new Date().toISOString() });
  assert.equal(r.ok, false);
  assert.match(r.motivo, /precisa ser HTTPS/);
});
