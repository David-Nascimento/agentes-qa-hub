// Painel dos agentes: eventos sem segredo, servidor somente leitura e preso ao localhost.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, appendFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { emitir } from '../../src/core/eventos.js';
import { carregarConfig } from '../../src/core/config.js';
import { criarMock } from '../../mock/servidor.js';
import { executarFluxo } from '../../src/agentes/zeus.js';
import { criarPainel, lerNovos } from '../../src/painel/servidor.js';
import { lerPainel } from '../apoio/painel.js';
import vm from 'node:vm';

let pasta;
before(async () => (pasta = await mkdtemp(join(tmpdir(), 'agentes-painel-'))));
after(async () => rm(pasta, { recursive: true, force: true }));

const ler = async arq => (await readFile(arq, 'utf8')).trim().split('\n').map(l => JSON.parse(l));

test('emitir: desligado sem arquivo; ligado grava JSON por linha e mascara segredos', async () => {
  const arquivo = join(pasta, 'e1.jsonl');
  emitir(carregarConfig({}), { agente: 'Zeus', tipo: 'log', msg: 'nada' }); // sem arquivo: não grava nada nem quebra
  const cfg = carregarConfig({ EVENTOS_ARQUIVO: arquivo, JIRA_TOKEN: 'segredo-super-123' });
  emitir(cfg, { agente: 'Hermes', tipo: 'log', msg: 'token segredo-super-123 vazou?', dados: { x: 'segredo-super-123' } });
  const [e] = await ler(arquivo);
  assert.equal(e.agente, 'Hermes');
  assert.ok(e.ts);
  assert.ok(!JSON.stringify(e).includes('segredo-super-123'));
});

test('Zeus emite a sequência de eventos que o painel usa', async () => {
  const mock = criarMock({ falhar: 'bloque' });
  await new Promise(ok => mock.servidor.listen(0, '127.0.0.1', ok));
  const base = `http://127.0.0.1:${mock.servidor.address().port}`;
  const arquivo = join(pasta, 'e2.jsonl');
  try {
    await executarFluxo(
      carregarConfig({ JIRA_URL: base, JIRA_TOKEN: 't-123456', ZEPHYR_CYCLE: 'C1', JENKINS_URL: base, JENKINS_USER: 'a', JENKINS_TOKEN: 't-654321', JENKINS_JOB: 'k', POLL_MS: '10', EVENTOS_ARQUIVO: arquivo }),
      'PROJ-101',
      { saida: pasta }
    );
  } finally {
    mock.servidor.close();
  }
  const eventos = await ler(arquivo);
  const tipos = eventos.filter(e => e.tipo !== 'log').map(e => e.tipo);
  assert.deepEqual(tipos, ['fluxo_inicio', 'etapa', 'story', 'etapa', 'avaliacao', 'cenarios', 'revisao', 'etapa', 'casos', 'etapa', 'build', 'etapa', 'triagem', 'fluxo_fim']);
  const tri = eventos.find(e => e.tipo === 'triagem');
  assert.deepEqual(tri.contagem, { nova: 1, recorrente: 0, conhecida: 0, instavel: 0, voltou: 0 });
  assert.equal(tri.itens[0].tipo, 'nova');
  assert.deepEqual(eventos.filter(e => e.tipo === 'etapa').map(e => e.ativo), ['Hermes', 'Atena', 'Hermes', 'Hefesto', 'Hermes']);
  const fim = eventos.find(e => e.tipo === 'fluxo_fim');
  assert.deepEqual([fim.totais.pass, fim.totais.fail], [3, 1]);
  assert.ok(eventos.some(e => e.tipo === 'log' && e.agente === 'Hermes' && /Caso PROJ-T1 criado/.test(e.msg)));
  assert.ok(!JSON.stringify(eventos).includes('t-123456'));
});

test('lerNovos: só linhas completas e válidas, a partir da posição', async () => {
  const arquivo = join(pasta, 'e3.jsonl');
  await appendFile(arquivo, '{"a":1}\nlixo\n{"b":2}\n{"c":');
  const r1 = lerNovos(arquivo, 0);
  assert.deepEqual(r1.linhas, ['{"a":1}', '{"b":2}']);
  await appendFile(arquivo, '3}\n');
  assert.deepEqual(lerNovos(arquivo, r1.posicao).linhas, ['{"c":3}']);
  assert.deepEqual(lerNovos(join(pasta, 'nao-existe.jsonl'), 0).linhas, []);
});

