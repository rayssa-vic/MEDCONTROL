// Ponto eletrônico por reconhecimento facial
const pool = require('../config/db');
const env = require('../config/env');
const medicoModel = require('../models/medico.model');
const pontoModel = require('../models/ponto.model');
const atendimentoModel = require('../models/atendimento.model');
const auditoria = require('../models/auditoria.model');
const { ErroHttp } = require('../utils/erros');
const { validarDescritor, menorDistancia } = require('../utils/face');

// GET /api/ponto/status (médico)
async function status(req, res) {
  const medicoId = req.usuario.medico_id;
  const [aberto, stats] = await Promise.all([
    pontoModel.buscarAberto(medicoId),
    atendimentoModel.estatisticasDoMedico(medicoId, env.FUSO_UNIDADE),
  ]);
  res.json({ sucesso: true, dados: { aberto: aberto ? { entrada: aberto.entrada } : null, ...stats } });
}

// POST /api/ponto/bater { descritor }
// O SERVIDOR decide: confere o rosto no cadastro e grava o horário com o relógio do servidor.
async function bater(req, res) {
  const medicoId = req.usuario.medico_id;
  if (!validarDescritor(req.body.descritor)) throw new ErroHttp(400, 'Biometria inválida. Tente novamente.', 'BIOMETRIA_INVALIDA');

  const amostras = await medicoModel.descritores(medicoId);
  if (amostras.length === 0) throw new ErroHttp(409, 'Este médico não tem biometria cadastrada. Procure a recepção.', 'SEM_BIOMETRIA');

  const distancia = menorDistancia(req.body.descritor, amostras);
  if (distancia >= env.FACE_THRESHOLD) {
    await auditoria.registrar(req.usuario.id, 'ponto.rosto_rejeitado', { distancia: Number(distancia.toFixed(3)) });
    throw new ErroHttp(401, 'Rosto não confere com o cadastro deste médico.', 'ROSTO_NAO_CONFERE');
  }

  const resultado = await pool.transacao(async (db) => {
    const aberto = await pontoModel.buscarAberto(medicoId, db);
    if (aberto) {
      if ((await atendimentoModel.contarAbertosDoMedico(medicoId, db)) > 0) {
        throw new ErroHttp(409, 'Encerre todos os seus atendimentos antes de fechar o ponto.', 'EM_ATENDIMENTO');
      }
      const fechado = await pontoModel.fechar(aberto.id, distancia, db);
      return { acao: 'saida', horario: fechado.saida };
    }
    const novo = await pontoModel.abrir(medicoId, distancia, db);
    return { acao: 'entrada', horario: novo.entrada };
  });

  await auditoria.registrar(req.usuario.id, `ponto.${resultado.acao}`, { distancia: Number(distancia.toFixed(3)) });
  res.json({ sucesso: true, dados: resultado });
}

// GET /api/ponto?de=AAAA-MM-DD&ate=AAAA-MM-DD (recepção/admin: folha de ponto)
async function listar(req, res) {
  const formato = /^\d{4}-\d{2}-\d{2}$/;
  const hoje = new Date();
  const seteDiasAtras = new Date(hoje.getTime() - 7 * 24 * 3600 * 1000);
  const de = formato.test(req.query.de || '') ? req.query.de : seteDiasAtras.toISOString().slice(0, 10);
  const ate = formato.test(req.query.ate || '') ? req.query.ate : hoje.toISOString().slice(0, 10);

  const registros = await pontoModel.listar({ de, ate }, env.FUSO_UNIDADE);
  res.json({ sucesso: true, dados: { de, ate, registros } });
}

module.exports = { status, bater, listar };
