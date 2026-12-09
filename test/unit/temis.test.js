// Têmis: regras puras do portão de revisão, da nova tentativa, da escalada, dos prazos e do relatório do dia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { avaliarDuracao, classificarErro, diaLocal, hashCenarios, relatorioDoDia, revisarCenarios } from '../../src/agentes/temis.js';
import { esperaAntes, podeTentarDeNovo } from '../../src/core/tentativas.js';
import { lerPrazos, carregarConfig } from '../../src/core/config.js';

const c = (nome, passos = ['Dado algo', 'Quando faço', 'Então acontece'], extra = {}) => ({ id: nome, nome, passos, ...extra });

test('portão: cenários bons passam; os avisos não bloqueiam', () => {
  const r = revisarCenarios({ cenarios: [c('Login ok'), c('Senha errada', ['Dado x', 'Quando y', 'Então z'])], avaliacao: { pontos: 70, vagos: 1, total: 2 } });
  assert.equal(r.aprovado, true);
  assert.deepEqual(r.avisos.map(a => a.regra), ['criterios_vagos']);
  assert.equal(r.novos, 2);
});

test('portão: bloqueia o que não deve chegar ao Zephyr', () => {
  const regras = n => revisarCenarios(n).bloqueios.map(b => b.regra);
  assert.deepEqual(regras({ cenarios: [] }), ['sem_cenarios']);
  assert.deepEqual(regras({ cenarios: [c('A', ['Dado x', 'Quando y'])] }), ['sem_entao']);
  assert.deepEqual(regras({ cenarios: [c('A'), c('a ')] }), ['nome_duplicado', 'passos_duplicados']);
  assert.deepEqual(regras({ cenarios: [c('A', undefined, { revisar: true })] }), ['fora_do_formato']);
  assert.deepEqual(regras({ cenarios: [c('A')], avaliacao: { pontos: 25, vagos: 3 } }), ['criterios_fracos']);
  const muitos = Array.from({ length: 4 }, (_, i) => c(`C${i}`, ['Dado x', `Quando ${i}`, 'Então z']));
  assert.deepEqual(regras({ cenarios: muitos, regras: { maxCasos: 3 } }), ['casos_demais']);
});

test('portão: .feature revisado pelo QA vence a nota baixa e o "fora do formato"', () => {
  const r = revisarCenarios({ cenarios: [c('A', undefined, { revisar: true })], avaliacao: { pontos: 25, vagos: 3 }, revisado: true });
  assert.equal(r.aprovado, true);
});

test('impressão digital muda quando um passo muda', () => {
  const a = hashCenarios([c('A')]);
  assert.equal(a, hashCenarios([c(' a ')]));
  assert.notEqual(a, hashCenarios([c('A', ['Dado algo', 'Quando faço', 'Então outra coisa'])]));
});

test('nova tentativa: leitura sim; escrita só quando o servidor não fez nada', () => {
  assert.equal(podeTentarDeNovo({ metodo: 'GET', status: 503 }), true);
  assert.equal(podeTentarDeNovo({ metodo: 'POST', status: 503 }), false); // pode já ter criado o caso
  assert.equal(podeTentarDeNovo({ metodo: 'POST', status: 429 }), true);
  assert.equal(podeTentarDeNovo({ metodo: 'POST', status: 503, idempotente: true }), true);
  for (const s of [400, 401, 403, 404, 409]) assert.equal(podeTentarDeNovo({ metodo: 'GET', status: s }), false);
  const rede = code => Object.assign(new TypeError('fetch failed'), { cause: { code } });
  assert.equal(podeTentarDeNovo({ metodo: 'POST', erro: rede('ECONNREFUSED') }), true);
  assert.equal(podeTentarDeNovo({ metodo: 'POST', erro: rede('ECONNRESET') }), false);
  assert.equal(podeTentarDeNovo({ metodo: 'GET', erro: rede('ECONNRESET') }), true);
});

test('espera: exponencial, respeita Retry-After e tem teto', () => {
  assert.deepEqual([1, 2, 3].map(n => esperaAntes(n)), [500, 1000, 2000]);
  assert.equal(esperaAntes(1, { retryAfter: '4' }), 4000);
  assert.equal(esperaAntes(1, { retryAfter: '120' }), 30000);
});