// ---- servidor
function http(porta, { metodo = 'GET', caminho = '/', host } = {}) {
  return new Promise((ok, falha) => {
    const req = request({ host: '127.0.0.1', port: porta, method: metodo, path: caminho, headers: host ? { Host: host } : {} }, res => {
      let corpo = '';
      res.on('data', d => {
        corpo += d;
        if (caminho === '/eventos' && corpo.includes('\n\n')) {
          req.destroy();
          ok({ status: res.statusCode, corpo, headers: res.headers });
        }
      });
      res.on('end', () => ok({ status: res.statusCode, corpo, headers: res.headers }));
    });
    req.on('error', e => (e.code === 'ECONNRESET' ? null : falha(e)));
    req.end();
  });
}

test('servidor: página, eventos via SSE, só GET e só localhost', async () => {
  const arquivo = join(pasta, 'e4.jsonl');
  await appendFile(arquivo, JSON.stringify({ agente: 'Zeus', tipo: 'fluxo_inicio', story: 'PROJ-1' }) + '\n');
  const painel = criarPainel({ arquivo, porta: 0, intervaloMs: 50 });
  const porta = await painel.iniciar();
  try {
    const pagina = await http(porta);
    assert.equal(pagina.status, 200);
    assert.match(pagina.corpo, /agentes-qa-hub · coworking/);
    assert.match(pagina.headers['content-security-policy'], /connect-src 'self'/);

    const sse = await http(porta, { caminho: '/eventos' });
    assert.equal(sse.status, 200);
    assert.match(sse.corpo, /event: historico\ndata: \[\{"agente":"Zeus","tipo":"fluxo_inicio","story":"PROJ-1"\}\]/);

    assert.equal((await http(porta, { metodo: 'POST' })).status, 405);
    assert.equal((await http(porta, { metodo: 'DELETE', caminho: '/eventos' })).status, 405);
    assert.equal((await http(porta, { host: 'site-malicioso.com' })).status, 403);
    assert.equal((await http(porta, { caminho: '/../.env' })).status, 404);
  } finally {
    await painel.parar();
  }
});

