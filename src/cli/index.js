#!/usr/bin/env -S node --disable-warning=ExperimentalWarning --experimental-sqlite
// Ponto de entrada: npm run <agente> -- <argumentos>, ou o binário agentes-qa <agente> <argumentos>
// de dentro de qualquer projeto de automação (npm link no hub)
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PASTA_ENV, aplicarAmbiente, carregarConfig, ehChaveDeStory, envParaCarregar, lerArquivoEnv, saidaDoHub } from '../core/config.js';
import { readFileSync } from 'node:fs';
import { adicionarDestino, emitir } from '../core/eventos.js';
import { abrirBanco } from '../dados/banco.js';
import { criarHestia, lerTarefas, linhaDoPedido } from '../agentes/hestia.js';
import { criarPainel } from '../painel/servidor.js';
import {
  avaliarCriterios,
  criteriosDaStory,
  criarNice,
  montarFeature,
  montarStoryJson,
  relatorioAvaliacao,
} from '../agentes/atena/index.js';
import { criarIA } from '../integracoes/ia.js';
import { criarHermes } from '../agentes/hermes.js';
import { criarHefesto } from '../agentes/hefesto.js';
import { confirmar, perguntarParametros } from '../core/perguntar.js';
import { execucaoComFalha, executarFluxo, executarVarias, linhaDoResultado, resumoVarias, situacaoDoFluxo } from '../agentes/zeus.js';
import { vigiar } from '../agentes/argos.js';
import { aprovar, conexoesTexto, criarVigiaDeIncidentes, diagnosticarConexoes, relatorioDoDia, resolverIncidente } from '../agentes/temis.js';
import { criarClienteJira } from '../integracoes/jira-zephyr.js';
import { criarClienteJenkins } from '../integracoes/jenkins.js';
import { criarClienteGitHub } from '../integracoes/github.js';
import { criarCairos, rotuloTarefas } from '../agentes/cairos.js';
import { existsSync } from 'node:fs';
import { criarTalos, linhaDoTalos } from '../agentes/talos.js';
import { CANAIS, configurado, criarEco, enderecoMascarado } from '../agentes/eco.js';
import { bugsMarkdown, criarMnemosine } from '../agentes/mnemosine.js';
import { chamarAgente, lerRegistro, montarEntrada, planoDoRegistro, planoTexto, PONTOS } from '../agentes/jano.js';
import { criarIris } from '../agentes/iris.js';
import { lerFeature } from '../agentes/atena/feature.js';
import { readFile } from 'node:fs/promises';
import { ErroEtapa, erroCom, orientar, resumirErro } from '../core/erros.js';

const AJUDA = `
Uso:
  npm run atena   -- <STORY>                 gera os cenários da story (não cria nada no Jira)
  npm run atena   -- avaliar <STORY>         avalia a qualidade dos critérios de aceite
  npm run hermes  -- story <STORY>           lê a story no Jira
  npm run hermes  -- campos <STORY>          lista os campos da story (acha o id do campo de critérios)
  npm run hermes  -- resultado <CASO> <pass|fail|blocked> [ciclo]
  npm run hefesto -- [JOB] [--param CHAVE=VALOR ...]
  npm run hefesto -- jobs                    lista os jobs do Jenkins (nome para o JENKINS_JOB)
  npm run hefesto -- junit <CAMINHO>         lê um JUnit de qualquer executor (arquivo, pasta ou pasta/*.xml)
  npm run zeus    -- <STORY> --junit <CAMINHO>   fluxo usando um JUnit já gerado (Playwright, Cypress, RSpec, pytest…)
  npm run zeus    -- <STORY> [--param CHAVE=VALOR ...]   fluxo completo
  npm run zeus    -- <STORY> <STORY> ...       várias stories (até ZEUS_PARALELO ao mesmo tempo)
  npm run zeus    -- <STORY> --tarefas cenarios|casos|executar|tudo   até onde o fluxo vai (e agentes do registro)
  npm run escritorio                           deixa tudo de pé: fila (Héstia), painel e Argos
  npm run pedir   -- <STORY> ... [--tarefas …] [--prioridade alta]   põe stories na fila do escritório
  npm run pedir   -- fila | ver <ID> | cancelar <ID> | retomar <ID>
  npm run hestia                            situação do escritório e da fila
  npm run cairos                            colunas de teste reconhecidas no quadro do Jira (pt e en)
  npm run cairos  -- agora                  olha o quadro uma vez e põe na fila o que caiu nas colunas de teste
  npm run escritorio -- --quadro            escritório olhando o quadro (ou QUADRO_VIGIAR=true)
  npm run talos                             linhas de base marcadas (Talos: o que mudou entre execuções)
  npm run talos   -- comparar [JOB] [DE] [PARA]   regressões, pulados, sumidos, corrigidos, novos e lentos entre dois builds
  npm run talos   -- comparar <BASE.xml> <ATUAL.xml>   o mesmo entre dois JUnit de qualquer executor (arquivo ou pasta)
  npm run talos   -- base <JOB> <BUILD>         marca o build como linha de base do job (ex.: a última release)
  npm run eco                               canais de aviso (Teams, webhook, e-mail) e o que o Eco avisa
  npm run eco -- testar [canal]             envia um aviso de teste (mesmo com DRY_RUN)
  npm run zeus    -- <STORY> --feature <arquivo>        executa o .feature revisado (não gera de novo)
  npm run zeus    -- <STORY> --camadas web,app            só estas camadas (ou --camadas todas)
  npm run argos                              agente fixo: vigia Jenkins, GitHub Actions e Zephyr (só leitura)
  npm run argos   -- uma                     uma rodada só (para agendador do sistema ou CI)
  npm run temis   -- revisar <STORY>         mostra a revisão da Têmis (o que bloqueia e os avisos)
  npm run jano                              lista os agentes registrados (registro/*.json)
  npm run jano    -- plano <STORY>           quem do registro entra no fluxo desta story e por quê
  npm run jano    -- testar <NOME> [STORY]   chama um agente registrado sozinho e mostra o parecer
  npm run temis   -- aprovar <STORY>         aprova os cenários para o Zeus gravar no Zephyr
  npm run temis   -- resolver [STORY] [nota]  encerra o incidente aberto no painel (sem STORY: todos)
  npm run temis   -- incidentes              incidentes abertos (banco) e quando cada um fecha
  npm run temis   -- relatorio [AAAA-MM-DD]  relatório do dia: stories, gargalo, novas tentativas, escaladas
  npm run temis   -- conexoes                testa Jira, Zephyr, Jenkins, GitHub e IA e diz a causa de cada falha

Qualquer comando aceita --ambiente <nome>: o infra/env/.env.<nome> (ex.: .env.empresa) vale por cima do infra/env/.env.
  npm run mnemosine -- erros                 erros já vistos: quantas vezes, em que casos e com que bug
  npm run mnemosine -- buscar "<ERRO>"       o mesmo erro na memória e bugs abertos parecidos no Jira
  npm run mnemosine -- ligar <CASO> <BUG>    liga um bug aos erros de um caso (só na memória local)
  npm run mnemosine -- abrir-bugs <STORY> [CASO…]  abre no Jira os bugs propostos (MNEMOSINE_BUGS=propor)
  npm run iris    -- <STORY>                 plano e cobertura por camada da última execução da story
  npm run iris    -- plano <STORY>           em quais camadas a story rodaria e por quê (não executa)

Exemplo com o mock:  npm run mock   (em outro terminal)  →  npm run zeus -- PROJ-101
`;

