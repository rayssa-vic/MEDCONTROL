const pool = require('../config/db');

// Registra "quem fez o quê". Nunca derruba a ação principal: se falhar, só avisa no log.
async function registrar(usuarioId, acao, detalhes = null, db = pool) {
  try {
    await db.query('INSERT INTO auditoria (usuario_id, acao, detalhes) VALUES ($1, $2, $3)',
      [usuarioId, acao, detalhes ? JSON.stringify(detalhes) : null]);
  } catch (err) {
    console.error('[auditoria] falha ao registrar:', err.message);
  }
}

module.exports = { registrar };
