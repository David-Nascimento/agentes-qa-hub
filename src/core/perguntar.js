// Perguntas sim/não no terminal (npm run zeus): antes de criar casos no Zephyr de verdade e para os
// parâmetros do job listados em JENKINS_PERGUNTAR. Só com terminal interativo e fora de esteira (Jenkins,
// GitHub Actions, escritório): lá não há quem responda, e vale o padrão. PERGUNTAR=false desliga.
import { createInterface } from 'node:readline/promises';

const NA_ESTEIRA = ['CI', 'BUILD_NUMBER', 'JENKINS_HOME', 'GITHUB_ACTIONS'];

export function podePerguntar(cfg, { entrada = process.stdin, saida = process.stdout, env = process.env } = {}) {
  return cfg?.perguntar !== false && !!entrada.isTTY && !!saida.isTTY && !NA_ESTEIRA.some(v => env[v]);
}

// Puro: "s", "sim", "y", "yes" → true; "n", "não", "nao", "no" → false; vazio ou outra coisa → o padrão
export function respostaSimNao(texto, padrao) {
  const t = String(texto ?? '').trim().toLowerCase();
  if (/^(s|sim|y|yes)$/.test(t)) return true;
  if (/^(n|n[ãa]o|no)$/.test(t)) return false;
  return padrao;
}

export async function confirmar(cfg, pergunta, { padrao = true, ...io } = {}) {
  if (!podePerguntar(cfg, io)) return padrao;
  const rl = createInterface({ input: io.entrada || process.stdin, output: io.saida || process.stdout });
  try {
    return respostaSimNao(await rl.question(`${pergunta} ${padrao ? '(S/n)' : '(s/N)'} `), padrao);
  } finally {
    rl.close();
  }
}

// JENKINS_PERGUNTAR=SalvarEvidencias: pergunta cada parâmetro que o --param não trouxe e devolve true/false.
// Sem terminal: não pergunta e o job usa o valor padrão dele.
export async function perguntarParametros(cfg, params = {}, io = {}) {
  const extras = {};
  for (const nome of cfg?.jenkins?.perguntar || []) {
    if (nome in params || !podePerguntar(cfg, io)) continue;
    extras[nome] = String(await confirmar(cfg, `Parâmetro ${nome} do job: ligar (true)?`, { padrao: false, ...io }));
  }
  return extras;
}
