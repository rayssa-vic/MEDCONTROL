const pool = require('../config/db');

async function buscarPorDocumento(documento, db = pool) {
  const { rows } = await db.query('SELECT id FROM pacientes WHERE documento = $1', [documento]);
  return rows[0] || null;
}

// Sem documento, só é "o mesmo paciente" se nome E nascimento baterem (o sistema antigo juntava homônimos).
async function buscarPorNomeNascimento(nome, nascimento, db = pool) {
  const { rows } = await db.query(
    'SELECT id FROM pacientes WHERE lower(nome) = lower($1) AND nascimento = $2 ORDER BY id LIMIT 1', [nome, nascimento]);
  return rows[0] || null;
}

async function criar({ nome, nascimento, documento }, db = pool) {
  const { rows } = await db.query(
    'INSERT INTO pacientes (nome, nascimento, documento) VALUES ($1, $2, $3) RETURNING id', [nome, nascimento, documento]);
  return rows[0];
}

async function salvarBiometria(pacienteId, descritor, db = pool) {
  await db.query('DELETE FROM biometria_pacientes WHERE paciente_id = $1', [pacienteId]);
  await db.query('INSERT INTO biometria_pacientes (paciente_id, descritor) VALUES ($1, $2)', [pacienteId, descritor]);
  await db.query('UPDATE pacientes SET consentimento_biometrico = TRUE, consentimento_em = NOW() WHERE id = $1', [pacienteId]);
}

async function descritores(pacienteId, db = pool) {
  const { rows } = await db.query('SELECT descritor FROM biometria_pacientes WHERE paciente_id = $1', [pacienteId]);
  return rows.map((r) => r.descritor);
}

async function contarPermanencias(pacienteId, db = pool) {
  const { rows } = await db.query('SELECT COUNT(*)::int AS total FROM permanencias WHERE paciente_id = $1', [pacienteId]);
  return rows[0].total;
}

// Apaga o paciente E, por cascata, a biometria dele
async function excluir(pacienteId, db = pool) {
  await db.query('DELETE FROM pacientes WHERE id = $1', [pacienteId]);
}

module.exports = { buscarPorDocumento, buscarPorNomeNascimento, criar, salvarBiometria, descritores, contarPermanencias, excluir };
