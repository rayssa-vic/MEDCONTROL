const pool = require('../config/db');

async function criar({ pacienteId, motivo, especialidade }, db = pool) {
  const { rows } = await db.query(
    'INSERT INTO permanencias (paciente_id, motivo, especialidade) VALUES ($1, $2, $3) RETURNING id, entrada',
    [pacienteId, motivo, especialidade]);
  return rows[0];
}

async function buscarAbertaDoPaciente(pacienteId, db = pool) {
  const { rows } = await db.query('SELECT id FROM permanencias WHERE paciente_id = $1 AND saida IS NULL', [pacienteId]);
  return rows[0] || null;
}

async function buscarPorId(id, db = pool) {
  const { rows } = await db.query('SELECT id, paciente_id, especialidade, saida FROM permanencias WHERE id = $1', [id]);
  return rows[0] || null;
}

async function listar(db = pool) {
  const { rows } = await db.query(
    `SELECT pe.id, pe.paciente_id, p.nome, pe.especialidade, pe.motivo, pe.entrada, pe.saida,
            a.id AS atendimento_id, a.fim AS atendimento_fim, a.medico_id AS atendimento_medico_id,
            a.destino AS atendimento_destino, a.retorno AS atendimento_retorno, f.id AS fluxo_id, f.etapa AS fluxo_etapa,
            EXISTS (SELECT 1 FROM biometria_pacientes b WHERE b.paciente_id = p.id) AS tem_biometria
       FROM permanencias pe
       JOIN pacientes p ON p.id = pe.paciente_id
       LEFT JOIN LATERAL (
              SELECT id, fim, medico_id, destino, retorno FROM atendimentos WHERE permanencia_id = pe.id ORDER BY id DESC LIMIT 1
            ) a ON TRUE
       LEFT JOIN fluxo_paciente f ON f.atendimento_id = a.id
      ORDER BY pe.entrada DESC LIMIT 200`);
  return rows;
}

async function contarPresentes(db = pool) {
  const { rows } = await db.query('SELECT COUNT(*)::int AS total FROM permanencias WHERE saida IS NULL');
  return rows[0].total;
}

// Pacientes na unidade COM biometria — candidatos da "saída rápida facial"
async function candidatosBiometricos(db = pool) {
  const { rows } = await db.query(
    `SELECT pe.id AS permanencia_id, p.nome, b.descritor
       FROM permanencias pe
       JOIN pacientes p ON p.id = pe.paciente_id
       JOIN biometria_pacientes b ON b.paciente_id = p.id
      WHERE pe.saida IS NULL`);
  return rows;
}

async function fechar(id, db = pool) {
  const { rows } = await db.query('UPDATE permanencias SET saida = NOW() WHERE id = $1 AND saida IS NULL RETURNING id, saida', [id]);
  return rows[0] || null;
}

async function excluir(id, db = pool) {
  await db.query('DELETE FROM permanencias WHERE id = $1', [id]);
}

module.exports = { criar, buscarAbertaDoPaciente, buscarPorId, listar, contarPresentes, candidatosBiometricos, fechar, excluir };
