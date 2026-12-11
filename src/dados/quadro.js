// Quadro (ADR 0032): em que coluna o Cairós viu cada story da última vez. Só guarda e busca.
export function criarQuadro(db, quando) {
  const q = {
    todos: db.prepare(`SELECT story, coluna, status, visto_em FROM quadro ORDER BY story`),
    gravar: db.prepare(`INSERT INTO quadro (story, coluna, status, visto_em) VALUES (?, ?, ?, ?)
      ON CONFLICT (story) DO UPDATE SET coluna = excluded.coluna, status = excluded.status, visto_em = excluded.visto_em`),
    tirar: db.prepare(`DELETE FROM quadro WHERE story = ?`),
    iniciado: db.prepare(`SELECT valor FROM escritorio WHERE chave = 'quadro_iniciado'`),
    marcar: db.prepare(`INSERT INTO escritorio (chave, valor, em) VALUES ('quadro_iniciado', '1', ?) ON CONFLICT (chave) DO NOTHING`),
  };
  return {
    memoria: () => new Map(q.todos.all().map(r => [r.story, { coluna: r.coluna, status: r.status, vistoEm: r.visto_em }])),
    gravar: (story, coluna, status) => q.gravar.run(story, coluna, status, quando()),
    tirar: story => q.tirar.run(story),
    iniciado: () => !!q.iniciado.get(),
    marcarIniciado: () => q.marcar.run(quando()),
  };
}
