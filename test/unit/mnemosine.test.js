// Triagem das falhas: regras puras.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classificar, contarTriagem, frase, historicoDoArgos, juntarHistoricos, trocas, triagemMarkdown, triar } from '../../src/agentes/mnemosine.js';

const tipo = (status, anteriores, bugs) => classificar(status, anteriores, bugs)?.tipo ?? null;

test('nova, recorrente, conhecida, instável e voltou', () => {
  assert.equal(tipo('fail', []), 'nova');
  assert.match(classificar('fail', []).motivo, /primeira execução/);
  assert.equal(tipo('fail', ['pass', 'pass', 'pass']), 'nova');
  assert.equal(tipo('fail', ['pass', 'fail']), 'recorrente');
  assert.match(classificar('fail', ['pass', 'fail', 'fail']).motivo, /falha há 3 execuções seguidas/);
  assert.equal(tipo('fail', ['pass', 'fail', 'pass']), 'instavel'); // p→f→p→f: 3 trocas
  assert.equal(tipo('fail', ['fail', 'pass', 'fail', 'pass']), 'instavel');
  // bug aberto vence tudo; bug fechado não conta
  assert.deepEqual(classificar('fail', ['pass', 'fail', 'pass'], [{ chave: 'PROJ-88', aberto: true, status: 'Em andamento' }]), { tipo: 'conhecida', motivo: 'bug PROJ-88 aberto (Em andamento)', bug: 'PROJ-88' });
  assert.equal(tipo('fail', ['fail'], [{ chave: 'PROJ-89', aberto: false }]), 'recorrente');
  // passou: só interessa se voltou depois de falhar; skip não muda nada
  assert.equal(tipo('pass', ['fail']), 'voltou');
  assert.equal(tipo('pass', ['pass']), null);
  assert.equal(tipo('skip', ['fail']), null);
  assert.equal(trocas(['pass', 'skip', 'fail', 'fail', 'pass']), 2);
});

test('histórico: Zeus + Argos sem contar a mesma execução duas vezes, e sem o espelho do Zephyr', () => {
  const argos = { cenarios: {
    a: { nome: 'PROJ-T3 Conta bloqueada', origem: 'Jenkins karate', historico: [{ ref: '#10', status: 'pass', ts: '2026-12-01' }, { ref: '#11', status: 'fail', ts: '2026-12-02' }] },
    z: { nome: 'PROJ-T3', origem: 'Zephyr PROJ-C1', historico: [{ ref: 'r9', status: 'fail' }] },
    outro: { nome: 'PROJ-T30 Outro', origem: 'Jenkins karate', historico: [{ ref: '#11', status: 'fail' }] },
  } };
  const doArgos = historicoDoArgos(argos, { chave: 'PROJ-T3', nome: 'Conta bloqueada' });
  assert.deepEqual(doArgos.map(e => e.ref), ['#10', '#11']); // PROJ-T30 e o Zephyr ficam de fora
  const juntos = juntarHistoricos([{ status: 'fail', ref: '#11', origem: 'Jenkins Karate', ts: '2026-12-02' }], doArgos);
  assert.deepEqual(juntos.map(e => e.ref), ['#10', '#11']);
});

test('triar: classifica com o histórico, ignora a execução atual e devolve o histórico novo', () => {
  const historico = { 'PROJ-T3': { nome: 'Conta bloqueada', chave: 'PROJ-T3', execucoes: [{ status: 'fail', ref: '#11', origem: 'Jenkins k', ts: '1' }] } };
  const r = triar(
    [{ chave: 'PROJ-T3', nome: 'Conta bloqueada', status: 'fail' }, { chave: 'PROJ-T1', nome: 'Login', status: 'pass' }, { chave: '', nome: 'Sem chave', status: 'fail' }],
    { historico, origem: 'Jenkins k', ref: '#12', ts: '2' }
  );
  assert.deepEqual(r.resultados.map(x => x.triagem?.tipo ?? '-'), ['recorrente', '-', 'nova']);
  assert.deepEqual(r.historico['PROJ-T3'].execucoes.map(e => e.ref), ['#11', '#12']);
  assert.ok(r.historico['nome:sem chave']);
  // rodar de novo a mesma execução (#12) não vira "anterior" dela mesma
  const de_novo = triar([{ chave: 'PROJ-T3', nome: 'Conta bloqueada', status: 'fail' }], { historico: r.historico, origem: 'Jenkins k', ref: '#12', ts: '2' });
  assert.equal(de_novo.resultados[0].triagem.motivo, 'falha há 2 execuções seguidas e não tem bug aberto: abra um bug');
  assert.equal(historico['PROJ-T3'].execucoes.length, 1, 'não altera o histórico recebido');
});