test('página do painel: script válido e somente leitura (só EventSource, nenhuma escrita)', async () => {
  const { Script } = await import('node:vm');
  const { tudo: html, script } = await lerPainel();
  assert.doesNotThrow(() => new Script(script));
  assert.match(script, /new EventSource\('\/eventos'\)/);
  for (const proibido of [/\bfetch\s*\(/, /XMLHttpRequest/, /sendBeacon/, /WebSocket/, /method\s*:/i, /<form/i]) {
    assert.doesNotMatch(html, proibido, `o painel não pode ter ${proibido}`);
  }
  // cada sala comporta 10 agentes; o resto sobe de andar
  assert.match(script, /const POR_ANDAR = 10;/);
});

test('painel: replay, cronômetro com gargalo, sala de incidente e modo TV só mudam a visão', async () => {
  const { Script, createContext } = await import('node:vm');
  const { tudo: html, script } = await lerPainel();
  for (const marca of [/function iniciarReplay\(/, /function sairDoReplay\(/, /function gargalo\(/, /incidente1:/, /parametros\.has\('tv'\)/]) {
    assert.match(script, marca);
  }
  // o gargalo é a etapa mais demorada, em % do tempo das etapas fechadas
  const ini = script.indexOf('const NOMES_ETAPA');
  const codigo = script.slice(ini, script.indexOf('\n}\n', script.indexOf('function gargalo(')) + 3);
  const ctx = createContext({});
  new Script(codigo + '; this.gargalo = gargalo; this.fecharEtapa = fecharEtapa;').runInContext(ctx);
  const f = { etapa: 3, tempos: { 1: { inicio: 0, fim: 2000 }, 2: { inicio: 2000, fim: 3000 }, 3: { inicio: 3000, fim: null } } };
  ctx.fecharEtapa(f, 10000);
  const g = ctx.gargalo(f);
  assert.equal(g.nome, 'casos');
  assert.equal(g.pct, 70);
});

test('coworking 2.5D (ADR 0020): personagens com traço e sala de incidente', async () => {
  const { tudo: html } = await lerPainel();
  // desenho vetorial: nada de pixel art
  assert.doesNotMatch(html, /image-rendering:\s*pixelated|imageSmoothingEnabled = false/);
  // cada agente conhecido tem um traço próprio na cabeça
  for (const extra of ['zeus', 'atena', 'hermes', 'hefesto', 'argos', 'temis', 'iris', 'mnemosine', 'jano']) assert.match(html, new RegExp(`case '${extra}':`));
  assert.match(html, /incidente1:\s*\{ visita/);
});

test('mensageiro (ADR 0023): no fluxo só o Hermes anda; café e sala de incidente são as saídas da mesa', async () => {
  const { tudo: html } = await lerPainel();
  const cenas = html.slice(html.indexOf('async function cena(e, r)'), html.indexOf('const fila = [];'));
  // nas cenas do fluxo, quem anda é só o mensageiro (M); os outros falam e entregam da mesa.
  // Exceções: a reunião na sala de incidente (erro, escalada) e a volta para a mesa na story seguinte.
  const casos = cenas.split(/\n    case '/).slice(1).map(c => [c.slice(0, c.indexOf("'")), c]);
  const excecoes = ['erro', 'escalada', 'fluxo_inicio'];
  for (const [nome, corpo] of casos) {
    const andam = [...corpo.matchAll(/r\.andar\(([^,]+),/g)].map(m => m[1].trim());
    if (!excecoes.includes(nome)) assert.deepEqual([...new Set(andam)].filter(x => x !== 'M'), [], `cena ${nome}`);
  }
  const erro = casos.find(c => c[0] === 'erro')[1];
  for (const k of ["r.andar(quem, 'incidente1')", "r.andar('Zeus', 'incidente2')", "r.andar('Mnemósine', 'incidente4')", "r.andar(M, 'incidente3')"]) assert.ok(erro.includes(k), k);
  assert.ok(erro.includes('const reunir = !algumaRodando(e.story);'), 'com outra story rodando, o time fica nas mesas');
  assert.ok(casos.find(c => c[0] === 'escalada')[1].includes("r.andar('Têmis', 'incidente3')"));
  assert.match(html, /const MENSAGEIRO = \(\) => \(atores\.Hermes \? 'Hermes' : null\);/);
  // levar: busca na mesa de quem entrega e leva até a mesa de quem recebe; sem Hermes o papel voa
  assert.match(html, /levar: async \(de, para, item, o = \{\}\) =>/);
  assert.match(html, /await andar\(m, `visita:\$\{de\}`\)/);
  assert.match(html, /await andar\(m, `visita:\$\{para\}`\)/);
  for (const [de, para] of [["quem", "destino"], ["quem", "prox"], ["'Íris'", "para"], ["'Argos'", "para"], ["tem(e.de) ? e.de : 'Zeus'", "e.para"], ["e.agente", "'Zeus'"]]) assert.ok(cenas.includes(`r.levar(${de}, ${para},`), `${de} → ${para}`);
  // vida no escritório: os colegas saem só para o café (um ou dois por vez) e voltam; o Hermes também passeia
  const vida = html.slice(html.indexOf('async function vidaNoEscritorio'), html.indexOf('// os agentes conhecidos'));
  assert.match(vida, /r\.andar\(a, `pausa:\$\{p\}`\)/);
  assert.match(vida, /r\.andar\(b, `pausa2:\$\{p\}`\)/);
  assert.deepEqual([...new Set([...vida.matchAll(/r\.andar\(([^,]+), '?`?([a-z]+)/g)].filter(m => !['m', 'n'].includes(m[1].trim())).map(m => m[2]))], ['pausa']);
  assert.match(html, /if \(incidente\) return; \/\/ com incidente aberto, ninguém sai para o café/);
  assert.match(html, /voltarParaMesa\(vidaAtores\.filter\(n => n !== MENSAGEIRO\(\)\)\)/);
  assert.doesNotMatch(html, /async function torcida\(\)/);
  for (const pose of ['cafezinho', 'alongando', 'celular', 'digitando', 'dormindo']) assert.match(html, new RegExp(`case '${pose}'`));
  // depois das entregas ele volta para a mesa de onde estiver, sem teletransporte
  assert.match(html, /function voltaDoMensageiro\(\)/);
  assert.match(html, /function rotaDoPonto\(a, para\)/);
});

test('movimento suave (ADR 0023): curvas nas quinas, aceleração, partes do corpo interpoladas', async () => {
  const { tudo: html } = await lerPainel();
  assert.match(html, /function suavizar\(ini, cam\)/);
  assert.match(html, /const raio = Math\.min\(8, la \/ 2, lb \/ 2\)/);       // raio pequeno: não sai do corredor livre (folga do A*)
  assert.match(html, /const ritmo = Math\.min\(1, 0\.3 \+/);                    // acelera na saída e freia na chegada
  assert.match(html, /a\.fase = \(a\.fase \|\| 0\) \+ passo \* 0\.17/);    // passos pela distância andada
  assert.match(html, /function animar\(a, alvo\)/);
  assert.match(html, /1 - Math\.exp\(-dtQuadro \* 9\)/);                        // suavização exponencial das poses
  // corpo arredondado: braços em dois segmentos com ponta redonda, sombra e luz em gradiente
  assert.match(html, /function braco\(d, ombroY, ang, dobra, manga, pele\)/);
  assert.match(html, /g\.lineCap = 'round'/);
  assert.match(html, /createRadialGradient/);
});

test('caminhos (ADR 0020): A* na grade do piso, desviando de mesas, móveis e do vidro da sala', async () => {
  const { tudo: html } = await lerPainel();
  assert.match(html, /function caminhoNaGrade\(piso, de, para, folga = FOLGA\)/);
  assert.match(html, /function obstaculos\(piso\)/);
  assert.match(html, /sem cortar quina/);
  // a rota sai e chega pela lateral da mesa mais perto do destino
  assert.match(html, /function ladosDe\(chave\)/);
  assert.doesNotMatch(html, /r\.push\(\{ x: CORREDOR_X, y: ea\.y \}/); // o corredor fixo saiu
});

// Ninguém atravessa móvel: toda rota entre mesas, salas e estações, já com as curvas, fica fora dos obstáculos.
// O bug voltou quando o térreo passou de 9 para 10 agentes (4 colunas): a lateral da mesa fechou e o A*
// desistia, indo em linha reta. Por isso o teste roda com vários tamanhos de escritório.
test('caminhos: nenhuma rota atravessa mesa, divisória, móvel ou o vidro, com 4 a 24 agentes', async () => {
  const { arquivos } = await lerPainel();
  const est = arquivos['js/estado.js'], cen = arquivos['js/cenas.js'];
  const conhecidos = est.slice(est.indexOf('const CONHECIDOS'), est.indexOf('};', est.indexOf('const CONHECIDOS')) + 2);
  const sala = arquivos['js/desenho.js'].match(/const SALA = [^;]+;/)[0];
  const suavizar = cen.slice(cen.indexOf('function suavizar'), cen.indexOf('// no meio de um trajeto'));
  for (const total of [4, 9, 10, 12, 24]) {
    const ctx = vm.createContext({});
    vm.runInContext(`${conhecidos}\nconst POR_ANDAR = 10; const ORDEM = [...Object.keys(CONHECIDOS), ...Array.from({ length: 30 }, (_, i) => 'Extra' + i)].slice(0, ${total}); const MESAS = {};\n${sala}\n${arquivos['js/planta.js']}\n${suavizar}\ndistribuirMesas();\nthis.R = { rota, obstaculos, suavizar, ORDEM, MESAS, ESTACOES, pisoDe, pontos };`, ctx);
    const { rota, obstaculos, suavizar: suave, ORDEM, MESAS, ESTACOES, pisoDe, pontos } = ctx.R;
    for (let piso = 0; piso * 10 < total; piso++) {
      const lugares = [...ORDEM.filter(n => MESAS[n].piso === piso).flatMap(n => [`mesa:${n}`, `visita:${n}`]), ...(piso === 0 ? Object.keys(ESTACOES) : [])];
      const obs = obstaculos(piso);
      // um terço dos pares (todos os lugares aparecem como origem e destino): o teste fica rápido
      lugares.forEach((de, i) => lugares.forEach((para, j) => {
        if (de === para || (i + j) % 3) return;
        const pts = [pontos(de)[0], ...suave(pontos(de)[0], rota(de, para))];
        for (let k = 1; k < pts.length; k++) {
          const a = pts[k - 1], b = pts[k], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y)));
          for (let q = 0; q <= n; q++) {
            const x = a.x + (b.x - a.x) * q / n, y = a.y + (b.y - a.y) * q / n;
            const o = obs.find(r => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1);
            assert.equal(o, undefined, `${total} agentes: ${de} → ${para} atravessa ${JSON.stringify(o)} em (${x.toFixed(0)}, ${y.toFixed(0)})`);
          }
        }
      }));
    }
  }
});

test('leitura do que acontece: balão com ícone e tempo da etapa, sala acesa ou apagada, rastro do mensageiro e linha do tempo', async () => {
  const { html, script } = await lerPainel();
  for (const a of ['story', 'cenario', 'caso', 'build', 'bug', 'alerta', 'revisao', 'fim', 'pedido', 'aviso', 'monitor']) assert.match(script, new RegExp(`\\b${a}: new Path2D`), `ícone ${a}`);
  assert.match(script, /function tempoDaEtapa\(story\)/);
  assert.match(script, /function luzDaSala\(nome, t\)/);
  assert.match(script, /function rastro\(a, t\)/);
  assert.match(html, /<div id="linha-tempo"/);
  assert.match(script, /function atualizarLinhaDoTempo\(f\)/);
  // continua só mostrando: nada disso escreve ou fala com fora
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|WebSocket/);
});

test('uso no dia a dia: cartão do agente e filtro por story (só leitura)', async () => {
  const { html, script, arquivos } = await lerPainel();
  // o estado roda fora do navegador: cada linha do feed vai para o caderno do agente, com a story
  const ctx = vm.createContext({ Date, Math, JSON, performance: { now: () => 0 } });
  vm.runInContext(`${arquivos['js/base.js']}\nfunction distribuirMesas() { for (const n of ORDEM) MESAS[n] ||= { piso: 0 }; }\nfunction teleportar() {}\n${arquivos['js/estado.js']}\nthis.R = { aplicar, resumoDoAgente, storiesConhecidas, fluxoVisivel, cadernos, set filtro(v) { filtroStory = v; }, get daStory() { return daStory; } };`, ctx);
  const R = ctx.R, ts = new Date().toISOString();
  R.aplicar({ tipo: 'fluxo_inicio', story: 'PROJ-1', ts }, false);
  R.aplicar({ tipo: 'fluxo_inicio', story: 'PROJ-2', ts }, false);
  R.aplicar({ tipo: 'log', agente: 'Atena', story: 'PROJ-1', msg: 'Critérios: 88/100', ts }, false);
  R.aplicar({ tipo: 'erro', agente: 'Hefesto', story: 'PROJ-2', etapa: 4, msg: 'Build FAILURE no job', ts }, false);
  const atena = R.resumoDoAgente('Atena');
  assert.equal(atena.total, 1);
  assert.equal(atena.feitos[0].story, 'PROJ-1');
  assert.equal(atena.comando, 'npm run atena -- avaliar PROJ-1');
  assert.equal(atena.ultimaFalha, null);
  assert.match(atena.descricao, /critérios de aceite/);
  assert.match(R.resumoDoAgente('Hefesto').descricao, /Jenkins/);
  const hef = R.resumoDoAgente('Hefesto');
  assert.match(hef.ultimaFalha.msg, /FAILURE/);
  assert.equal(R.resumoDoAgente('Hefesto', Date.now() + 5 * 3600000).total, 0, 'fora da janela de horas');
  assert.deepEqual([...R.storiesConhecidas()], ['PROJ-1', 'PROJ-2']);
  R.filtro = 'PROJ-1';
  assert.equal(R.fluxoVisivel().story, 'PROJ-1');
  assert.equal(R.daStory('PROJ-2'), false);
  // a tela: cartão e filtro
  assert.match(html, /<aside id="cartao-agente" hidden/);
  assert.match(html, /<select id="filtro-story"/);
  assert.match(script, /function agenteNoPonto\(px, py\)/);
  // só mostra: o comando é texto para copiar, nada é enviado
  assert.doesNotMatch(script, /fetch\(|XMLHttpRequest|WebSocket|sendBeacon/);
});

test('estabilidade do painel: reconexão recomeça a visão e o quadro mostra o resultado dos casos da story', async () => {
  const { script } = await lerPainel();
  // o servidor reiniciou: o histórico chega de novo e não pode somar em dobro
  assert.match(script, /if \(jaConectou\) recomecarVisao\(\);/);
  assert.match(script, /function recomecarVisao\(\) \{[\s\S]*?limparVisao\(\);[\s\S]*?todos\.length = 0; pedidos\.clear\(\);/);
  // no fim vale o total da story (como no placar), não a contagem do build inteiro
  assert.match(script, /f\.totais \? `\$\{f\.totais\.pass \?\? 0\} ok/);
});

test('porta ocupada: o painel recusa com o que fazer, sem derrubar o processo', async () => {
  const { criarPainel } = await import('../../src/painel/servidor.js');
  const um = criarPainel({ arquivo: '/nao/existe.jsonl', porta: 0 });
  const porta = await um.iniciar();
  const outro = criarPainel({ arquivo: '/nao/existe.jsonl', porta });
  await assert.rejects(outro.iniciar(), e => e.code === 'EADDRINUSE' && /já está em uso/.test(e.message) && /PAINEL_PORTA/.test(e.acao));
  await outro.parar();
  await um.parar();
});

test('container (ADR 0034): com PAINEL_HOST=0.0.0.0 o painel escuta fora do loopback e segue só para localhost', async () => {
  const painel = criarPainel({ arquivo: '/nao/existe.jsonl', porta: 0, host: '0.0.0.0' });
  const porta = await painel.iniciar();
  try {
    assert.equal(painel.servidor.address().address, '0.0.0.0');
    assert.equal((await http(porta)).status, 200);
    assert.equal((await http(porta, { host: 'site-malicioso.com' })).status, 403);
    assert.equal((await http(porta, { metodo: 'POST' })).status, 405);
  } finally {
    await painel.parar();
  }
});

test('noite no escritório (ADR 0021): sala por agente com porta e ocupação, luz e obstáculos', async () => {
  const { tudo: html } = await lerPainel();
  // cada agente tem uma sala com divisórias e porta na frente; as divisórias são obstáculos do A*
  assert.match(html, /const sala = \{ x0: cx - meia, x1: cx \+ meia, y0: topo - 10, y1: topo \+ 46, porta: \[cx - 15, cx \+ 15\] \}/);
  assert.match(html, /retangulo\(x0, y1 - 1, porta\[0\], y1 \+ 1\), retangulo\(porta\[1\], y1 - 1, x1, y1 \+ 1\)/);
  // a etiqueta conta quem está na sala
  assert.match(html, /\$\{nomeSala\(nome\)\} \$\{n\}\/1/);
  for (const sala of ['ORQUESTRADOR', 'OFICINA', 'MEMÓRIA', 'VIGIA', 'SUPERVISÃO']) assert.ok(html.includes(`'${sala}'`), sala);
  // luz: poças das luminárias na camada guardada, brilho de quem trabalha e vinheta
  assert.match(html, /globalCompositeOperation = 'lighter'/);
  assert.match(html, /function brilhoDoMonitor/);
  assert.match(html, /function vinheta\(\)/);
  // estantes e luminárias também bloqueiam o caminho
  assert.match(html, /for \(const e of ESTANTES\) r\.push/);
  assert.match(html, /for \(const l of luminarias\(piso\)\) r\.push/);
});

test('back e front separados (ADR 0027): HTML sem script embutido, estado sem tela, ordem dos arquivos', async () => {
  const { html, arquivos, nomes } = await lerPainel();
  assert.doesNotMatch(html, /<script>(?!<\/script>)/, 'nenhum script embutido no HTML');
  assert.doesNotMatch(html, /<style>/, 'estilo em web/estilo.css');
  assert.deepEqual(nomes, ['js/base.js', 'js/estado.js', 'js/interface.js', 'js/planta.js', 'js/cenas.js', 'js/desenho.js', 'js/personagens.js', 'js/principal.js']);
  // estado = regras e dados dos eventos: não toca em HTML nem em canvas
  assert.doesNotMatch(arquivos['js/estado.js'], /document\.|\$\(|innerHTML|\bg\.(fill|stroke|beginPath)/);
  // só o principal começa a rodar coisas (laço de desenho e conexão)
  for (const [n, js] of Object.entries(arquivos)) if (n !== 'js/principal.js') assert.doesNotMatch(js, /requestAnimationFrame\(quadro\)|new EventSource/, n);
  assert.match(arquivos['js/principal.js'], /new EventSource\('\/eventos'\)/);
});
