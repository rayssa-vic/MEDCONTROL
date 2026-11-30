const pool = require('../config/db');

async function criar({ permanenciaId, pacienteId, especialidade, retorno = false }, db = pool) {
  const { rows } = await db.query(
    'INSERT INTO atendimentos (permanencia_id, paciente_id, especialidade, retorno) VALUES ($1, $2, $3, $4) RETURNING id, inicio',
    [permanenciaId, pacienteId, especialidade, retorno]);
  return rows[0];
}

async function buscarAbertoPorPermanencia(permanenciaId, db = pool) {
  const { rows } = await db.query('SELECT id, medico_id FROM atendimentos WHERE permanencia_id = $1 AND fim IS NULL', [permanenciaId]);
  return rows[0] || null;
}

async function listarTodos(db = pool) {
  const { rows } = await db.query(
    `SELECT a.id, p.nome AS paciente_nome, a.especialidade, a.inicio, a.chamado_em, a.fim,
            a.medico_id, um.nome AS medico_nome, a.encerramento_manual, a.destino, a.retorno
       FROM atendimentos a
       JOIN pacientes p ON p.id = a.paciente_id
       LEFT JOIN medicos m ON m.id = a.medico_id
       LEFT JOIN usuarios um ON um.id = m.usuario_id
      ORDER BY a.inicio DESC LIMIT 200`);
  return rows;
}

// Fila do médico: pacientes da SUA especialidade ainda sem médico + os que ele já chamou
async function listarFilaDoMedico(medicoId, especialidade, db = pool) {
  const { rows } = await db.query(
    `SELECT a.id, a.paciente_id, p.nome AS paciente_nome, pe.motivo, a.inicio, a.medico_id, a.retorno,
            EXISTS (SELECT 1 FROM biometria_pacientes b WHERE b.paciente_id = p.id) AS paciente_tem_biometria
       FROM atendimentos a
       JOIN pacientes p ON p.id = a.paciente_id
       JOIN permanencias pe ON pe.id = a.permanencia_id
      WHERE a.fim IS NULL AND (a.medico_id = $1 OR (a.medico_id IS NULL AND a.especialidade = $2))
      ORDER BY a.inicio ASC`, [medicoId, especialidade]);
  return rows;
}

// "Chamar paciente" ATÔMICO: se dois médicos clicarem juntos, só um consegue.
async function iniciar(atendimentoId, medicoId, especialidade, db = pool) {
  const { rows } = await db.query(
    `UPDATE atendimentos SET medico_id = $2, chamado_em = NOW()
      WHERE id = $1 AND fim IS NULL AND medico_id IS NULL AND especialidade = $3 RETURNING id`,
    [atendimentoId, medicoId, especialidade]);
  return rows[0] || null;
}

async function buscarDoMedicoAberto(atendimentoId, medicoId, db = pool) {
  const { rows } = await db.query(
    'SELECT a.id, a.paciente_id, a.permanencia_id, a.especialidade FROM atendimentos a WHERE a.id = $1 AND a.medico_id = $2 AND a.fim IS NULL',
    [atendimentoId, medicoId]);
  return rows[0] || null;
}

async function encerrar(id, manual, destino = null, db = pool, descricao = null, tempoRepouso = null) {
  await db.query('UPDATE atendimentos SET fim = NOW(), encerramento_manual = $2, destino = $3, descricao_medica = $4, tempo_repouso = $5 WHERE id = $1 AND fim IS NULL', [id, manual, destino, descricao, tempoRepouso]);
}

