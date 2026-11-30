const pool = require('../config/db');

async function buscarPorLogin(login, perfis, db = pool) {
  const { rows } = await db.query(
    `SELECT id, nome, login, senha_hash, perfil FROM usuarios
      WHERE login = $1 AND perfil = ANY($2::perfil_usuario[]) AND ativo = TRUE`, [login, perfis]);
  return rows[0] || null;
}

async function buscarPorMedicoId(medicoId, db = pool) {
  const { rows } = await db.query(
    `SELECT u.id, u.nome, u.senha_hash, u.perfil FROM medicos m
       JOIN usuarios u ON u.id = m.usuario_id WHERE m.id = $1 AND u.ativo = TRUE`, [medicoId]);
  return rows[0] || null;
}

// Usado a cada requisição autenticada (traz também os dados do médico, se for médico)
async function buscarAtivoPorId(id, db = pool) {
  const { rows } = await db.query(
    `SELECT u.id, u.nome, u.login, u.perfil, m.id AS medico_id, m.crm, m.especialidade
       FROM usuarios u LEFT JOIN medicos m ON m.usuario_id = u.id
      WHERE u.id = $1 AND u.ativo = TRUE`, [id]);
  return rows[0] || null;
}

async function criar({ nome, login, senhaHash, perfil }, db = pool) {
  const { rows } = await db.query(
    'INSERT INTO usuarios (nome, login, senha_hash, perfil) VALUES ($1, $2, $3, $4) RETURNING id, nome, login, perfil',
    [nome, login, senhaHash, perfil]);
  return rows[0];
}

async function reativar(id, { nome, senhaHash }, db = pool) {
  await db.query('UPDATE usuarios SET nome = $2, senha_hash = $3, ativo = TRUE WHERE id = $1', [id, nome, senhaHash]);
}

async function inativar(id, db = pool) {
  await db.query('UPDATE usuarios SET ativo = FALSE WHERE id = $1', [id]);
}

async function contarAcessoAdministrativo(db = pool) {
  const { rows } = await db.query("SELECT COUNT(*)::int AS total FROM usuarios WHERE perfil IN ('admin','recepcao') AND ativo = TRUE");
  return rows[0].total;
}

async function contarAdminsAtivos(db = pool) {
  const { rows } = await db.query("SELECT COUNT(*)::int AS total FROM usuarios WHERE perfil = 'admin' AND ativo = TRUE");
  return rows[0].total;
}

async function listarAdministrativos(db = pool) {
  const { rows } = await db.query(
    `SELECT id, nome, login, perfil, criado_em FROM usuarios
      WHERE perfil IN ('admin','recepcao') AND ativo = TRUE ORDER BY nome`);
  return rows;
}

async function existeLogin(login, db = pool) {
  const { rows } = await db.query('SELECT 1 FROM usuarios WHERE login = $1', [login]);
  return rows.length > 0;
}

module.exports = { contarAcessoAdministrativo, contarAdminsAtivos, listarAdministrativos, existeLogin, buscarPorLogin, buscarPorMedicoId, buscarAtivoPorId, criar, reativar, inativar };
