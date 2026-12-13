#!/usr/bin/env node
// Varredura de segredos sem dependências. Roda em `npm run check` e no CI, antes de qualquer merge.
// Procura chaves de API conhecidas, chaves privadas e .env versionado. Valores fictícios dos testes ficam de fora.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const PADROES = [
  ['Chave do Google/Gemini', /AIza[0-9A-Za-z_-]{35}/],
  ['Chave da Anthropic', /sk-ant-[0-9A-Za-z_-]{20,}/],
  ['Chave da OpenAI', /sk-(?:proj-)?[0-9A-Za-z]{32,}/],
  ['Token do GitHub', /gh[pousr]_[0-9A-Za-z]{36,}/],
  ['Token do Slack', /xox[abprs]-[0-9A-Za-z-]{10,}/],
  ['Chave AWS', /AKIA[0-9A-Z]{16}/],
  ['Chave privada', /-----BEGIN (?:RSA |EC |OPENSSH |PGP )?PRIVATE KEY-----/],
  ['Token do Jenkins (API token)', /\b11[0-9a-f]{32}\b/],
  ['Valor de segredo no código', /\b(?:JIRA|JENKINS|IA)_(?:TOKEN|API_KEY)\s*=\s*['"]?(?!token-do-mock|chave-do-mock|<|\$\{|\s*$)[A-Za-z0-9_\-.]{12,}/],
  ['Senha de SMTP no código', /\bSMTP_SENHA\s*=\s*['"]?(?!<|\$\{|\s*$)\S{6,}/],
  ['Webhook com segredo no código', /https:\/\/[a-z0-9.-]*(?:webhook\.office\.com|logic\.azure\.com|hooks\.slack\.com)\/[^\s'"`)]{20,}/i],
];

// Arquivos versionados e os novos que ainda vão ser (o que o .gitignore não barra): o segredo é pego antes do
// commit. Arquivo movido ou apagado e ainda não commitado fica de fora. Sem git (ex.: container da esteira),
// percorre a pasta ignorando o que nunca vai para o Git.
function listar() {
  try {
    return execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      .split('\0').filter(f => f && existsSync(f));
  } catch {
    const fora = /(^|\/)(\.git|node_modules|saida)(\/|$)|(^|\/)\.env$/;
    return readdirSync('.', { recursive: true, withFileTypes: true })
      .filter(e => e.isFile())
      .map(e => relative('.', join(e.parentPath ?? e.path, e.name)).split(sep).join('/'))
      .filter(f => !fora.test(f));
  }
}
const arquivos = listar();
const achados = [];
for (const f of arquivos) {
  if (/(^|\/)\.env(\.|$)/.test(f) && !f.endsWith('.example')) achados.push(`${f}: arquivo .env versionado`);
  if (/\.(png|jpe?g|gif|pdf|zip|ico)$/i.test(f) || f === 'scripts/verificar-segredos.mjs') continue;
  const linhas = readFileSync(f, 'utf8').split('\n');
  linhas.forEach((l, i) => {
    for (const [nome, re] of PADROES) if (re.test(l)) achados.push(`${f}:${i + 1}: ${nome}`);
  });
}

if (achados.length) {
  console.error(`Possíveis segredos encontrados (${achados.length}):\n- ${achados.join('\n- ')}`);
  console.error('\nRemova o valor, use o .env (fora do Git) e troque a credencial se ela já foi publicada.');
  process.exit(1);
}
console.log(`Varredura de segredos: ${arquivos.length} arquivos, nada encontrado.`);
