// Pacientes na unidade: chegada, saída, saída facial e exclusão
const pool = require('../config/db');
const env = require('../config/env');
const { ESPECIALIDADES, MOTIVOS } = require('../config/constantes');
const pacienteModel = require('../models/paciente.model');
const permanenciaModel = require('../models/permanencia.model');
const atendimentoModel = require('../models/atendimento.model');
const auditoria = require('../models/auditoria.model');
const { ErroHttp } = require('../utils/erros');
const { validarDescritor, identificar } = require('../utils/face');
const { exigirTexto, exigirId, exigirDaLista, exigirDataNascimento, normalizarDocumento } = require('../utils/validacao');

// Status mostrado na tela, calculado a partir da permanência e do último atendimento
function calcularStatus(p) {
  if (p.saida) return { codigo: 'saiu', rotulo: 'Saiu da Unidade', cor: 'gray' };
  if (!p.atendimento_id) return { codigo: 'aguardando', rotulo: 'Aguardando', cor: 'orange' };
  if (p.atendimento_fim) {
    // Depois do atendimento, o status depende do destino escolhido pelo médico
    if (p.fluxo_etapa === 'recepcao') return { codigo: 'retorno_recepcao', rotulo: 'Liberado para a Recepção', cor: 'green' };
    if (p.fluxo_etapa === 'repouso') return { codigo: 'repouso', rotulo: 'Em Repouso / Observação', cor: 'orange' };
    if (p.atendimento_destino === 'farmacia') return { codigo: 'farmacia', rotulo: 'Encaminhado à Farmácia', cor: 'blue' };
    return { codigo: 'encerrado', rotulo: 'Atendimento Encerrado', cor: 'green' };
  }
  if (p.atendimento_medico_id) return { codigo: 'em_atendimento', rotulo: 'Em Atendimento', cor: 'blue' };
  if (p.atendimento_retorno) return { codigo: 'retorno', rotulo: 'Aguardando Retorno (Nova Avaliação)', cor: 'orange' };
  return { codigo: 'na_fila', rotulo: 'Na Fila do Médico', cor: 'orange' };
}

// GET /api/permanencias
async function listar(req, res) {
  const [linhas, presentes, fluxos] = await Promise.all([
    permanenciaModel.listar(), permanenciaModel.contarPresentes(), atendimentoModel.resumoFluxos(),
  ]);
  const permanencias = linhas.map((p) => ({
    id: p.id, nome: p.nome, especialidade: p.especialidade, motivo: p.motivo,
    entrada: p.entrada, saida: p.saida, tem_biometria: p.tem_biometria, fluxo_id: p.fluxo_id, fluxo_etapa: p.fluxo_etapa, status: calcularStatus(p),
  }));
  res.json({ sucesso: true, dados: { permanencias, presentes, fluxos } });
}

// POST /api/permanencias/chegada
async function registrarChegada(req, res) {
  const nome = exigirTexto(req.body.nome, 'Nome', 3, 150);
  const nascimento = exigirDataNascimento(req.body.nascimento);
  const documento = normalizarDocumento(req.body.documento);
  const especialidade = exigirDaLista(req.body.especialidade, ESPECIALIDADES, 'Especialidade');
  const motivo = exigirDaLista(req.body.motivo, MOTIVOS, 'Queixa principal');

  // Biometria é opcional, mas se vier, o consentimento é obrigatório (LGPD)
  const temBiometria = req.body.descritor !== undefined && req.body.descritor !== null;
  if (temBiometria) {
    if (req.body.consentimento !== true) {
      throw new ErroHttp(400, 'Biometria só pode ser cadastrada com a autorização do paciente.', 'SEM_CONSENTIMENTO');
    }
    if (!validarDescritor(req.body.descritor)) {
      throw new ErroHttp(400, 'Biometria inválida. Capture o rosto novamente.', 'BIOMETRIA_INVALIDA');
    }
  }

  const permanencia = await pool.transacao(async (db) => {
    let paciente = documento
      ? await pacienteModel.buscarPorDocumento(documento, db)
      : await pacienteModel.buscarPorNomeNascimento(nome, nascimento, db);
    if (!paciente) paciente = await pacienteModel.criar({ nome, nascimento, documento }, db);

    if (await permanenciaModel.buscarAbertaDoPaciente(paciente.id, db)) {
      throw new ErroHttp(409, 'Este paciente já está registrado na unidade.', 'JA_NA_UNIDADE');
    }
    if (temBiometria) await pacienteModel.salvarBiometria(paciente.id, req.body.descritor, db);

    const criada = await permanenciaModel.criar({ pacienteId: paciente.id, motivo, especialidade }, db);
    // O cadastro da recepção já cria a entrada na fila do médico automaticamente.
    await atendimentoModel.criar({ permanenciaId: criada.id, pacienteId: paciente.id, especialidade }, db);
    await auditoria.registrar(req.usuario.id, 'paciente.chegada', { paciente_id: paciente.id, biometria: temBiometria }, db);
    return criada;
  });

  res.status(201).json({ sucesso: true, dados: { id: permanencia.id } });
}

