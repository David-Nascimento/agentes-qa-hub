// Pontos de controle (ADR 0026): o que cada etapa de um pedido já produziu.
// Se o escritório cair no meio, o pedido volta para a fila e o Zeus pula o que já foi feito:
// não gera de novo os cenários, não cria caso repetido, não dispara build de novo e não grava resultado duas vezes.
export function criarPontos(db, quando) {
  const q = {
    gravar: db.prepare(`INSERT INTO pontos_de_controle (pedido_id, nome, dados, em) VALUES (?, ?, ?, ?)
      ON CONFLICT (pedido_id, nome) DO UPDATE SET dados = excluded.dados, em = excluded.em`),
    ler: db.prepare(`SELECT dados FROM pontos_de_controle WHERE pedido_id = ? AND nome = ?`),
    todos: db.prepare(`SELECT nome, em FROM pontos_de_controle WHERE pedido_id = ? ORDER BY em`),
    apagar: db.prepare(`DELETE FROM pontos_de_controle WHERE pedido_id = ?`),
  };
  return {
    gravar: (pedido, nome, dados) => q.gravar.run(pedido, nome, JSON.stringify(dados), quando()),
    ler: (pedido, nome) => { const r = q.ler.get(pedido, nome); return r ? JSON.parse(r.dados) : null; },
    listar: pedido => q.todos.all(pedido),
    apagar: pedido => q.apagar.run(pedido),
    // a interface que o Zeus recebe (opcoes.retomada): só ler e gravar, sem saber de banco
    doPedido: pedido => ({ ler: nome => { const r = q.ler.get(pedido, nome); return r ? JSON.parse(r.dados) : null; }, gravar: (nome, dados) => q.gravar.run(pedido, nome, JSON.stringify(dados), quando()) }),
  };
}
