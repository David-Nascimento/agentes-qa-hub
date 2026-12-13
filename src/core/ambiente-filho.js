// Ambiente mínimo dos processos filhos (ADR 0036): o comando de um agente do Jano e o executor local do Hefesto.
// O filho recebe só o que o sistema operacional precisa para rodar um programa, mais os nomes que o .env ou o
// registro declaram. As credenciais do próprio projeto (Jira, Jenkins, GitHub, IA, e-mail, webhooks) nunca passam,
// nem quando alguém as declara: o token do Jira não é assunto de um script de terceiros nem da suíte de testes.

// o mínimo para achar programas, escrever em pasta temporária, falar com a rede (proxy) e mostrar texto
export const DO_SISTEMA = [
  'PATH', 'PATHEXT', 'SYSTEMROOT', 'SYSTEMDRIVE', 'WINDIR', 'COMSPEC', 'OS',
  'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS',
  'PROGRAMFILES', 'PROGRAMFILES(X86)', 'PROGRAMW6432', 'COMMONPROGRAMFILES', 'COMMONPROGRAMFILES(X86)', 'PROGRAMDATA',
  'APPDATA', 'LOCALAPPDATA', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'HOME',
  'TEMP', 'TMP', 'TMPDIR', 'XDG_RUNTIME_DIR', 'XDG_CONFIG_HOME', 'XDG_CACHE_HOME', 'XDG_DATA_HOME',
  'USER', 'USERNAME', 'LOGNAME', 'SHELL', 'TERM', 'COLORTERM', 'NO_COLOR', 'FORCE_COLOR', 'CI',
  'LANG', 'LANGUAGE', 'LC_ALL', 'LC_CTYPE', 'LC_MESSAGES', 'TZ',
  'HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'NODE_EXTRA_CA_CERTS', 'SSL_CERT_FILE', 'SSL_CERT_DIR',
  'JAVA_HOME', 'DISPLAY', 'WAYLAND_DISPLAY',
];

// credenciais do projeto: ficam no processo dos agentes e nunca descem para um filho
export const CREDENCIAIS_DO_PROJETO = [
  'JIRA_USER', 'JIRA_TOKEN', 'ZEPHYR_TOKEN', 'JENKINS_USER', 'JENKINS_TOKEN', 'GITHUB_TOKEN', 'IA_API_KEY',
  'SMTP_SENHA', 'TEAMS_WEBHOOK_URL', 'AVISOS_WEBHOOK_URL',
];

const maiusculo = n => String(n).toUpperCase();
export const ehCredencialDoProjeto = nome => CREDENCIAIS_DO_PROJETO.includes(maiusculo(nome));

// "BASE_URL, CYPRESS_*" → ['BASE_URL', 'CYPRESS_*']: nome de variável, ou prefixo terminado em *
export function lerNomesDeVariaveis(texto) {
  const nomes = String(texto || '').split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
  const invalidos = nomes.filter(n => !/^[A-Za-z_][A-Za-z0-9_]*\*?$/.test(n));
  return { nomes: nomes.filter(n => !invalidos.includes(n)), invalidos };
}

// monta o env do filho a partir de "origem" (process.env). No Windows o nome da variável não diferencia
// maiúsculas (Path, PATH), então a comparação é sempre em maiúsculas, e o nome original é mantido.
export function ambienteDoFilho({ origem = process.env, extras = [] } = {}) {
  const exatos = new Set([...DO_SISTEMA, ...extras.filter(n => !n.endsWith('*'))].map(maiusculo));
  const prefixos = extras.filter(n => n.endsWith('*')).map(n => maiusculo(n.slice(0, -1))).filter(Boolean);
  const env = {};
  for (const [nome, valor] of Object.entries(origem || {})) {
    if (valor == null) continue;
    const N = maiusculo(nome);
    if (ehCredencialDoProjeto(N)) continue;
    if (exatos.has(N) || prefixos.some(p => N.startsWith(p))) env[nome] = valor;
  }
  return env;
}
