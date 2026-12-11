// Barramento de eventos (ADR 0026): cada evento dos agentes vira uma linha da tabela eventos.
// O painel lê daqui (por id, em ordem) e vários processos podem escrever ao mesmo tempo.
export function criarEventos(db) {
  const q = {
    gravar: db.prepare(`INSERT INTO eventos (ts, story, agente, tipo, dados) VALUES (?, ?, ?, ?, ?)`),
    desde: db.prepare(`SELECT id, dados FROM eventos WHERE id > ? ORDER BY id LIMIT ?`),
    ultimos: db.prepare(`SELECT id, dados FROM (SELECT id, dados FROM eventos ORDER BY id DESC LIMIT ?) ORDER BY id`),
    limpar: db.prepare(`DELETE FROM eventos WHERE ts < ?`),
    total: db.prepare(`SELECT COUNT(*) n, MAX(id) ultimo FROM eventos`),
  };
  return {
    gravar: e => Number(q.gravar.run(e.ts || new Date().toISOString(), e.story || null, e.agente || null, e.tipo || 'log', JSON.stringify(e)).lastInsertRowid),
    // devolve as linhas JSON (como o painel recebe) e o id do último
    desde: (id, limite = 500) => { const r = q.desde.all(id, limite); return { linhas: r.map(x => x.dados), ultimo: r.length ? r.at(-1).id : id }; },
    ultimos: (n = 2000) => { const r = q.ultimos.all(n); return { linhas: r.map(x => x.dados), ultimo: r.length ? r.at(-1).id : 0 }; },
    // guarda só os últimos dias (padrão 30): o banco não cresce para sempre
    limparAntigos: (dias = 30, agora = Date.now()) => q.limpar.run(new Date(agora - dias * 86400000).toISOString()).changes,
    total: () => q.total.get(),
  };
}