function separar(args) {
  const params = {};
  const resto = [];
  let feature = null;
  let junit = null;
  let camadas = null;
  const flags = { tarefas: null, prioridade: 0, repetir: false, semPainel: false, semArgos: false, quadro: false, semQuadro: false };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--tarefas' && args[i + 1]) {
      flags.tarefas = args[++i];
    } else if (args[i] === '--prioridade' && args[i + 1]) {
      const v = args[++i].toLowerCase();
      flags.prioridade = v === 'alta' ? 10 : v === 'baixa' ? -10 : Number(v) || 0;
    } else if (['--repetir', '--sem-painel', '--sem-argos', '--quadro', '--sem-quadro'].includes(args[i])) {
      flags[{ '--repetir': 'repetir', '--sem-painel': 'semPainel', '--sem-argos': 'semArgos', '--quadro': 'quadro', '--sem-quadro': 'semQuadro' }[args[i]]] = true;
    } else if (args[i] === '--feature' && args[i + 1]) {
      feature = args[++i];
    } else if (args[i] === '--junit' && args[i + 1]) {
      junit = args[++i];
    } else if (args[i] === '--camadas' && args[i + 1]) {
      const v = args[++i].trim().toLowerCase();
      camadas = v === 'todas' ? 'todas' : v.split(',').map(x => x.trim()).filter(Boolean);
    } else if (args[i] === '--param' && args[i + 1]?.includes('=')) {
      const [k, ...v] = args[++i].split('=');
      params[k] = v.join('=');
    } else resto.push(args[i]);
  }
  return { params, resto, feature, junit, camadas, flags };
}

// saida/<STORY>/situacao.json: como a story terminou, para a esteira (Jenkinsfile) decidir sem ler o log.
// Gravar é acessório: uma falha aqui nunca troca o resultado do fluxo.
async function gravarSituacao(story, r, erro = null) {
  if (!ehChaveDeStory(story)) return; // chave fora do formato não vira pasta
  try {
    const pasta = join('saida', story);
    await mkdir(pasta, { recursive: true });
    await writeFile(join(pasta, 'situacao.json'), JSON.stringify(situacaoDoFluxo(story, r, erro), null, 2));
  } catch { /* sem pasta de saída: a esteira usa o código de saída */ }
}

// O .env mora em infra/env/ (ADR 0038). O npm run já o carrega; o binário agentes-qa, não. Por isso o CLI
// lê o .env certo sem passar por cima do que já veio: o da pasta atual, o antigo na raiz (com aviso para
// mover) ou, rodando de dentro de outro projeto, o infra/env/.env do próprio hub.
function envDaRaiz() {
  const escolhido = envParaCarregar({ existe: existsSync });
  if (!escolhido) return;
  let texto;
  try { texto = readFileSync(escolhido.arquivo, 'utf8'); } catch { return; }
  for (const [k, v] of Object.entries(lerArquivoEnv(texto))) if (process.env[k] === undefined) process.env[k] = v;
  if (escolhido.legadoTambem) console.error(`[Zeus] Há um .env na raiz e outro em ${PASTA_ENV}/.env: vale o de ${PASTA_ENV}/. Apague o da raiz para não confundir.`);
  if (escolhido.legado) console.error(`[Zeus] .env na raiz: mova para ${PASTA_ENV}/.env (ADR 0038). Por enquanto ele vale.`);
  if (escolhido.doHub) console.error(`[Zeus] Sem .env nesta pasta: usando o do agentes-qa-hub (${escolhido.arquivo})`);
}

