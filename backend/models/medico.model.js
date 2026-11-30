const pool = require('../config/db');

async function listarAtivos(db = pool) {
  const { rows } = await db.query(
    `SELECT m.id, u.nome, m.crm, m.especialidade, m.criado_em,
            EXISTS (SELECT 1 FROM biometria_medicos b WHERE b.medico_id = m.id) AS tem_biometria,
            po.entrada AS ponto_desde
       FROM medicos m
       JOIN usuarios u ON u.id = m.usuario_id
       LEFT JOIN pontos po ON po.medico_id = m.id AND po.saida IS NULL
      WHERE u.ativo = TRUE ORDER BY u.nome`);
  return rows;
}

// Lista pública da tela de login: só id, nome e especialidade
async function listarParaLogin(db = pool) {
  const { rows } = await db.query(
    `SELECT m.id, u.nome, m.especialidade FROM medicos m
       JOIN usuarios u ON u.id = m.usuario_id WHERE u.ativo = TRUE ORDER BY u.nome`);
  return rows;
}

async function buscarPorId(id, db = pool) {
  const { rows } = await db.query(
    `SELECT m.id, m.usuario_id, m.crm, m.especialidade, u.nome, u.ativo
       FROM medicos m JOIN usuarios u ON u.id = m.usuario_id WHERE m.id = $1`, [id]);
  return rows[0] || null;
}

async function buscarPorCrm(crm, db = pool) {
  const { rows } = await db.query(
    `SELECT m.id, m.usuario_id, u.ativo FROM medicos m
       JOIN usuarios u ON u.id = m.usuario_id WHERE m.crm = $1`, [crm]);
  return rows[0] || null;
}

async function criar({ usuarioId, crm, especialidade }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO medicos (usuario_id, crm, especialidade, consentimento_biometrico, consentimento_em)
     VALUES ($1, $2, $3, TRUE, NOW()) RETURNING id`, [usuarioId, crm, especialidade]);
  return rows[0];
}

async function atualizarAoReativar(id, especialidade, db = pool) {
  await db.query(
    `UPDATE medicos SET especialidade = $2, consentimento_biometrico = TRUE, consentimento_em = NOW() WHERE id = $1`,
    [id, especialidade]);
}

async function substituirBiometria(medicoId, descritor, db = pool) {
  await db.query('DELETE FROM biometria_medicos WHERE medico_id = $1', [medicoId]);
  await db.query('INSERT INTO biometria_medicos (medico_id, descritor) VALUES ($1, $2)', [medicoId, descritor]);
}

async function apagarBiometria(medicoId, db = pool) {
  await db.query('DELETE FROM biometria_medicos WHERE medico_id = $1', [medicoId]);
}

async function descritores(medicoId, db = pool) {
  const { rows } = await db.query('SELECT descritor FROM biometria_medicos WHERE medico_id = $1', [medicoId]);
  return rows.map((r) => r.descritor);
}

module.exports = {
  listarAtivos, listarParaLogin, buscarPorId, buscarPorCrm, criar,
  atualizarAoReativar, substituirBiometria, apagarBiometria, descritores,
};