test('escalada: cada erro vai para quem resolve', () => {
  assert.equal(classificarErro({ status: 401 }).categoria, 'acesso');
  assert.equal(classificarErro({ status: 404 }).categoria, 'configuracao');
  assert.equal(classificarErro({ status: 400 }).categoria, 'dados');
  assert.match(classificarErro({ status: 503, tentativas: 3, message: 'Jira: HTTP 503 em GET /x' }).acao, /tentei 3 vezes/);
  assert.equal(classificarErro({ message: 'Jira: sem conexão com https://x' }).categoria, 'instabilidade');
  assert.equal(classificarErro({ message: 'outra coisa' }).categoria, 'fluxo');
});

test('prazos: lê do .env e marca etapa lenta só com histórico suficiente', () => {
  assert.deepEqual(lerPrazos('4=1800; 5=600;9=1;x'), { 4: 1800, 5: 600 });
  assert.equal(carregarConfig({ TEMIS_PRAZOS: '4=1800' }).temis.prazos[4], 1800);
  assert.equal(avaliarDuracao(100, [10, 10]), null);
  assert.equal(avaliarDuracao(25, [10, 10, 10]), null);
  assert.equal(Math.round(avaliarDuracao(40, [10, 10, 12, 9]).vezes), 4);
});

test('rigor "avisar": story fraca vira aviso, estrutura ruim continua bloqueando', () => {
  const r = revisarCenarios({ cenarios: [c('A', undefined, { revisar: true }), c('B', ['Dado x', 'Quando y'])], avaliacao: { pontos: 20, vagos: 3 }, regras: { rigor: 'avisar' } });
  assert.deepEqual(r.bloqueios.map(b => b.regra), ['sem_entao']);
  assert.deepEqual(r.avisos.map(a => a.regra).sort(), ['criterios_fracos', 'fora_do_formato']);
});

test('aprovação humana e rigor "bloquear" são o padrão fora da máquina local', () => {
  assert.equal(carregarConfig({}).temis.rigor, 'avisar');
  assert.equal(carregarConfig({ JIRA_URL: 'https://jira.empresa.com' }).temis.rigor, 'bloquear');
  assert.equal(carregarConfig({}).temis.aprovacao, 'auto');
  assert.equal(carregarConfig({ JIRA_URL: 'https://jira.empresa.com' }).temis.aprovacao, 'humana');
  assert.equal(carregarConfig({ JIRA_URL: 'https://jira.empresa.com', TEMIS_APROVACAO: 'auto' }).temis.aprovacao, 'auto');
});

test('relatório do dia: stories, gargalo, tentativas e escaladas', () => {
  const ev = (s, tipo, extra = {}) => ({ ts: `2026-12-08T10:00:${String(s).padStart(2, '0')}Z`, tipo, ...extra });
  const r = relatorioDoDia([
    ev(0, 'fluxo_inicio', { story: 'P-1' }), ev(0, 'etapa', { etapa: 1 }), ev(2, 'etapa', { etapa: 4 }), ev(12, 'fluxo_fim', { story: 'P-1', totais: { pass: 3, fail: 0 } }),
    ev(20, 'fluxo_inicio', { story: 'P-2' }), ev(20, 'etapa', { etapa: 1 }), ev(21, 'tentativa'), ev(25, 'erro', { etapa: 1 }), ev(25, 'escalada', { categoria: 'instabilidade' }),
    { ts: '2026-12-07T10:00:00Z', tipo: 'fluxo_inicio', story: 'ONTEM' },
  ], '2026-12-08', { offsetMin: 0 });
  assert.deepEqual(r.stories.map(s => `${s.story}:${s.status}`), ['P-1:3 ok', 'P-2:erro na etapa 1']);
  assert.equal(r.gargalo.n, 4);
  assert.equal(r.tentativas, 1);
  assert.match(r.texto, /Escaladas: instabilidade 1/);
  // Fortaleza (UTC-3): 02:39 UTC do dia 9 ainda é dia 8
  assert.equal(diaLocal('2026-12-09T02:39:00Z', 180), '2026-12-08');
});
