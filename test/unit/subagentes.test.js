// Subagentes (ADR 0039): peças leves dentro do titular, cada uma no seu arquivo, e o painel em sintonia.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { carregarConfig } from '../../src/core/config.js';
import { adicionarDestino } from '../../src/core/eventos.js';
import { logDoSubagente, SUBAGENTES, subagentesDe } from '../../src/agentes/subagentes.js';
import { criarHermes } from '../../src/agentes/hermes.js';
import { lerPainel } from '../apoio/painel.js';

const raiz = new URL('../../', import.meta.url);

test('registro: Atena com Métis e Nice, Hermes com Pã, Autólico e Eudoro; nomes únicos', () => {
  assert.deepEqual(subagentesDe('Atena').map(s => s.nome), ['Métis', 'Nice']);
  assert.deepEqual(subagentesDe('Hermes').map(s => s.nome), ['Pã', 'Autólico', 'Eudoro']);
  assert.deepEqual(subagentesDe('Zeus'), []);
  assert.equal(new Set(SUBAGENTES.map(s => s.nome)).size, SUBAGENTES.length);
  assert.ok(Object.isFrozen(SUBAGENTES) && SUBAGENTES.every(Object.isFrozen));
});

test('cada subagente vive no próprio arquivo, dentro da pasta do titular, e exporta criar<Nome>', async () => {
  for (const s of SUBAGENTES) {
    assert.match(s.arquivo, new RegExp(`^src/agentes/${s.titular.toLowerCase()}/[a-z]+\\.js$`));
    assert.ok(existsSync(new URL(s.arquivo, raiz)), s.arquivo);
    const mod = await import(new URL(s.arquivo, raiz));
    const nomeFn = `criar${s.nome.normalize('NFD').replace(/\p{M}/gu, '')}`;
    assert.equal(typeof mod[nomeFn], 'function', `${s.arquivo} exporta ${nomeFn}`);
  }
});

test('o log do subagente sai em nome do titular, com o subagente num campo à parte', () => {
  const eventos = [];
  const tirar = adicionarDestino(e => eventos.push(e));
  try {
    logDoSubagente('Pã', carregarConfig({}))('Story PROJ-1: teste');
  } finally {
    tirar();
  }
  assert.equal(eventos.length, 1);
  assert.equal(eventos[0].agente, 'Hermes');
  assert.equal(eventos[0].subagente, 'Pã');
  assert.equal(eventos[0].msg, 'Story PROJ-1: teste');
  assert.throws(() => logDoSubagente('Ninguém', carregarConfig({})), /Subagente desconhecido/);
});

test('o Hermes continua com a mesma interface: quem chama não percebe a divisão', () => {
  const h = criarHermes(carregarConfig({ JIRA_URL: 'http://localhost:1', JIRA_TOKEN: 'x' }));
  assert.deepEqual(Object.keys(h).sort(), ['buscarCasoExistente', 'criarCasos', 'gravarResultado', 'lerStory', 'listarCampos', 'vincularCiclo']);
});

test('painel: mesmos subagentes e titulares do back, lista à direita e andar das equipes', async () => {
  const { html, script } = await lerPainel();
  for (const s of SUBAGENTES) {
    const chave = /^[A-Za-z]+$/.test(s.nome) ? `'?${s.nome}'?` : `'${s.nome}'`;
    assert.match(script, new RegExp(`${chave}:\\s*\\{ titular: '${s.titular}'`), `${s.nome} no painel`);
  }
  assert.match(html, /<aside id="lista-subagentes"/);
  assert.ok(html.indexOf('id="lista-agentes"') < html.indexOf('id="lista-subagentes"'));
  assert.match(script, /function distribuirEquipes\(/);
  assert.match(script, /const pisoDasEquipes = \(\) =>/);
});
