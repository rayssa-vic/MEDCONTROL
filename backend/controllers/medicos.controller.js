// Cadastro da equipe médica (recepção/admin)
const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { ESPECIALIDADES } = require('../config/constantes');
const usuarioModel = require('../models/usuario.model');
const medicoModel = require('../models/medico.model');
const pontoModel = require('../models/ponto.model');
const atendimentoModel = require('../models/atendimento.model');
const auditoria = require('../models/auditoria.model');
const { ErroHttp } = require('../utils/erros');
const { validarDescritor } = require('../utils/face');
const { exigirTexto, exigirId, exigirDaLista, normalizarCrm } = require('../utils/validacao');

async function listar(req, res) {
  res.json({ sucesso: true, dados: await medicoModel.listarAtivos() });
}

// POST /api/medicos
async function criar(req, res) {
  const nome = exigirTexto(req.body.nome, 'Nome', 3, 150);
  const crm = normalizarCrm(req.body.crm);
  const especialidade = exigirDaLista(req.body.especialidade, ESPECIALIDADES, 'Especialidade');

  const senha = typeof req.body.senha === 'string' ? req.body.senha : '';
  if (senha.length < 4 || senha.length > 72) {
    throw new ErroHttp(400, 'O PIN/senha do médico deve ter entre 4 e 72 caracteres.', 'VALIDACAO');
  }
  // LGPD: biometria só com consentimento explícito — e o servidor confere, não só a tela
  if (req.body.consentimento !== true) {
    throw new ErroHttp(400, 'É necessário o consentimento do médico para cadastrar a biometria facial.', 'SEM_CONSENTIMENTO');
  }
  if (!validarDescritor(req.body.descritor)) {
    throw new ErroHttp(400, 'Biometria facial ausente ou inválida. Capture o rosto novamente.', 'BIOMETRIA_INVALIDA');
  }

  const senhaHash = await bcrypt.hash(senha, 10);

  const medicoId = await pool.transacao(async (db) => {
    const existente = await medicoModel.buscarPorCrm(crm, db);
    if (existente && existente.ativo) throw new ErroHttp(409, 'Já existe um médico ativo com este CRM.', 'CRM_DUPLICADO');

    let id;
    if (existente) {
      // Médico removido antes: reativa (o histórico de ponto continua ligado a ele)
      await usuarioModel.reativar(existente.usuario_id, { nome, senhaHash }, db);
      await medicoModel.atualizarAoReativar(existente.id, especialidade, db);
      id = existente.id;
    } else {
      const login = `med.${crm.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const usuario = await usuarioModel.criar({ nome, login, senhaHash, perfil: 'medico' }, db);
      id = (await medicoModel.criar({ usuarioId: usuario.id, crm, especialidade }, db)).id;
    }

    await medicoModel.substituirBiometria(id, req.body.descritor, db);
    await auditoria.registrar(req.usuario.id, 'medico.cadastrado', { medico_id: id, crm }, db);
    return id;
  });

  res.status(201).json({ sucesso: true, dados: { id: medicoId } });
}

// DELETE /api/medicos/:id — apaga a biometria de verdade (LGPD) e inativa o acesso,
// mas mantém o histórico de ponto (registro de jornada).
async function remover(req, res) {
  const id = exigirId(req.params.id, 'Médico');

  await pool.transacao(async (db) => {
    const medico = await medicoModel.buscarPorId(id, db);
    if (!medico || !medico.ativo) throw new ErroHttp(404, 'Médico não encontrado.', 'NAO_ENCONTRADO');

    if ((await atendimentoModel.contarAbertosDoMedico(id, db)) > 0) {
      throw new ErroHttp(409, 'Este médico tem atendimento em andamento. Ele precisa encerrar antes de ser removido.', 'EM_ATENDIMENTO');
    }
    await pontoModel.fecharAbertoDoMedico(id, db);
    await medicoModel.apagarBiometria(id, db);
    await usuarioModel.inativar(medico.usuario_id, db);
    await auditoria.registrar(req.usuario.id, 'medico.removido', { medico_id: id, crm: medico.crm }, db);
  });

  res.json({ sucesso: true });
}

module.exports = { listar, criar, remover };
