// Ares (exemplo de agente registrado, ADR 0025): confere se os cenários de uma story sensível
// cobrem os casos de segurança mais comuns. Lê JSON no stdin e escreve JSON no stdout.
// Qualquer linguagem serve: o contrato é só esse (veja docs/guias/jano.md).
let texto = '';
for await (const parte of process.stdin) texto += parte;
const entrada = JSON.parse(texto || '{}');
const sem = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const tudo = sem((entrada.cenarios || []).map(c => `${c.titulo} ${(c.passos || []).join(' ')}`).join(' '));

const checagens = [
  { nome: 'credencial inválida', sinais: ['senha errada', 'senha invalida', 'credencial invalida', 'senha incorreta', 'token invalido'] },
  { nome: 'bloqueio depois de várias tentativas', sinais: ['bloque', 'tentativas'] },
  { nome: 'acesso sem login ou sem permissão', sinais: ['sem permiss', 'nao autorizado', 'sem login', 'nao autenticado', '403', '401'] },
  { nome: 'mensagem de erro sem dado sensível', sinais: ['nao revela', 'mensagem generica', 'sem expor', 'nao informa se'] },
];
const itens = checagens.map(c => {
  const coberto = c.sinais.some(s => tudo.includes(s));
  return { nome: c.nome, status: coberto ? 'ok' : 'alerta', detalhe: coberto ? 'há cenário' : 'nenhum cenário cobre' };
});
const faltam = itens.filter(i => i.status !== 'ok').length;
console.log(JSON.stringify({
  status: faltam ? 'alerta' : 'ok',
  resumo: faltam ? `${faltam} de ${itens.length} cenários de segurança faltando` : 'cenários de segurança cobertos',
  itens,
}));