test('contagem, frase e tabela do resumo', () => {
  const res = [
    { chave: 'T1', nome: 'A', triagem: { tipo: 'conhecida', motivo: 'bug B-1 aberto', bug: 'B-1' } },
    { chave: 'T2', nome: 'B', triagem: { tipo: 'nova', motivo: 'passava na execução anterior' } },
    { chave: 'T3', nome: 'C', triagem: { tipo: 'voltou', motivo: 'passou depois de falhar: confirme a correção' } },
  ];
  const n = contarTriagem(res);
  assert.equal(frase(n), '1 nova, 1 conhecida');
  const md = triagemMarkdown(res);
  assert.ok(md.indexOf('T2') < md.indexOf('T1'), 'nova vem antes de conhecida');
  assert.match(md, /✅ voltou/);
  assert.equal(triagemMarkdown([{ nome: 'x' }]), '');
});

// ---------------------------------------------------------------- memória de erros
import { assinaturaDoErro, normalizarErro, palavras, palavrasChave, pontuarBug, procurarErro, registrarErro, semelhanca } from '../../src/agentes/mnemosine.js';

test('assinatura: o mesmo erro com números, ids, URLs e linhas diferentes é o mesmo erro', () => {
  const a = 'status code was: 500, expected: 401, url: https://api.x/users/123, at login.feature:12';
  const b = 'Status code was: 503, expected: 401, url: https://api.y/users/9, at login.feature:40';
  assert.equal(normalizarErro(a), 'status code was: #, expected: #, url: <url>, at <local>');
  assert.equal(assinaturaDoErro(a), assinaturaDoErro(b));
  assert.notEqual(assinaturaDoErro(a), assinaturaDoErro('expected 200 but was 401'));
  assert.equal(normalizarErro('sessão 9f1c2a7b3d4e5f60 caiu'), 'sessao <id> caiu');
});

test('palavras pelo radical, semelhança e palavras-chave da busca', () => {
  assert.ok(palavras('A conta bloqueada').has('bloque'));
  assert.ok(palavras('Conta não bloqueia').has('bloque'));
  assert.ok(!palavras('Expected error message').size, 'palavras genéricas não contam');
  assert.equal(semelhanca('conta bloqueada login aceito', 'login aceito conta bloqueada'), 1);
  assert.deepEqual(palavrasChave('Esperava a conta bloqueada, mas o login foi aceito'), ['bloqueada', 'aceito', 'conta', 'login']);
  assert.deepEqual(pontuarBug('Esperava a conta bloqueada, mas o login foi aceito', { resumo: 'Conta não bloqueia após 3 senhas erradas', descricao: '' }), { pontos: 0.5, comum: 2 });
});

test('memória: registra, acha o mesmo erro e o parecido, guarda o bug', () => {
  const mem = {};
  registrarErro(mem, { erro: 'Timeout: tela de bloqueio não apareceu em 10s', chave: 'P-T3', ts: '2026-12-08T10:00:00Z' });
  const sig = registrarErro(mem, { erro: 'Timeout: tela de bloqueio não apareceu em 15s', chave: 'P-T9', ts: '2026-12-09T10:00:00Z', bug: 'P-88' });
  assert.deepEqual([mem[sig].vezes, mem[sig].cenarios, mem[sig].bugs, mem[sig].primeira], [2, ['P-T3', 'P-T9'], ['P-88'], '2026-12-08T10:00:00Z']);
  assert.equal(procurarErro(mem, 'Timeout: tela de bloqueio não apareceu em 30s').igual, true);
  const parecido = procurarErro(mem, 'TimeoutException: a tela de bloqueio não apareceu');
  assert.ok(parecido && !parecido.igual && parecido.semelhanca >= 0.6);
  assert.equal(procurarErro(mem, 'expected 200 but was 500'), null);
});
