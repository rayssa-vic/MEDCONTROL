const pool = require('../config/db');

async function buscarAberto(medicoId, db = pool) {
  const { rows } = await db.query('SELECT id, entrada FROM pontos WHERE medico_id = $1 AND saida IS NULL', [medicoId]);
  return rows[0] || null;
}

async function abrir(medicoId, distancia, db = pool) {
  const { rows } = await db.query('INSERT INTO pontos (medico_id, distancia_entrada) VALUES ($1, $2) RETURNING id, entrada', [medicoId, distancia]);
  return rows[0];
}

async function fechar(id, distancia, db = pool) {
  const { rows } = await db.query('UPDATE pontos SET saida = NOW(), distancia_saida = $2 WHERE id = $1 AND saida IS NULL RETURNING id, saida', [id, distancia]);
  return rows[0] || null;
}

async function fecharAbertoDoMedico(medicoId, db = pool) {
  await db.query('UPDATE pontos SET saida = NOW() WHERE medico_id = $1 AND saida IS NULL', [medicoId]);
}

// Folha de ponto: inclui médicos já removidos (o histórico é mantido)
async function listar({ de, ate }, fuso, db = pool) {
  const { rows } = await db.query(
    `SELECT po.id, u.nome AS medico_nome, m.crm, m.especialidade, po.entrada, po.saida
       FROM pontos po JOIN medicos m ON m.id = po.medico_id JOIN usuarios u ON u.id = m.usuario_id
      WHERE (po.entrada AT TIME ZONE $3)::date BETWEEN $1::date AND $2::date
      ORDER BY po.entrada DESC LIMIT 500`, [de, ate, fuso]);
  return rows;
}

module.exports = { buscarAberto, abrir, fechar, fecharAbertoDoMedico, listar };
