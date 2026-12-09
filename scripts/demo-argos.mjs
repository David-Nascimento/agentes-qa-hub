// Demonstração do Argos acompanhando uma pipeline nova, sem Jenkins de verdade e sem mexer no .env.
//   npm run demo:argos
// Sobe o mock (porta 8098) e o painel (porta 4849), liga o Argos com intervalos curtos e encena:
//   1. o Argos vigia todos os jobs do "Jenkins";
//   2. você cria a pipeline "minha-pipe" e dispara o #1 → job novo + "#1 começou";
//   3. o #1 termina SUCCESS → "terminou";
//   4. o #2 começa e falha num cenário → "falhou" com o motivo.
// Tudo fica em saida/demo/ (apagado a cada execução). Ctrl+C encerra.
import { rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { criarMock } from '../mock/servidor.js';
import { criarPainel } from '../src/painel/servidor.js';
import { carregarConfig } from '../src/core/config.js';
import { vigiar } from '../src/agentes/argos.js';

const PORTA_MOCK = +(process.env.DEMO_PORTA_MOCK || 8098);
const PORTA_PAINEL = +(process.env.DEMO_PORTA_PAINEL || 4849);
const PASTA = join('saida', 'demo');
const ARQUIVO = join(PASTA, 'eventos.jsonl');
const espera = ms => new Promise(ok => setTimeout(ok, ms));
const hora = () => new Date().toLocaleTimeString('pt-BR');
const narrar = t => console.log(`\n\x1b[36m${hora()}  ▶ ${t}\x1b[0m`);

function abrirNavegador(url) {
  if (process.env.DEMO_SEM_NAVEGADOR === 'true') return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch { /* sem navegador: o link fica no terminal */ }
}

await rm(PASTA, { recursive: true, force: true });

// 1. mock com histórico (karate-api-tests, GitHub e Zephyr de exemplo) e painel lendo só os eventos da demonstração
const mock = criarMock({ historico: true });
await new Promise((ok, erro) => mock.servidor.once('error', erro).listen(PORTA_MOCK, '127.0.0.1', ok)).catch(e => {
  console.error(`A porta ${PORTA_MOCK} está ocupada. Rode com DEMO_PORTA_MOCK=8097 (ou feche o que usa a porta).`);
  process.exit(1);
});
const painel = criarPainel({ arquivo: ARQUIVO, porta: PORTA_PAINEL });
const portaPainel = await painel.iniciar().catch(() => {
  console.error(`A porta ${PORTA_PAINEL} está ocupada. Rode com DEMO_PORTA_PAINEL=4850.`);
  process.exit(1);
});
const base = `http://127.0.0.1:${PORTA_MOCK}`;
const urlPainel = `http://localhost:${portaPainel}`;

console.log('Demonstração do Argos (nada real: Jenkins, Jira e Zephyr são o mock; o seu .env não é usado)');
console.log(`Painel: ${urlPainel}   ·   Ctrl+C encerra`);
abrirNavegador(urlPainel);

// 2. o Argos, com a mesma configuração de quem não lista jobs: vigia todos
const cfg = carregarConfig({
  JIRA_URL: base, JIRA_TOKEN: 'demo-jira', JENKINS_URL: base, JENKINS_USER: 'demo', JENKINS_TOKEN: 'demo-jenkins',
  ARGOS_CICLOS: 'PROJ-C1', ARGOS_PASTA: join(PASTA, 'argos'), EVENTOS_ARQUIVO: ARQUIVO,
});
let parar = false;
process.on('SIGINT', () => { parar = true; console.log('\nEncerrando…'); setTimeout(() => process.exit(0), 300); });

await espera(4000); // tempo para o navegador abrir e conectar
narrar('O Argos começa: sem ARGOS_JENKINS_JOBS, ele vigia todos os jobs do Jenkins');
const argos = vigiar(cfg, { parar: () => parar, intervaloMs: 6000, rodandoMs: 3000 });

// 3. o roteiro: uma pipeline nova que passa e depois falha
const estado = () => mock.estado();
const casos = falhar => ['PROJ-T901 Login com sucesso', 'PROJ-T902 Senha inválida', 'PROJ-T903 Conta bloqueada'].map((name, k) => ({
  name, className: 'minha-pipe', duration: 1.2 + k * 0.4,
  status: falhar && k === 2 ? 'FAILED' : 'PASSED',
  errorDetails: falhar && k === 2 ? 'Esperava a conta bloqueada, mas o login foi aceito' : null,
}));
function disparar(numero, falhar) {
  const b = { job: 'minha-pipe', numero, rodando: true, timestamp: Date.now(), duracao: 0, leituras: 9, casos: casos(falhar) };
  estado().builds.push(b);
  return b;
}
function terminar(b, resultado) {
  Object.assign(b, { rodando: false, resultado, duracao: Date.now() - b.timestamp });
}

await espera(9000);
if (!parar) {
  narrar('Você criou a pipeline "minha-pipe" no Jenkins e disparou o #1');
  const b1 = disparar(1, false);
  await espera(16000);
  narrar('O #1 terminou no Jenkins (SUCCESS)');
  terminar(b1, 'SUCCESS');
  await espera(9000);
  narrar('Você disparou o #2');
  const b2 = disparar(2, true);
  await espera(14000);
  narrar('O #2 terminou com um cenário falhando (UNSTABLE)');
  terminar(b2, 'UNSTABLE');
  await espera(9000);
  narrar(`Fim do roteiro. Resumo do Argos em ${join(PASTA, 'argos', 'resumo.md')}. O painel segue aberto; Ctrl+C encerra.`);
}
await argos.catch(e => console.error(e.message));