async function criarFluxo({ atendimentoId, pacienteId, permanenciaId, descricao, tempoRepouso }, db = pool) {
  const { rows } = await db.query(
    `INSERT INTO fluxo_paciente (atendimento_id, paciente_id, permanencia_id, descricao_medica, tempo_repouso)
     VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [atendimentoId, pacienteId, permanenciaId, descricao, tempoRepouso]);
  return rows[0];
}

async function listarFluxos(db = pool) {
  const { rows } = await db.query(
    `SELECT f.id, f.atendimento_id, f.permanencia_id, p.nome AS paciente_nome,
            f.descricao_medica, f.tempo_repouso, f.etapa, f.medicacao_confirmada_em,
            f.repouso_inicio, f.repouso_fim, f.criado_em
       FROM fluxo_paciente f JOIN pacientes p ON p.id = f.paciente_id
      WHERE f.etapa IN ('farmacia','repouso') ORDER BY f.criado_em ASC`);
  return rows;
}

async function atualizarEtapaFluxo(id, etapa, db = pool) {
  const sql = etapa === 'repouso'
    ? `UPDATE fluxo_paciente SET etapa=$2, medicacao_confirmada_em=NOW(), repouso_inicio=NOW(), atualizado_em=NOW() WHERE id=$1 AND etapa='farmacia' RETURNING id`
    : etapa === 'recepcao'
      ? `UPDATE fluxo_paciente SET etapa=$2, repouso_fim=NOW(), atualizado_em=NOW() WHERE id=$1 AND etapa='repouso' RETURNING id`
      : `UPDATE fluxo_paciente SET etapa=$2, atualizado_em=NOW() WHERE id=$1 RETURNING id`;
  const { rows } = await db.query(sql, [id, etapa]);
  return rows[0] || null;
}

async function buscarFluxo(id, db = pool) {
  const { rows } = await db.query('SELECT id, atendimento_id, paciente_id, permanencia_id, etapa FROM fluxo_paciente WHERE id=$1', [id]);
  return rows[0] || null;
}

async function criarRetornoFila(fluxo, db = pool) {
  // A permanência atual é encerrada e uma nova visita é criada com os dados já salvos.
  await db.query('UPDATE permanencias SET saida=NOW() WHERE id=$1 AND saida IS NULL', [fluxo.permanencia_id]);
  const { rows: p } = await db.query(
    `SELECT paciente_id, motivo, especialidade FROM permanencias WHERE id=$1`, [fluxo.permanencia_id]);
  if (!p[0]) return null;
  const { rows: nova } = await db.query(
    `INSERT INTO permanencias (paciente_id, motivo, especialidade) VALUES ($1,$2,$3) RETURNING id`,
    [p[0].paciente_id, p[0].motivo, p[0].especialidade]);
  const { rows } = await db.query(
    `INSERT INTO atendimentos (permanencia_id,paciente_id,especialidade,retorno) VALUES ($1,$2,$3,TRUE) RETURNING id`,
    [nova[0].id, p[0].paciente_id, p[0].especialidade]);
  await db.query(`UPDATE fluxo_paciente SET etapa='concluido', atualizado_em=NOW() WHERE id=$1`, [fluxo.id]);
  return rows[0];
}


async function contarAbertosDoMedico(medicoId, db = pool) {
  const { rows } = await db.query('SELECT COUNT(*)::int AS total FROM atendimentos WHERE medico_id = $1 AND fim IS NULL', [medicoId]);
  return rows[0].total;
}

async function estatisticasDoMedico(medicoId, fuso, db = pool) {
  const { rows } = await db.query(
    `SELECT COUNT(*) FILTER (WHERE fim IS NOT NULL AND (fim AT TIME ZONE $2)::date = (NOW() AT TIME ZONE $2)::date)::int AS atendidos_hoje,
            COUNT(*) FILTER (WHERE fim IS NULL)::int AS em_atendimento
       FROM atendimentos WHERE medico_id = $1`, [medicoId, fuso]);
  return rows[0];
}

// Só apaga atendimentos JÁ encerrados
async function limparEncerrados(db = pool) {
  const { rowCount } = await db.query('DELETE FROM atendimentos WHERE fim IS NOT NULL');
  return rowCount;
}

// Painel da recepção: quantos pacientes estão em cada fluxo (em andamento / finalizados)
async function resumoFluxos(db = pool) {
  const [destinos, retornos] = await Promise.all([
    db.query(
      `WITH x AS (
         SELECT a.destino::text AS fluxo,
                (pe.saida IS NULL AND NOT EXISTS (
                   SELECT 1 FROM atendimentos b WHERE b.permanencia_id = a.permanencia_id AND b.id > a.id)) AS andamento
           FROM atendimentos a JOIN permanencias pe ON pe.id = a.permanencia_id
          WHERE a.destino IN ('farmacia', 'repouso'))
       SELECT fluxo,
              COUNT(*) FILTER (WHERE andamento)::int AS em_andamento,
              COUNT(*) FILTER (WHERE NOT andamento)::int AS finalizados
         FROM x GROUP BY fluxo`),
    db.query(
      `SELECT COUNT(*) FILTER (WHERE fim IS NULL)::int AS em_andamento,
              COUNT(*) FILTER (WHERE fim IS NOT NULL)::int AS finalizados
         FROM atendimentos WHERE retorno = TRUE`),
  ]);
  const fluxos = {
    farmacia: { em_andamento: 0, finalizados: 0 },
    repouso: { em_andamento: 0, finalizados: 0 },
    retorno: retornos.rows[0],
  };
  for (const r of destinos.rows) fluxos[r.fluxo] = { em_andamento: r.em_andamento, finalizados: r.finalizados };
  return fluxos;
}

// Histórico do médico: seus atendimentos já encerrados
async function listarHistoricoDoMedico(medicoId, db = pool) {
  const { rows } = await db.query(
    `SELECT a.id, p.nome AS paciente_nome, a.inicio, a.chamado_em, a.fim, a.destino, a.retorno, a.encerramento_manual
       FROM atendimentos a JOIN pacientes p ON p.id = a.paciente_id
      WHERE a.medico_id = $1 AND a.fim IS NOT NULL
      ORDER BY a.fim DESC LIMIT 100`, [medicoId]);
  return rows;
}

module.exports = {
  listarHistoricoDoMedico, criarFluxo, listarFluxos, atualizarEtapaFluxo, buscarFluxo, criarRetornoFila,
  resumoFluxos,
  criar, buscarAbertoPorPermanencia, listarTodos, listarFilaDoMedico, iniciar,
  buscarDoMedicoAberto, encerrar, contarAbertosDoMedico, estatisticasDoMedico, limparEncerrados,
};
