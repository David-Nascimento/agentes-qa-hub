// Incidentes (ADR 0028): quem abre e quem resolve é a Têmis, no back. Aqui só se guarda e se busca.
// O painel lê os eventos incidente_aberto e incidente_resolvido e mostra a sala; não decide nada.
const linha = r => r && {
  id: r.id, story: r.story, etapa: r.etapa, agente: r.agente, categoria: r.categoria || '',
  ambiente: !!r.ambiente, job: r.job, msg: r.msg || '', acao: r.acao || '', abertoEm: r.aberto_em,
  resolvidoEm: r.resolvido_em, via: r.via, por: r.por,
};

export function criarIncidentes(db, quando) {
  const q = {
    abrir: db.prepare(`INSERT INTO incidentes (story, etapa, agente, categoria, ambiente, job, msg, acao, aberto_em)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`),
    abertos: db.prepare(`SELECT * FROM incidentes WHERE resolvido_em IS NULL ORDER BY id`),
    fechar: db.prepare(`UPDATE incidentes SET resolvido_em = ?, via = ?, por = ? WHERE id = ? AND resolvido_em IS NULL`),
    orientar: db.prepare(`UPDATE incidentes SET acao = ?, categoria = ?, ambiente = ? WHERE id = ?`),
    ver: db.prepare(`SELECT * FROM incidentes WHERE id = ?`),
    recentes: db.prepare(`SELECT * FROM incidentes ORDER BY id DESC LIMIT ?`),
  };
  return {
    abrir: i => linha(q.abrir.get(i.story ?? null, i.etapa ?? null, i.agente || 'Zeus', i.categoria || '', i.ambiente ? 1 : 0, i.job ?? null, i.msg || '', i.acao || '', i.em || quando())),
    abertos: () => q.abertos.all().map(linha),
    // devolve só os que estavam abertos (outro processo pode ter fechado antes)
    fechar: (ids, via, por = null) => ids.filter(id => q.fechar.run(quando(), via, por, id).changes > 0),
    orientar: ({ id, acao, categoria, ambiente }) => q.orientar.run(acao || '', categoria || '', ambiente ? 1 : 0, id),
    ver: id => linha(q.ver.get(id)),
    recentes: (n = 20) => q.recentes.all(n).map(linha),
  };
}