async function main() {
  envDaRaiz();
  // --ambiente empresa (ou AMBIENTE=empresa): o .env.empresa sobrescreve o .env só no que muda (ADR 0019)
  const brutos = process.argv.slice(2);
  const iAmb = brutos.indexOf('--ambiente');
  const pedidoAmb = iAmb >= 0 ? brutos[iAmb + 1] : process.env.AMBIENTE;
  if (iAmb >= 0) brutos.splice(iAmb, 2);
  if (pedidoAmb) {
    const a = aplicarAmbiente(pedidoAmb, { ler: arq => { try { return readFileSync(arq, 'utf8'); } catch { return null; } } });
    console.error(`[Zeus] Ambiente ${a.ambiente}: ${a.arquivo} (${a.chaves.length} variável(is) por cima do .env)`);
    if (a.mover) console.error(`[Zeus] Mova o perfil para a pasta da infra: ${a.mover} (ADR 0038). Por enquanto ele vale.`);
  }
  const [agente, ...args] = brutos;
  const { params, resto, feature, junit, camadas, flags } = separar(args);
  if (!agente || ['-h', '--help', 'ajuda'].includes(agente)) return console.log(AJUDA);
  const cfg = carregarConfig();
  if (process.env.EVENTOS !== 'off' && !cfg.eventos.arquivo) cfg.eventos.arquivo = saidaDoHub('eventos.jsonl');
  // banco do escritório (ADR 0026): fila, pontos de controle e o barramento de eventos que o painel lê
  if (process.env.BANCO !== 'off' && !cfg.banco.arquivo) cfg.banco.arquivo = saidaDoHub('agentes.db');
  const banco = cfg.banco.arquivo ? abrirBanco(cfg.banco.arquivo) : null;
  if (banco) adicionarDestino(e => banco.eventos.gravar(e));
  // a Têmis decide abrir e resolver incidentes no back (ADR 0028); o painel só mostra
  adicionarDestino(criarVigiaDeIncidentes(cfg, banco ? banco.incidentes : undefined));
  // o Eco avisa fora do terminal o que precisa da pessoa (ADR 0031); só liga com canal configurado
  const eco = criarEco(cfg);
  if (eco.ligado) adicionarDestino(eco.destino);
  ecoAtual = eco;
  cfgAtual = cfg;
  // --junit <caminho>: usa o resultado que já existe, de qualquer pipeline (EXECUTOR=junit só nesta execução)
  if (junit) cfg.executor = { ...cfg.executor, tipo: 'junit', junit };
  contexto = descreverComando(agente, resto, cfg);

  switch (agente) {
    case 'atena': {
      const avaliarSo = resto[0] === 'avaliar';
      const chave = avaliarSo ? resto[1] : resto[0];
      if (!chave) throw erroCom('Faltou a story', 'configuracao', 'Ex.: npm run atena -- PROJ-101');
      const story = await criarHermes(cfg).lerStory(chave);
      const avaliacao = avaliarCriterios(criteriosDaStory(story));
      const relatorio = relatorioAvaliacao(story, avaliacao);
      await mkdir(join('saida', story.key), { recursive: true });
      await writeFile(join('saida', story.key, 'avaliacao-criterios.md'), relatorio);
      await writeFile(join('saida', story.key, 'story.json'), JSON.stringify(montarStoryJson(story, avaliacao), null, 2));
      if (avaliarSo) {
        console.log('\n' + relatorio);
        console.log(`Salvo em ${join('saida', story.key, 'avaliacao-criterios.md')}`);
        if (avaliacao.vagos || avaliacao.semCriterios) process.exitCode = 1;
        break;
      }
      console.log(`Critérios: ${avaliacao.pontos}/100 · ${avaliacao.vagos} vago(s) (detalhes em saida/${story.key}/avaliacao-criterios.md)`);
      const ia = criarIA(cfg);
      const gerado = await criarNice(cfg).gerar(story, ia); // a Nice escreve, a Atena entrega (ADR 0039)
      const textoFeature = montarFeature(gerado);
      const pasta = join('saida', story.key);
      await mkdir(pasta, { recursive: true });
      await writeFile(join(pasta, `${story.key}.feature`), textoFeature);
      console.log('\n' + textoFeature);
      console.log(`Salvo em ${join(pasta, `${story.key}.feature`)}`);
      break;
    }
    case 'hermes': {
      const hermes = criarHermes(cfg);
      if (resto[0] === 'story' && resto[1]) console.log(await hermes.lerStory(resto[1]));
      else if (resto[0] === 'campos' && resto[1]) {
        console.table(await hermes.listarCampos(resto[1]));
        console.log('Campo de critérios de aceite? Coloque o id em JIRA_CAMPO_CRITERIOS no .env.');
      }
      else if (resto[0] === 'resultado' && resto[1] && resto[2])
        await hermes.gravarResultado(resto[1], { status: resto[2] }, { ciclo: resto[3] || cfg.zephyr.cycle });
      else console.log(AJUDA);
      break;
    }
    case 'hefesto': {
      if (resto[0] === 'jobs') {
        const jobs = await criarHefesto(cfg).listarJobs();
        console.table(jobs);
        console.log('Use o valor da coluna "job" em JENKINS_JOB.');
        break;
      }
      const r = resto[0] === 'junit'
        ? await criarHefesto(cfg).lerJUnit(resto[1] || cfg.executor.junit)
        : await criarHefesto(cfg).executar(resto[0] || cfg.jenkins.job, params);
      console.table(r.casos.map(c => ({ caso: c.nome, status: c.status, tempo: c.duracao })));
      const falhas = r.casos.filter(c => c.status === 'fail' && c.erro);
      if (falhas.length) {
        console.log('\nMotivo das falhas:');
        for (const c of falhas) console.log(`- ${c.nome}: ${c.erro.split('\n').find(l => l.trim()) .trim().slice(0, 300)}`);
      }
      console.log(`${r.job} #${r.numero ?? '-'}: ${r.resultado ?? 'simulado'}`);
      if (r.relatorioVelho?.length) { console.log(`⚠ JUnit de outra execução: ${r.relatorioVelho.join(', ')}. Não é evidência desta execução.`); process.exitCode = 1; }
      break;
    }
    case 'zeus': {
      if (!resto[0]) throw erroCom('Faltou a story', 'configuracao', 'Ex.: npm run zeus -- PROJ-101');
      const invalidas = resto.filter(s => !ehChaveDeStory(s));
      if (invalidas.length) throw erroCom(`${invalidas.map(s => `"${s.slice(0, 60)}"`).join(', ')} não parece story (ex.: PROJ-101)`, 'configuracao', 'Use a chave do Jira: letras maiúsculas, hífen e número. Nada foi lido nem criado.');
      const tarefas = flags.tarefas ? lerTarefas(flags.tarefas, await lerRegistro(cfg.registro.pasta || 'registro')) : { ate: 'gravar', agentes: null };
      // no terminal, antes de escrever de verdade no Zephyr (na esteira não pergunta: vale o padrão)
      if (!cfg.dryRun && tarefas.ate !== 'cenarios') {
        const oQue = tarefas.ate === 'casos' ? 'criar os casos' : tarefas.ate === 'executar' ? 'criar os casos e rodar o job' : 'criar os casos, rodar o job e gravar no ciclo';
        if (!(await confirmar(cfg, `Vai ${oQue} no projeto ${cfg.jira.project} de verdade (DRY_RUN=false). Continuar?`))) {
          console.log('Cancelado: nada foi criado. Para só simular, use DRY_RUN=true.');
          break;
        }
        if (tarefas.ate !== 'casos') Object.assign(params, await perguntarParametros(cfg, params));
      }
      if (resto.length > 1) {
        // várias stories (ADR 0024): até ZEUS_PARALELO ao mesmo tempo; uma que falha não para as outras
        if (feature) throw erroCom('--feature vale para uma story só', 'configuracao', 'Rode a story da .feature sozinha: npm run zeus -- PROJ-101 --feature caminho.feature');
        const itens = await executarVarias(cfg, resto, { params, camadas, ate: tarefas.ate, agentes: tarefas.agentes });
        for (const i of itens) await gravarSituacao(i.story, i.r, i.erro);
        console.log('\n' + resumoVarias(itens));
        if (itens.some(i => i.erro || i.r.bloqueado || execucaoComFalha(i.r))) process.exitCode = 1;
        break;
      }
      let r;
      try {
        r = await executarFluxo(cfg, resto[0], { params, feature, camadas, ate: tarefas.ate, agentes: tarefas.agentes });
      } catch (e) {
        await gravarSituacao(resto[0], null, e);
        throw e;
      }
      await gravarSituacao(resto[0], r);
      if (r.parcial) console.log(`\n${linhaDoResultado(resto[0], r)}`);
      if (r.aguardandoAprovacao) console.log(`\nTêmis: confira saida/${resto[0]}/revisao-temis.md e aprove com: npm run temis -- aprovar ${resto[0]}`);
      else if (r.revisao && !r.revisao.aprovado) console.log(`\nTêmis: gravação bloqueada. Motivos em saida/${resto[0]}/revisao-temis.md`);
      if (r.bloqueado || execucaoComFalha(r)) process.exitCode = 1; // pipeline vê a falha (UNSTABLE e sem resultado também)
      break;
    }
    case 'escritorio': {
      // um comando deixa tudo de pé (ADR 0026): Héstia (fila), painel e, se configurado, o Argos
      const hestia = criarHestia(cfg, { banco });
      hestia.iniciar();
      let painel = null;
      if (!flags.semPainel) {
        try {
          painel = criarPainel({ banco: cfg.banco.arquivo, arquivo: cfg.eventos.arquivo, porta: Number(process.env.PAINEL_PORTA || 4848), host: process.env.PAINEL_HOST });
          console.log(`Héstia: painel em http://localhost:${await painel.iniciar()}`);
        } catch (e) {
          // o painel é acessório: sem ele, o escritório segue trabalhando
          console.error(`Héstia: sem painel (${e.message}); o escritório segue. ${e.acao || ''}`);
          await painel?.parar().catch(() => {});
          painel = null;
        }
      }
      let parar = false;
      const argosLigado = !flags.semArgos && (cfg.jenkins?.url || cfg.github?.token) && process.env.ESCRITORIO_ARGOS !== 'false';
      const argos = argosLigado ? vigiar(cfg, { parar: () => parar }).catch(e => console.error(`Argos parou: ${resumirErro(e)}`)) : null;
      // Cairós (ADR 0032): stories que caem nas colunas de teste do Jira entram sozinhas na fila
      const quadroLigado = (cfg.quadro.ligado || flags.quadro) && !flags.semQuadro;
      const cairos = quadroLigado ? criarCairos(cfg, { banco, registro: await lerRegistro(cfg.registro.pasta || 'registro') }) : null;
      if (cairos) cairos.vigiar({ parar: () => parar }).catch(e => console.error(`Cairós parou: ${resumirErro(e)}`));
      console.log(`Héstia: peça stories em outro terminal com: npm run pedir -- <STORY> [--tarefas cenarios|casos|executar|tudo]${argos ? ' · Argos vigiando' : ''}${cairos ? ' · Cairós olhando o quadro do Jira' : ''} · Ctrl+C fecha`);
      // Ctrl+C, o fim do serviço (SIGTERM: Docker, tarefa agendada, systemd) ou fechar o terminal: fecha do mesmo jeito
      await new Promise(fim => {
        let fechando = false;
        const fechar = async sinal => {
          if (fechando) return;
          fechando = true;
          console.log(`\nHéstia: fechando o escritório${sinal === 'SIGINT' ? '' : ` (${sinal})`} (esperando até 30 s as stories em andamento; elas retomam no próximo início)…`);
          parar = true;
          await hestia.parar({ esperarMs: 30000 });
          if (painel) await painel.parar();
          await eco.esvaziar(); // avisos em andamento saem antes de fechar
          fim();
        };
        for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, () => fechar(s));
      });
      process.exit(0);
      break;
    }
    case 'cairos': {
      // Cairós (ADR 0032): as colunas de teste do quadro; uma olhada agora; ou vigiar sem o escritório
      if (!banco) throw erroCom('Cairós: sem banco', 'configuracao', 'O Cairós põe as stories na fila do escritório: não use BANCO=off.');
      const cairos = criarCairos(cfg, { banco, registro: await lerRegistro(cfg.registro.pasta || 'registro') });
      const [acao] = resto;
      const c = await cairos.lerColunas();
      if (!acao || acao === 'colunas') {
        console.log(`Cairós · projeto ${cfg.jira.project} · tipos: ${c.tipos.join(', ')}`);
        console.log(`  pronto para teste: ${c.pronto.join(', ') || '— (diga em QUADRO_COLUNAS_PRONTO)'} → ${rotuloTarefas(cairos.tarefas.pronto)}`);
        console.log(`  em teste:          ${c.emTeste.join(', ') || '— (diga em QUADRO_COLUNAS_EM_TESTE)'} → ${rotuloTarefas(cairos.tarefas.emTeste)}`);
        console.log(`  outras colunas:    ${c.outras.join(', ') || '—'}`);
        console.log(cfg.quadro.ligado ? 'Ligado: o npm run escritorio olha o quadro a cada ' + cfg.quadro.intervaloS + ' s.' : 'Desligado: QUADRO_VIGIAR=true no .env (ou npm run escritorio -- --quadro) para o escritório olhar o quadro.');
      } else if (acao === 'agora') {
        const r = await cairos.rodada();
        console.log(`Cairós: ${r.atuais.length} story(ies) nas colunas de teste${r.primeira ? ' (primeira olhada)' : ''}; ${r.novos.filter(n => n.novo).length} nova(s) na fila.`);
        for (const n of r.novos) console.log(`  ${n.novo ? '+' : '='} ${n.story} · "${n.status}" → pedido #${n.pedido}`);
        if (r.novos.some(n => n.novo) && !banco.trava.situacao().aberto) console.log('O escritório está fechado: os pedidos esperam até você rodar npm run escritorio.');
      } else if (acao === 'vigiar') {
        let parar = false;
        process.once('SIGINT', () => { parar = true; });
        await cairos.vigiar({ parar: () => parar });
      } else console.log(AJUDA);
      break;
    }
    case 'talos': {
      // Talos (ADR 0037): só lê o Jenkins (ou os JUnit); escreve só em saida/talos/
      const talos = criarTalos(cfg);
      const [acao, a, b, c] = resto;
      if (acao === 'comparar') {
        const ehArquivo = x => !!x && (/\.xml$/i.test(x) || existsSync(x)); // job em pasta do Jenkins (a/b) não é arquivo
        const r = ehArquivo(a) && ehArquivo(b)
          ? await talos.compararArquivos(a, b)
          : await talos.compararBuilds(/^\d+$/.test(a || '') ? cfg.jenkins.job : a || cfg.jenkins.job, /^\d+$/.test(a || '') ? { de: a, para: b } : { de: b ?? null, para: c ?? null });
        console.log(`\n${linhaDoTalos(r, r)}${r.motivo ? ` · comparado com o ${r.motivo}` : ''}`);
        for (const i of r.regressoes.slice(0, 10)) console.log(`  ✗ ${i.nome}${i.erro ? `: ${i.erro.slice(0, 160)}` : ''}`);
        if (r.regressoes.length > 10) console.log(`  … e mais ${r.regressoes.length - 10}`);
        console.log(`Relatório: ${r.arquivo}`);
        if (r.veredito === 'regressao') process.exitCode = 1;
      } else if (acao === 'base') {
        const job = /^\d+$/.test(a || '') ? cfg.jenkins.job : a;
        const numero = /^\d+$/.test(a || '') ? a : b;
        const r = await talos.marcarBase(job, numero);
        console.log(`Talos: a linha de base do ${job} agora é o build #${r.numero} (${r.resultado || 'sem resultado'}). As próximas comparações usam ele.`);
      } else if (!acao || acao === 'bases') {
        const bases = await talos.lerBases();
        const nomes = Object.keys(bases);
        if (!nomes.length) console.log('Talos: nenhuma linha de base marcada. Sem ela, cada build é comparado com o anterior.\nMarque com: npm run talos -- base <JOB> <BUILD>');
        for (const j of nomes) console.log(`  ${j}: build #${bases[j].numero} (${bases[j].resultado || '—'}) · por ${bases[j].por || '—'} em ${String(bases[j].em).slice(0, 10)}`);
      } else console.log(AJUDA);
      break;
    }
    case 'eco': {
      // Eco (ADR 0031): situação dos canais ou um aviso de teste (envia mesmo com DRY_RUN: é pedido seu)
      const [acao, canal] = resto;
      const av = cfg.avisos;
      if (acao === 'testar') {
        if (!eco.canais.length && !canal) { console.log('Eco: nenhum canal configurado. Veja docs/guias/eco.md (AVISOS_CANAIS e o endereço de cada canal no .env).'); process.exitCode = 1; break; }
        if (canal && !configurado(av, canal)) { console.log(`Eco: o canal ${canal} não está configurado no .env.`); process.exitCode = 1; break; }
        const res = await eco.avisar({ tipo: 'teste', story: null, ts: new Date().toISOString(), nivel: 'ok', titulo: 'Teste do Eco', texto: 'Se você leu isto, os avisos dos agentes de QA chegam aqui.', acao: '' }, { forcar: true, so: canal || null });
        for (const r of res) console.log(`${r.ok ? '✓' : '✗'} ${r.canal}${r.ok ? '' : `: ${r.motivo}`}`);
        if (res.some(r => !r.ok)) process.exitCode = 1;
        break;
      }
      console.log(`Eco · canais ligados: ${eco.canais.length ? eco.canais.join(', ') : 'nenhum'} · avisa: ${eco.eventos.join(', ')} · silêncio: ${av.silencioMin} min${cfg.dryRun && !av.emDryRun ? ' · DRY_RUN: só simula' : ''}`);
      for (const c of CANAIS) {
        const ok = configurado(av, c);
        const onde = c === 'email' ? (ok ? `${av.email.host}:${av.email.porta} → ${av.email.para.join(', ')}` : 'SMTP_HOST, AVISOS_EMAIL_DE e AVISOS_EMAIL_PARA') : ok ? enderecoMascarado(av[c]) : c === 'teams' ? 'TEAMS_WEBHOOK_URL' : 'AVISOS_WEBHOOK_URL';
        console.log(`  ${ok ? (av.canais.includes(c) ? '●' : '○') : '·'} ${c.padEnd(8)} ${ok ? onde : `falta ${onde}`}${ok && !av.canais.includes(c) ? ' (configurado, fora de AVISOS_CANAIS)' : ''}`);
      }
      break;
    }
    case 'pedir': {
      // põe stories na fila do escritório (ADR 0026); também: fila, ver, cancelar, retomar
      const [acao, alvo] = resto;
      if (!acao || acao === 'fila') {
        const lista = banco.fila.listar(30);
        const s = banco.trava.situacao();
        console.log(`Escritório ${s.aberto ? `aberto (${s.dono})` : 'fechado: abra com npm run escritorio'} · ${Object.entries(banco.fila.contagem()).map(([k, v]) => `${v} ${k}`).join(' · ') || 'fila vazia'}`);
        for (const p of lista) console.log(linhaDoPedido(p));
      } else if (acao === 'ver' && alvo) {
        const p = banco.fila.ver(Number(alvo));
        if (!p) throw erroCom(`Pedido #${alvo} não existe`, 'configuracao', 'Veja os pedidos com: npm run pedir -- fila');
        console.log(linhaDoPedido(p));
        for (const c of banco.pontos.listar(p.id)) console.log(`  ponto de controle: ${c.nome} (${c.em.slice(11, 19)})`);
      } else if (acao === 'cancelar' && alvo) {
        console.log(banco.fila.cancelar(Number(alvo)) ? `Pedido #${alvo} cancelado.` : `Pedido #${alvo} não está aguardando (só dá para cancelar antes de começar).`);
      } else if (acao === 'retomar' && alvo) {
        console.log(banco.fila.retomar(Number(alvo)) ? `Pedido #${alvo} de volta na fila: retoma do último ponto de controle.` : `Pedido #${alvo} não está com erro nem cancelado.`);
      } else {
        const reg = await lerRegistro(cfg.registro.pasta || 'registro');
        const t = lerTarefas(flags.tarefas, reg);
        for (const story of resto) {
          if (!ehChaveDeStory(story)) throw erroCom(`"${story}" não parece uma story (ex.: PROJ-101)`, 'configuracao', 'Use: npm run pedir -- PROJ-101 PROJ-102 --tarefas cenarios');
          const { pedido, novo } = banco.fila.enfileirar({ story, tarefas: t.tarefas, opcoes: { ate: t.ate, agentes: t.agentes, params, camadas, feature }, prioridade: flags.prioridade, por: process.env.USERNAME || process.env.USER || null, repetir: flags.repetir });
          if (novo) emitir(cfg, { agente: 'Héstia', tipo: 'pedido', story, pedido: pedido.id, estado: 'aguardando', tarefas: pedido.tarefas });
          console.log(novo ? `⏳ pedido #${pedido.id}: ${story} · ${pedido.tarefas.join(',')}` : `= ${story} já está na fila como #${pedido.id} (${pedido.estado}); use --repetir para pedir de novo`);
        }
        if (!banco.trava.situacao().aberto) console.log('O escritório está fechado: os pedidos rodam quando você abrir com npm run escritorio.');
      }
      break;
    }
    case 'hestia': {
      const s = banco.trava.situacao();
      console.log(`Héstia · escritório ${s.aberto ? `aberto (${s.dono}, sinal há ${Math.round(s.idadeMs / 1000)} s)` : 'fechado'} · ${banco.arquivo}`);
      console.log(`Fila: ${Object.entries(banco.fila.contagem()).map(([k, v]) => `${v} ${k}`).join(' · ') || 'vazia'} · eventos no banco: ${banco.eventos.total().n}`);
      for (const p of banco.fila.listar(10)) console.log(linhaDoPedido(p));
      break;
    }
    case 'argos': {
      let parar = false;
      process.once('SIGINT', () => { parar = true; console.log('\nArgos: encerrando depois desta espera…'); });
      await vigiar(cfg, { uma: resto[0] === 'uma', parar: () => parar });
      break;
    }
    case 'jano': {
      // porteiro dos agentes de fora (ADR 0025): lista, plano por story e teste de um agente sozinho
      const reg = await lerRegistro(cfg.registro.pasta || 'registro');
      for (const a of reg.avisos) console.log(`⚠ ${a}`);
      if (resto[0] === 'plano' && resto[1]) {
        const story = await criarHermes(cfg).lerStory(resto[1]);
        console.log(planoTexto(planoDoRegistro(reg, story), resto[1]));
      } else if (resto[0] === 'testar' && resto[1]) {
        const def = reg.agentes.find(a => a.nome.toLowerCase() === resto[1].toLowerCase());
        if (!def) throw erroCom(`Jano: não há agente ${resto[1]} em ${reg.pasta}/`, 'configuracao', 'Veja os nomes com: npm run jano');
        const story = resto[2] ? await criarHermes(cfg).lerStory(resto[2]) : { key: 'EXEMPLO-1', titulo: 'Story de exemplo', descricao: 'Critérios de aceite:\n- Dado um usuário, quando entrar com e-mail e senha válidos, então acessa a página inicial', labels: [], componentes: [] };
        const r = await chamarAgente(def, montarEntrada(def, def.ponto, { story, dryRun: true }));
        console.log(`${def.nome} · ${r.status} · ${r.resumo} (${r.ms} ms)`);
        for (const i of r.itens) console.log(`  ${i.status}: ${i.nome}${i.detalhe ? ` · ${i.detalhe}` : ''}`);
        if (r.status === 'falha') process.exitCode = 1;
      } else {
        if (!reg.agentes.length) console.log(`Nenhum agente registrado em ${reg.pasta}/. Copie um exemplo de ${reg.pasta}/exemplos/ (guia: docs/guias/jano.md).`);
        for (const a of reg.agentes) console.log(`${a.ligado ? '●' : '○'} ${a.nome} · ${a.papel} · entra na etapa ${PONTOS[a.ponto].etapa}/5 (${a.ponto}) · ${a.comando ? 'comando' : 'URL'}${a.bloqueia ? ' · bloqueia' : ''}${a.quando.labels.length + a.quando.componentes.length + a.quando.palavras.length ? ' · só algumas stories' : ''}`);
      }
      break;
    }
    case 'mnemosine': {
      const m = criarMnemosine(cfg);
      const [acao, ...alvo] = resto;
      if (acao === 'erros') {
        const lista = await m.erros();
        if (!lista.length) console.log('Nenhum erro guardado ainda. Rode o Zeus para a Mnemósine aprender.');
        for (const e of lista.slice(0, 20)) console.log(`${String(e.vezes).padStart(3)}x  ${e.assinatura}  ${e.bugs.length ? `[${e.bugs.join(', ')}] ` : ''}${e.exemplo.slice(0, 110)}\n       casos: ${e.cenarios.join(', ')} · desde ${e.primeira.slice(0, 10)}`);
      } else if (acao === 'buscar' && alvo.length) {
        const { memoria, jira } = await m.buscar(alvo.join(' '));
        console.log(memoria ? `Memória: ${memoria.igual ? 'mesmo erro' : `erro parecido (${Math.round(memoria.semelhanca * 100)}%)`} visto ${memoria.vezes}x desde ${memoria.primeira.slice(0, 10)} em ${memoria.cenarios.join(', ')}${memoria.bugs.length ? ` · bug ${memoria.bugs.join(', ')}` : ''}` : 'Memória: nada parecido.');
        console.log(jira.length ? `Jira (bugs abertos):\n${jira.slice(0, 5).map(b => `  ${b.chave} ${Math.round(b.pontos * 100)}% · ${b.resumo} (${b.status})`).join('\n')}` : 'Jira: nenhum bug aberto parecido.');
      } else if (acao === 'abrir-bugs' && alvo.length) {
        // a pessoa decide: abre os bugs que o Zeus deixou propostos (ADR 0030). Respeita DRY_RUN.
        const story = alvo[0];
        const arq = join('saida', story, 'bugs-propostos.json');
        const propostos = JSON.parse(await readFile(arq, 'utf8').catch(() => '[]'));
        const so = alvo.slice(1);
        const escolhidos = propostos.filter(b => !b.bug && (!so.length || so.includes(b.caso)));
        if (!escolhidos.length) { console.log(propostos.length ? `Nada a abrir: os bugs de ${story} já foram abertos (veja ${arq}).` : `Sem bugs propostos para ${story}. Rode o Zeus com MNEMOSINE_BUGS=propor.`); break; }
        const feitos = await m.abrirBugs(story, escolhidos, { abrir: true });
        const porCaso = new Map(feitos.map(b => [b.caso, b]));
        const todos = propostos.map(b => porCaso.get(b.caso) || b);
        if (!cfg.dryRun) {
          await writeFile(arq, JSON.stringify(todos, null, 2));
          await writeFile(join('saida', story, 'bugs-propostos.md'), bugsMarkdown(story, todos));
        }
        for (const b of feitos) console.log(`${b.bug ? (b.jaExistia ? '=' : '✓') : b.simulado ? '~' : '·'} ${b.caso}: ${b.bug ? `${b.bug}${b.jaExistia ? ' (já existia)' : ''}` : b.simulado ? 'simulado (DRY_RUN)' : b.pulado || 'não aberto'}`);
      } else if (acao === 'ligar' && alvo.length === 2) {
        const ligados = await m.ligar(alvo[0], alvo[1]);
        console.log(ligados.length ? `${alvo[1]} ligado a ${ligados.length} erro(s) de ${alvo[0]}: daqui em diante o mesmo erro vira "conhecida".` : `Nenhum erro guardado para ${alvo[0]}. Use a chave do caso (PROJ-T3) ou a assinatura de "npm run mnemosine -- erros".`);
      } else console.log(AJUDA);
      break;
    }
    case 'iris': {
      if (resto[0] === 'plano') {
        const key = resto[1];
        if (!key) throw erroCom('falta a story', 'configuracao', 'use: npm run iris -- plano <STORY>');
        if (!cfg.camadas.length) { console.log('Uma camada só (EXECUTOR). Para a Íris escolher, declare EXECUTOR_API, EXECUTOR_WEB, EXECUTOR_APP… no .env (docs/guias/iris.md).'); break; }
        const story = await criarHermes(cfg).lerStory(key);
        const texto = await readFile(feature || join('saida', key, `${key}.feature`), 'utf8').catch(() => '');
        const cenarios = texto ? lerFeature(texto, key).cenarios : [];
        const p = criarIris(cfg).planejar(story, cenarios, camadas);
        console.table([...p.escolhidas.map(c => ({ camada: c.nome, roda: 'sim', porque: c.motivos.join(', ') })), ...p.puladas.map(c => ({ camada: c.nome, roda: 'não', porque: c.motivo }))]);
        if (!texto) console.log(`(sem .feature da ${key} ainda: as tags @api/@web/@app entram depois da Atena gerar os cenários)`);
        break;
      }
      const r = JSON.parse(await readFile(join('saida', resto[0] || '', 'relatorio.json'), 'utf8').catch(() => 'null'));
      if (!r) { console.log(`Sem relatório da ${resto[0] || '(story)'}. Rode: npm run zeus -- <STORY>`); break; }
      if (!r.cobertura) { console.log(`A ${r.story} rodou numa camada só (${r.build?.job || 'simulado'}). Para medir API, web e app juntas, declare EXECUTOR_API, EXECUTOR_WEB, EXECUTOR_APP… no .env (docs/guias/iris.md).`); break; }
      if (r.plano) console.log(`Plano (${r.plano.origem}): ${r.plano.escolhidas.map(c => `${c.nome} — ${c.motivos.join(', ')}`).join(' · ')}${r.plano.puladas.length ? ` · fora: ${r.plano.puladas.map(c => c.nome).join(', ')}` : ''}`);
      const c = r.cobertura;
      console.log(`${r.story}: ${c.cobertos}/${c.total} cenário(s) com resultado`);
      console.table(c.camadas.map(x => ({ camada: x.nome, execucao: x.rotulo, ok: x.pass ?? '—', falha: x.fail ?? '—', semCenario: x.semCenario ?? '—', erro: x.erro || '' })));
      if (c.faltando.length) console.log(`Esperadas pelas tags e sem resultado: ${c.faltando.map(f => `${f.chave || f.nome}@${f.camada}`).join(', ')}`);
      if (c.semCobertura.length) console.log(`Sem resultado em nenhuma camada: ${c.semCobertura.map(f => f.chave || f.nome).join(', ')}`);
      break;
    }
    case 'temis': {
      const [acao, alvo] = resto;
      if (acao === 'resolver') {
        const nota = resto.slice(2).join(' ');
        const r = await resolverIncidente(alvo, { nota });
        emitir(cfg, { agente: 'Têmis', tipo: 'incidente_resolvido', story: alvo || null, por: r.por, via: 'manual', msg: `Incidente${alvo ? ` da ${alvo}` : 's'} resolvido${alvo ? '' : 's'} por ${r.por}${nota ? `: ${nota}` : ''}` });
        console.log(`Têmis: incidente${alvo ? ` da ${alvo}` : 's abertos'} marcado${alvo ? '' : 's'} como resolvido${alvo ? '' : 's'} por ${r.por}. A sala de incidente do painel fecha.`);
      } else if (acao === 'incidentes') {
        const historicoMd = join(cfg.temis.pasta || join('saida', 'temis'), 'incidentes.md');
        if (!banco) { console.log(await readFile(historicoMd, 'utf8').catch(() => 'Nenhum incidente escalado.')); break; }
        const abertos = banco.incidentes.abertos();
        console.log(abertos.length ? `Incidentes abertos (${abertos.length}):` : 'Nenhum incidente aberto.');
        for (const i of abertos) console.log(`  #${i.id} ${i.story || '—'} · ${i.etapa ? `etapa ${i.etapa}/5` : 'antes de começar'} · ${i.agente} · ${i.categoria || 'sem categoria'}: ${i.msg}\n     fecha quando ${i.ambiente ? 'qualquer story' : `a ${i.story}`} ${i.etapa ? `passar da etapa ${i.etapa}` : 'começar o fluxo'}, ou: npm run temis -- resolver ${i.story || ''}`);
        console.log(`Histórico de todas as escaladas: ${historicoMd}`);
      } else if (acao === 'aprovar' && alvo) {
        const r = await aprovar(alvo);
        emitir(cfg, { agente: 'Têmis', tipo: 'aprovacao', story: alvo, por: r.por, novos: r.novos, msg: `Aprovado por ${r.por}` });
        console.log(`Têmis: ${alvo} aprovada por ${r.por} (${r.novos} caso(s) novo(s)). Agora rode: npm run zeus -- ${alvo}`);
      } else if (acao === 'revisar' && alvo) {
        console.log(await readFile(join('saida', alvo, 'revisao-temis.md'), 'utf8').catch(() => `Sem revisão da ${alvo}. Rode: npm run zeus -- ${alvo}`));
      } else if (acao === 'relatorio') {
        const dia = alvo || new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        // o arquivo girado (eventos.1.jsonl) entra antes: o dia pode ter começado nele
        const arq = cfg.eventos.arquivo || saidaDoHub('eventos.jsonl');
        const texto = (await readFile(arq.replace(/(\.jsonl)?$/, '.1.jsonl'), 'utf8').catch(() => '')) + (await readFile(arq, 'utf8').catch(() => ''));
        const eventos = texto.split('\n').filter(Boolean).map(l => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
        const r = relatorioDoDia(eventos, dia);
        const pasta = cfg.temis.pasta || join('saida', 'temis');
        await mkdir(pasta, { recursive: true });
        await writeFile(join(pasta, `relatorio-${dia}.md`), r.texto);
        console.log(r.texto + `\nSalvo em ${join(pasta, `relatorio-${dia}.md`)}`);
      } else if (acao === 'conexoes' || acao === 'conexões') {
        // uma tentativa só e sem eventos: é um teste rápido, não um fluxo
        const c = { ...cfg, temis: { ...cfg.temis, tentativas: 1, silenciosa: true, semEventos: true } };
        let ia = null;
        try { ia = criarIA(c); } catch (erro) { ia = { erro }; }
        // o Jenkins só entra no teste quando é ele que roda os testes (EXECUTOR=github ou junit não precisam dele)
        const usaJenkins = cfg.executor?.tipo === 'jenkins' || (cfg.camadas || []).length > 0;
        const linhas = await diagnosticarConexoes(c, { jira: criarClienteJira(c), jenkins: usaJenkins ? criarClienteJenkins(c) : null, github: cfg.github?.token ? criarClienteGitHub(c) : null, ia });
        console.log(conexoesTexto(linhas, cfg.ambiente));
        if (linhas.some(l => !l.ok)) process.exitCode = 1;
      } else console.log(AJUDA);
      break;
    }
    default:
      console.log(AJUDA);
      process.exitCode = 2;
  }
}

