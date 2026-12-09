// Erro resumido por etapa: o QA vê em uma ou duas linhas QUAL etapa falhou, QUAL agente e o que fazer.
// Só a etapa que falhou aparece; as que deram certo já ficaram no log.

const DICAS = {
  400: 'pedido recusado: confira os dados enviados (campos obrigatórios do Zephyr?)',
  401: 'login recusado: confira o usuário e o token no .env',
  403: 'sem permissão para esta ação: confira o perfil do token',
  404: 'não encontrado: confira a chave, o job ou a URL',
  409: 'conflito: o item já existe ou mudou no meio do caminho',
  429: 'muitas requisições: espere um pouco e tente de novo',
};

// detalhe útil que o servidor mandou ("Issue PROJ-999 não existe"), sem o caminho da requisição
function detalheDoCorpo(msg) {
  const corpo = (msg.match(/HTTP \d+ em [A-Z]+ \S+\s*(.*)$/) || [])[1] || '';
  if (!corpo) return '';
  try {
    const j = JSON.parse(corpo);
    return String(j.errorMessages?.[0] || j.message || Object.values(j.errors || {})[0] || '').trim();
  } catch {
    return corpo.trim();
  }
}

export function resumirErro(e) {
  const msg = String(e?.message || e || 'erro desconhecido').split('\n')[0].trim();
  const status = e?.status;
  if (status && (DICAS[status] || status >= 500)) {
    const sistema = (msg.match(/^([\wÀ-ú]+):/) || [])[1];
    const dica = DICAS[status] || 'o servidor respondeu com erro: tente de novo em instantes';
    const detalhe = detalheDoCorpo(msg).slice(0, 120);
    return `${sistema ? `${sistema}: ` : ''}${dica} (HTTP ${status})${detalhe ? ` · ${detalhe}` : ''}`;
  }
  return msg.length > 240 ? `${msg.slice(0, 237)}…` : msg;
}

export class ErroEtapa extends Error {
  constructor({ n, total = 5, agente, acao }, causa) {
    const resumo = resumirErro(causa);
    super(resumo);
    this.name = 'ErroEtapa';
    this.etapa = n;
    this.total = total;
    this.agente = agente;
    this.acao = acao;
    this.status = causa?.status;
    this.cause = causa;
  }

  // duas linhas para o terminal
  get texto() {
    const onde = this.etapa ? `Etapa ${this.etapa}/${this.total} · ${this.agente} · ${this.acao}` : `${this.agente} · ${this.acao}`;
    return `✗ ${onde}\n  ${this.message}`;
  }
}
