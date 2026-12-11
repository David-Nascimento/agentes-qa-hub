// Fila de pedidos (ADR 0026). Um pedido = uma story + as tarefas que se quer dela.
// estados: aguardando → rodando → feito | erro; aguardando → cancelado; erro/cancelado → aguardando (retomar)
import { emTransacao } from './transacao.js';

const linha = r => r && ({ ...r, opcoes: JSON.parse(r.opcoes || '{}'), tarefas: r.tarefas.split(',') });

export function criarFila(db, quando) {
  const q = {
    inserir: db.prepare(`INSERT INTO pedidos (story, tarefas, opcoes, prioridade, por, criado_em) VALUES (?, ?, ?, ?, ?, ?) RETURNING *`),
    igual: db.prepare(`SELECT * FROM pedidos WHERE story = ? AND tarefas = ? AND estado IN ('aguardando', 'rodando') ORDER BY id LIMIT 1`),
    // pega o próximo da fila sem pegar uma story que já está rodando (a mesma story não roda duas vezes ao mesmo tempo)
    pegar: db.prepare(`UPDATE pedidos SET estado = 'rodando', iniciado_em = ?, trabalhador = ?, tentativas = tentativas + 1, erro = NULL
      WHERE id = (SELECT id FROM pedidos WHERE estado = 'aguardando' AND story NOT IN (SELECT story FROM pedidos WHERE estado = 'rodando')
                  ORDER BY prioridade DESC, id LIMIT 1)
      RETURNING *`),
    concluir: db.prepare(`UPDATE pedidos SET estado = 'feito', terminado_em = ?, resumo = ? WHERE id = ? AND estado = 'rodando'`),
    falhar: db.prepare(`UPDATE pedidos SET estado = 'erro', terminado_em = ?, erro = ? WHERE id = ? AND estado = 'rodando'`),
    cancelar: db.prepare(`UPDATE pedidos SET estado = 'cancelado', terminado_em = ? WHERE id = ? AND estado = 'aguardando'`),
    retomar: db.prepare(`UPDATE pedidos SET estado = 'aguardando', terminado_em = NULL WHERE id = ? AND estado IN ('erro', 'cancelado')`),
    orfaos: db.prepare(`UPDATE pedidos SET estado = 'aguardando', trabalhador = NULL WHERE estado = 'rodando' RETURNING id, story`),
    um: db.prepare(`SELECT * FROM pedidos WHERE id = ?`),
    lista: db.prepare(`SELECT * FROM pedidos ORDER BY CASE estado WHEN 'rodando' THEN 0 WHEN 'aguardando' THEN 1 ELSE 2 END, prioridade DESC, id DESC LIMIT ?`),
    contagem: db.prepare(`SELECT estado, COUNT(*) n FROM pedidos GROUP BY estado`),
  };
  return {
    // um pedido igual (mesma story e tarefas) ainda na fila ou rodando não é repetido
    enfileirar({ story, tarefas = ['tudo'], opcoes = {}, prioridade = 0, por = null, repetir = false }) {
      const t = [...new Set(tarefas)].join(',');
      return emTransacao(db, () => {
        const ja = repetir ? null : q.igual.get(story, t);
        if (ja) return { pedido: linha(ja), novo: false };
        return { pedido: linha(q.inserir.get(story, t, JSON.stringify(opcoes), prioridade, por, quando())), novo: true };
      });
    },
    pegar: trabalhador => linha(emTransacao(db, () => q.pegar.get(quando(), trabalhador))),
    concluir: (id, resumo) => q.concluir.run(quando(), String(resumo || '').slice(0, 500), id).changes === 1,
    falhar: (id, erro) => q.falhar.run(quando(), String(erro || 'erro').slice(0, 500), id).changes === 1,
    cancelar: id => q.cancelar.run(quando(), id).changes === 1,
    retomar: id => q.retomar.run(id).changes === 1,
    // pedidos que ficaram "rodando" quando o escritório caiu voltam para a fila (e retomam do ponto de controle)
    recuperarOrfaos: () => q.orfaos.all(),
    ver: id => linha(q.um.get(id)),
    listar: (limite = 30) => q.lista.all(limite).map(linha),
    contagem: () => Object.fromEntries(q.contagem.all().map(r => [r.estado, r.n])),
  };
}