// Regras de saída, usadas na saída manual e na facial
async function darSaida(permanenciaId, db) {
  const aberto = await atendimentoModel.buscarAbertoPorPermanencia(permanenciaId, db);
  if (aberto && aberto.medico_id) {
    throw new ErroHttp(409, 'O paciente está em atendimento. O médico precisa encerrar o atendimento antes da saída.', 'EM_ATENDIMENTO');
  }
  // Desistiu na fila (nenhum médico chamou): fecha o encaminhamento junto
  if (aberto) await atendimentoModel.encerrar(aberto.id, true, null, db);

  if (!(await permanenciaModel.fechar(permanenciaId, db))) {
    throw new ErroHttp(404, 'Registro não encontrado ou saída já registrada.', 'NAO_ENCONTRADO');
  }
}

// POST /api/permanencias/:id/saida
async function registrarSaida(req, res) {
  const id = exigirId(req.params.id, 'Registro');
  await pool.transacao((db) => darSaida(id, db));
  res.json({ sucesso: true });
}

// POST /api/permanencias/saida-facial  { descritor }
async function registrarSaidaFacial(req, res) {
  if (!validarDescritor(req.body.descritor)) {
    throw new ErroHttp(400, 'Biometria inválida. Tente novamente.', 'BIOMETRIA_INVALIDA');
  }

  const linhas = await permanenciaModel.candidatosBiometricos();
  const porPermanencia = new Map();
  for (const l of linhas) {
    if (!porPermanencia.has(l.permanencia_id)) porPermanencia.set(l.permanencia_id, { id: l.permanencia_id, nome: l.nome, amostras: [] });
    porPermanencia.get(l.permanencia_id).amostras.push(l.descritor);
  }

  const achado = identificar(req.body.descritor, [...porPermanencia.values()], env.FACE_THRESHOLD);
  if (!achado) throw new ErroHttp(404, 'Paciente não reconhecido por biometria.', 'NAO_RECONHECIDO');

  await pool.transacao((db) => darSaida(achado.id, db));
  await auditoria.registrar(req.usuario.id, 'paciente.saida_facial', { permanencia_id: achado.id });
  res.json({ sucesso: true, dados: { nome: porPermanencia.get(achado.id).nome } });
}

// DELETE /api/permanencias/:id — se for a única passagem do paciente, apaga o paciente inteiro (inclusive a biometria)
async function excluir(req, res) {
  const id = exigirId(req.params.id, 'Registro');

  await pool.transacao(async (db) => {
    const permanencia = await permanenciaModel.buscarPorId(id, db);
    if (!permanencia) throw new ErroHttp(404, 'Registro não encontrado.', 'NAO_ENCONTRADO');

    const aberto = await atendimentoModel.buscarAbertoPorPermanencia(id, db);
    if (aberto && aberto.medico_id) {
      throw new ErroHttp(409, 'O paciente está em atendimento e não pode ser excluído agora.', 'EM_ATENDIMENTO');
    }

    await permanenciaModel.excluir(id, db);
    const restantes = await pacienteModel.contarPermanencias(permanencia.paciente_id, db);
    if (restantes === 0) await pacienteModel.excluir(permanencia.paciente_id, db);
    await auditoria.registrar(req.usuario.id, 'paciente.excluido', { permanencia_id: id, paciente_apagado: restantes === 0 }, db);
  });

  res.json({ sucesso: true });
}

module.exports = { listar, registrarChegada, registrarSaida, registrarSaidaFacial, excluir };
