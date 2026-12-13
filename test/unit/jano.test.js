// Jano (ADR 0025): regras puras do registro de agentes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combina, lerJSONDaSaida, montarEntrada, normalizarSaida, planoDoRegistro, planoTexto, validarDefinicao, agentesDoPonto } from '../../src/agentes/jano.js';

const ok = extra => validarDefinicao({ nome: 'Ares', ponto: 'cenarios', comando: 'node ares.mjs', ...extra }, 'ares.json');

test('registro: definição mínima e padrões', () => {
  const { def } = ok();
  assert.equal(def.tempoLimiteS, 120);
  assert.equal(def.bloqueia, false);
  assert.equal(def.ligado, true);
  assert.deepEqual(def.quando, { labels: [], componentes: [], palavras: [] });
  assert.equal(ok({ tempoLimiteS: 99999 }).def.tempoLimiteS, 3600);
});

test('registro: erros claros (nome do núcleo, ponto, comando e url, http externo, token no lugar do nome)', () => {
  assert.match(ok({ nome: 'Zeus' }).erros[0], /já é um agente do núcleo/);
  assert.match(ok({ nome: 'hermes' }).erros[0], /já é um agente do núcleo/);
  assert.match(ok({ ponto: 'depois' }).erros[0], /leitura, cenarios, casos, execucao, fim/);
  assert.match(ok({ url: 'https://x' }).erros[0], /"comando" ou "url"/);
  assert.match(validarDefinicao({ nome: 'A', ponto: 'fim', url: 'http://servidor.empresa/x' }).erros[0], /https/);
  assert.equal(validarDefinicao({ nome: 'A', ponto: 'fim', url: 'http://localhost:7001/x' }).def.url, 'http://localhost:7001/x');
  assert.match(ok({ tokenEnv: 'abc123secreto' }).erros[0], /NOME de uma variável/);
  assert.match(validarDefinicao([]).erros[0], /não é um objeto/);
});

test('quando: label, componente ou palavra (sem acento e sem caixa); sem quando, todas', () => {
  const story = { titulo: 'Login', descricao: 'Bloquear após 3 tentativas de SENHA', labels: ['Seguranca'], componentes: ['Portal Web'] };
  assert.equal(combina(ok().def, story).motivo, 'todas as stories');
  assert.equal(combina(ok({ quando: { labels: ['segurança'] } }).def, story).motivo, 'label segurança');
  assert.equal(combina(ok({ quando: { componentes: 'portal web' } }).def, story).motivo, 'componente portal web');
  assert.equal(combina(ok({ quando: { palavras: ['senha'] } }).def, story).motivo, 'palavra "senha"');
  assert.equal(combina(ok({ quando: { palavras: ['pagamento'] } }).def, story).sim, false);
});

test('plano: quem entra em cada ponto, em ordem, e quem fica de fora com o motivo', () => {
  const reg = { agentes: [
    ok({ nome: 'Ares', ponto: 'cenarios', quando: { palavras: ['senha'] }, bloqueia: true }).def,
    ok({ nome: 'Pluto', ponto: 'leitura' }).def,
    ok({ nome: 'Nix', ponto: 'fim', ligado: false }).def,
    ok({ nome: 'Eco', ponto: 'execucao', quando: { labels: ['app'] } }).def,
  ] };
  const p = planoDoRegistro(reg, { key: 'P-1', titulo: 'Troca de senha', labels: [] });
  assert.deepEqual(p.entram.map(e => `${e.etapa}:${e.nome}`), ['1:Pluto', '2:Ares']);
  assert.deepEqual(p.fora.map(f => f.nome), ['Nix', 'Eco']);
  assert.match(planoTexto(p, 'P-1'), /2\/5 depois de os cenários ficarem prontos.*Ares .*bloqueia o fluxo se falhar/);
  assert.deepEqual(agentesDoPonto(reg, 'fim', {}).map(a => a.nome), []); // desligado não entra
});

test('entrada: só o necessário, com dados mascarados', () => {
  const e = montarEntrada(ok().def, 'cenarios', {
    story: { key: 'P-1', titulo: 'Login de ana@empresa.com', descricao: 'token Bearer abcdefghijkl e CPF 123.456.789-01 em https://interno/x', labels: ['a'], componentes: [] },
    cenarios: [{ id: 'P-1-CA01', nome: 'Login de usuario', passos: ['Quando informar usuario'], extraInterno: 1 }],
    dryRun: true,
  });
  assert.equal(e.versao, 1);
  assert.equal(e.story.titulo, 'Login de [e-mail]');
  assert.doesNotMatch(e.story.descricao, /abcdefghijkl|123\.456|interno/);
  assert.deepEqual(Object.keys(e.cenarios[0]), ['id', 'titulo', 'tipo', 'passos', 'chave']);
  assert.equal(e.cenarios[0].titulo, 'Login de usuario');
  assert.equal(e.cenarios[0].passos[0], 'Quando informar usuario');
  assert.equal(e.resultados, undefined);
});

test('saída: status desconhecido vira falha, limites de tamanho, JSON na última linha', () => {
  assert.equal(normalizarSaida({ status: 'beleza' }).status, 'falha');
  assert.equal(normalizarSaida(null).resumo, 'o agente não disse o que houve');
  assert.equal(normalizarSaida({ status: 'ok', resumo: 'x'.repeat(500), itens: Array(80).fill({ nome: 'a' }) }).resumo.length, 200);
  assert.equal(normalizarSaida({ status: 'ok', itens: Array(80).fill({ nome: 'a' }) }).itens.length, 50);
  assert.deepEqual(lerJSONDaSaida('carregando...\naviso\n{"status":"ok"}\n'), { status: 'ok' });
  assert.equal(lerJSONDaSaida('sem json'), null);
});
