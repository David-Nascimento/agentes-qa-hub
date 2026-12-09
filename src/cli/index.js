#!/usr/bin/env node
// Ponto de entrada: npm run <agente> -- <argumentos>
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { carregarConfig } from '../core/config.js';
import { emitir } from '../core/eventos.js';
import {
  avaliarCriterios,
  criteriosDaStory,
  gerarCenarios,
  gerarCenariosComIA,
  montarFeature,
  montarStoryJson,
  relatorioAvaliacao,
} from '../agentes/atena/index.js';
import { criarIA } from '../integracoes/ia.js';
import { logger } from '../core/log.js';
import { criarHermes } from '../agentes/hermes.js';
import { criarHefesto } from '../agentes/hefesto.js';
import { executarFluxo } from '../agentes/zeus.js';
import { vigiar } from '../agentes/argos.js';

const AJUDA = `
Uso:
  npm run atena   -- <STORY>                 gera os cenários da story (não cria nada no Jira)
  npm run atena   -- avaliar <STORY>         avalia a qualidade dos critérios de aceite
  npm run hermes  -- story <STORY>           lê a story no Jira
  npm run hermes  -- campos <STORY>          lista os campos da story (acha o id do campo de critérios)
  npm run hermes  -- resultado <CASO> <pass|fail|blocked> [ciclo]
  npm run hefesto -- [JOB] [--param CHAVE=VALOR ...]
  npm run hefesto -- jobs                    lista os jobs do Jenkins (nome para o JENKINS_JOB)
  npm run zeus    -- <STORY> [--param CHAVE=VALOR ...]   fluxo completo
  npm run zeus    -- <STORY> --feature <arquivo>        executa o .feature revisado (não gera de novo)
  npm run argos                              agente fixo: vigia Jenkins, GitHub Actions e Zephyr (só leitura)
  npm run argos   -- uma                     uma rodada só (para agendador do sistema ou CI)

Exemplo com o mock:  npm run mock   (em outro terminal)  →  npm run zeus -- PROJ-101
`;

function separar(args) {
  const params = {};
  const resto = [];
  let feature = null;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--feature' && args[i + 1]) {
      feature = args[++i];
    } else if (args[i] === '--param' && args[i + 1]?.includes('=')) {
      const [k, ...v] = args[++i].split('=');
      params[k] = v.join('=');
    } else resto.push(args[i]);
  }
  return { params, resto, feature };
}

async function main() {
  const [agente, ...args] = process.argv.slice(2);
  const { params, resto, feature } = separar(args);
  if (!agente || ['-h', '--help', 'ajuda'].includes(agente)) return console.log(AJUDA);
  const cfg = carregarConfig();
  if (process.env.EVENTOS !== 'off' && !cfg.eventos.arquivo) cfg.eventos.arquivo = join('saida', 'eventos.jsonl');
  cfgAtual = cfg;

  switch (agente) {
    case 'atena': {
      const avaliarSo = resto[0] === 'avaliar';
      const chave = avaliarSo ? resto[1] : resto[0];
      if (!chave) throw new Error('Informe a story. Ex.: npm run atena -- PROJ-101');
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
      const gerado = ia ? await gerarCenariosComIA(story, ia, { max: cfg.ia.max, log: logger('Atena', cfg) }) : gerarCenarios(story);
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
      const r = await criarHefesto(cfg).executar(resto[0] || cfg.jenkins.job, params);
      console.table(r.casos.map(c => ({ caso: c.nome, status: c.status, tempo: c.duracao })));
      const falhas = r.casos.filter(c => c.status === 'fail' && c.erro);
      if (falhas.length) {
        console.log('\nMotivo das falhas:');
        for (const c of falhas) console.log(`- ${c.nome}: ${c.erro.split('\n').find(l => l.trim()) .trim().slice(0, 300)}`);
      }
      console.log(`${r.job} #${r.numero ?? '-'}: ${r.resultado ?? 'simulado'}`);
      break;
    }
    case 'zeus': {
      if (!resto[0]) throw new Error('Informe a story. Ex.: npm run zeus -- PROJ-101');
      const r = await executarFluxo(cfg, resto[0], { params, feature });
      if (r.bloqueado || r.totais.fail > 0) process.exitCode = 1; // pipeline vê a falha
      break;
    }
    case 'argos': {
      let parar = false;
      process.once('SIGINT', () => { parar = true; console.log('\nArgos: encerrando depois desta espera…'); });
      await vigiar(cfg, { uma: resto[0] === 'uma', parar: () => parar });
      break;
    }
    default:
      console.log(AJUDA);
      process.exitCode = 2;
  }
}

let cfgAtual = null;

main().catch(e => {
  console.error('Erro:', e.message);
  if (cfgAtual) emitir(cfgAtual, { agente: process.argv[2] === 'argos' ? 'Argos' : 'Zeus', tipo: 'erro', msg: e.message });
  process.exitCode = 1;
});