let cfgAtual = null;
let ecoAtual = null;
let contexto = { agente: 'Zeus', acao: 'iniciar o comando' };

// qual agente e qual ação, para o erro dizer só o que falhou
function descreverComando(agente, resto, cfg) {
  const chave = resto[0] === 'avaliar' ? resto[1] : resto[0];
  switch (agente) {
    case 'atena': return { agente: 'Atena', story: chave, ref: 1, acao: resto[0] === 'avaliar' ? `avaliar os critérios da ${resto[1] || '?'}` : `gerar os cenários da ${chave || '?'}` };
    // ref: a etapa do fluxo equivalente, só para a orientação saber o que costuma faltar
    case 'hermes': return { agente: 'Hermes', story: resto[1], ref: { story: 1, campos: 1, resultado: 5 }[resto[0]], acao: { story: `ler a story ${resto[1]}`, campos: `listar os campos da ${resto[1]}`, resultado: `gravar o resultado do ${resto[1]}` }[resto[0]] || 'ler o Jira' };
    case 'hefesto': return { agente: 'Hefesto', ref: resto[0] === 'jobs' ? undefined : 4, acao: resto[0] === 'jobs' ? 'listar os jobs do Jenkins' : `executar o job ${resto[0] || cfg.jenkins.job || '(JENKINS_JOB vazio)'}` };
    case 'argos': return { agente: 'Argos', acao: 'vigiar as pipelines' };
    case 'escritorio': return { agente: 'Héstia', acao: 'abrir o escritório' };
    case 'pedir': return { agente: 'Héstia', acao: resto[0] && /^[a-z]/.test(resto[0]) ? `${resto[0]} na fila` : `pedir ${resto.join(', ') || '?'}` };
    case 'hestia': return { agente: 'Héstia', acao: 'mostrar o escritório' };
    case 'talos': return { agente: 'Talos', acao: resto[0] === 'base' ? `marcar a linha de base do ${resto[1] || '?'}` : resto[0] === 'comparar' ? 'comparar duas execuções' : 'ler as linhas de base' };
    case 'cairos': return { agente: 'Cairós', acao: resto[0] === 'agora' ? 'olhar o quadro do Jira' : resto[0] === 'vigiar' ? 'vigiar o quadro do Jira' : 'ler as colunas do quadro' };
    case 'eco': return { agente: 'Eco', acao: resto[0] === 'testar' ? `enviar um aviso de teste${resto[1] ? ` pelo ${resto[1]}` : ''}` : 'mostrar os canais de aviso' };
    case 'jano': return { agente: 'Jano', acao: resto[0] === 'testar' ? `testar o agente ${resto[1] || '?'}` : resto[0] === 'plano' ? `montar o plano da ${resto[1] || '?'}` : 'ler o registro de agentes' };
    case 'mnemosine': return { agente: 'Mnemósine', acao: { buscar: 'buscar o erro na memória e no Jira', ligar: `ligar ${resto[2] || 'o bug'} a ${resto[1] || '?'}`, 'abrir-bugs': `abrir os bugs propostos da ${resto[1] || '?'}` }[resto[0]] || 'ler a memória de erros' };
    case 'iris': return resto[0] === 'plano' ? { agente: 'Íris', acao: `planejar as camadas da ${resto[1] || '?'}` } : { agente: 'Íris', acao: `mostrar a cobertura da ${resto[0] || '?'}` };
    case 'temis': return { agente: 'Têmis', acao: { aprovar: `aprovar a ${resto[1] || '?'}`, relatorio: 'montar o relatório do dia', conexoes: 'testar as conexões' }[resto[0]] || 'supervisionar' };
    default: return { agente: 'Zeus', acao: `executar o fluxo da ${resto[0] || '?'}` };
  }
}

main().catch(e => {
  // uma ou duas linhas: a etapa que falhou, o agente e o que fazer (sem pilha de chamadas)
  const erro = e instanceof ErroEtapa ? e : new ErroEtapa({ n: 0, agente: contexto.agente, acao: contexto.acao }, e);
  // 3ª linha: o que fazer (no Zeus a Têmis já preencheu; nos outros comandos, a mesma regra)
  if (!erro.orientacao) Object.assign(erro, { orientacao: orientar(erro, { cfg: cfgAtual || {}, story: contexto.story, etapa: contexto.ref }).acao });
  console.error(erro.texto);
  if (process.env.DEBUG) console.error(e.cause || e);
  if (cfgAtual && !e.emitido) emitir(cfgAtual, { agente: erro.agente, tipo: 'erro', etapa: erro.etapa || null, acao: erro.orientacao, msg: `${erro.etapa ? `Etapa ${erro.etapa}/5 · ` : ''}${erro.acao}: ${erro.message}` });
  process.exitCode = 1;
});
