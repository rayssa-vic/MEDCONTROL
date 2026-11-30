// Atendimentos: encaminhar (recepção), chamar e encerrar (médico)
const pool = require('../config/db');
const env = require('../config/env');
const atendimentoModel = require('../models/atendimento.model');
const permanenciaModel = require('../models/permanencia.model');
const pacienteModel = require('../models/paciente.model');
const pontoModel = require('../models/ponto.model');
const auditoria = require('../models/auditoria.model');
const { ErroHttp } = require('../utils/erros');
const { validarDescritor, menorDistancia } = require('../utils/face');
const { exigirId, exigirDaLista } = require('../utils/validacao');
const { DESTINOS } = require('../config/constantes');

// GET /api/atendimentos (recepção: histórico geral)
async function listar(req, res) {
  const linhas = await atendimentoModel.listarTodos();
  res.json({
    sucesso: true,
    dados: linhas.map((a) => ({
      id: a.id, paciente_nome: a.paciente_nome, especialidade: a.especialidade, medico_nome: a.medico_nome,
      inicio: a.inicio, fim: a.fim, destino: a.destino, retorno: a.retorno,
      status: a.fim ? { rotulo: 'Atendimento Encerrado', cor: 'green' }
        : a.medico_id ? { rotulo: 'Em Atendimento', cor: 'blue' } : { rotulo: 'Aguardando', cor: 'orange' },
    })),
  });
}

// POST /api/atendimentos { permanencia_id } (recepção encaminha para a fila)
async function encaminhar(req, res) {
  const permanenciaId = exigirId(req.body.permanencia_id, 'Paciente');

  const criado = await pool.transacao(async (db) => {
    const permanencia = await permanenciaModel.buscarPorId(permanenciaId, db);
    if (!permanencia || permanencia.saida) throw new ErroHttp(404, 'Paciente não está mais na unidade.', 'NAO_ENCONTRADO');
    if (await atendimentoModel.buscarAbertoPorPermanencia(permanenciaId, db)) {
      throw new ErroHttp(409, 'Este paciente já está na fila ou em atendimento.', 'JA_ENCAMINHADO');
    }
    return atendimentoModel.criar({ permanenciaId, pacienteId: permanencia.paciente_id, especialidade: permanencia.especialidade }, db);
  });

  res.status(201).json({ sucesso: true, dados: { id: criado.id } });
}

// GET /api/atendimentos/fila (médico)
async function filaDoMedico(req, res) {
  const fila = await atendimentoModel.listarFilaDoMedico(req.usuario.medico_id, req.usuario.especialidade);
  res.json({
    sucesso: true,
    dados: fila.map((a) => ({
      id: a.id, paciente_nome: a.paciente_nome, motivo: a.motivo, inicio: a.inicio, retorno: a.retorno,
      meu: a.medico_id === req.usuario.medico_id, paciente_tem_biometria: a.paciente_tem_biometria,
    })),
  });
}

// POST /api/atendimentos/:id/iniciar (médico chama o paciente)
async function iniciar(req, res) {
  const id = exigirId(req.params.id, 'Atendimento');
  const { medico_id: medicoId, especialidade } = req.usuario;

  // Regra no SERVIDOR (esconder o botão na tela não basta): sem ponto aberto, não atende.
  if (!(await pontoModel.buscarAberto(medicoId))) {
    throw new ErroHttp(403, 'Bata o ponto antes de chamar pacientes.', 'PONTO_FECHADO');
  }
  if (!(await atendimentoModel.iniciar(id, medicoId, especialidade))) {
    throw new ErroHttp(409, 'Este paciente já foi chamado por outro médico ou saiu da fila.', 'JA_CHAMADO');
  }
  res.json({ sucesso: true });
}

// POST /api/atendimentos/:id/encerrar { descritor?, forcar? }
// Se o paciente tem biometria, confere o rosto. Se não conferir, o médico pode
// encerrar manualmente (forcar) e isso fica registrado na auditoria.
async function encerrar(req, res) {
  const id = exigirId(req.params.id, 'Atendimento');
  // O médico sempre informa para onde o paciente vai (alta, farmácia, repouso ou retorno)
  const destino = exigirDaLista(req.body.destino, DESTINOS.map((d) => d.codigo), 'Destino do paciente');
  const atendimento = await atendimentoModel.buscarDoMedicoAberto(id, req.usuario.medico_id);
  if (!atendimento) throw new ErroHttp(404, 'Atendimento não encontrado ou já encerrado.', 'NAO_ENCONTRADO');

  const amostras = await pacienteModel.descritores(atendimento.paciente_id);
  let manual = false;

  if (amostras.length > 0) {
    const enviou = validarDescritor(req.body.descritor);
    const confere = enviou && menorDistancia(req.body.descritor, amostras) < env.FACE_THRESHOLD;
    if (!confere) {
      if (req.body.forcar !== true) {
        throw new ErroHttp(409,
          enviou ? 'Rosto não confere com o cadastro do paciente.' : 'Biometria do paciente não foi conferida.',
          enviou ? 'BIOMETRIA_DIVERGENTE' : 'BIOMETRIA_NAO_CONFERIDA');
      }
      manual = true;
      await auditoria.registrar(req.usuario.id, 'atendimento.encerrado_sem_biometria', { atendimento_id: id });
    }
  }

  await pool.transacao(async (db) => {
    const descricao = destino === 'farmacia' ? exigirTextoFluxo(req.body.descricao_medica, 'Descrição da medicação') : null;
    const tempoRepouso = destino === 'farmacia' ? exigirTextoFluxo(req.body.tempo_repouso, 'Tempo de repouso') : null;
    await atendimentoModel.encerrar(id, manual, destino, db, descricao, tempoRepouso);
    if (destino === 'farmacia') {
      await atendimentoModel.criarFluxo({ atendimentoId: id, pacienteId: atendimento.paciente_id, permanenciaId: atendimento.permanencia_id, descricao, tempoRepouso }, db);
    }
    // Retorno = nova avaliação: o paciente volta para a fila da especialidade, marcado como retorno
    if (destino === 'retorno') {
      await atendimentoModel.criar({
        permanenciaId: atendimento.permanencia_id,
        pacienteId: atendimento.paciente_id,
        especialidade: atendimento.especialidade,
        retorno: true,
      }, db);
    }
  });
  res.json({ sucesso: true, dados: { manual, destino } });
}

// GET /api/atendimentos/meu-historico (médico: seus atendimentos encerrados)
async function meuHistorico(req, res) {
  res.json({ sucesso: true, dados: await atendimentoModel.listarHistoricoDoMedico(req.usuario.medico_id) });
}

// DELETE /api/atendimentos/historico (só os já encerrados)
async function limparHistorico(req, res) {
  const apagados = await atendimentoModel.limparEncerrados();
  await auditoria.registrar(req.usuario.id, 'atendimento.historico_limpo', { apagados });
  res.json({ sucesso: true, dados: { apagados } });
}


function exigirTextoFluxo(valor, campo) {
  if (typeof valor !== 'string' || !valor.trim() || valor.trim().length > 1000) {
    throw new ErroHttp(400, `Informe ${campo.toLowerCase()}.`, 'CAMPO_OBRIGATORIO');
  }
  return valor.trim();
}

// Fluxos da farmácia e do repouso são operados dentro do acesso do médico.
async function listarFluxos(req, res) {
  res.json({ sucesso: true, dados: await atendimentoModel.listarFluxos() });
}

async function confirmarFarmacia(req, res) {
  const id = exigirId(req.params.id, 'Fluxo');
  const fluxo = await atendimentoModel.buscarFluxo(id);
  if (!fluxo || fluxo.etapa !== 'farmacia') throw new ErroHttp(404, 'Paciente não está aguardando na farmácia.', 'NAO_ENCONTRADO');
  if (!(await atendimentoModel.atualizarEtapaFluxo(id, 'repouso'))) throw new ErroHttp(409, 'Não foi possível encaminhar para o repouso.', 'ETAPA_INVALIDA');
  res.json({ sucesso: true });
}

async function finalizarRepouso(req, res) {
  const id = exigirId(req.params.id, 'Fluxo');
  const fluxo = await atendimentoModel.buscarFluxo(id);
  if (!fluxo || fluxo.etapa !== 'repouso') throw new ErroHttp(404, 'Paciente não está em repouso.', 'NAO_ENCONTRADO');
  if (!(await atendimentoModel.atualizarEtapaFluxo(id, 'recepcao'))) throw new ErroHttp(409, 'Não foi possível liberar o paciente.', 'ETAPA_INVALIDA');
  res.json({ sucesso: true });
}

async function devolverParaFila(req, res) {
  const id = exigirId(req.params.id, 'Fluxo');
  const fluxo = await atendimentoModel.buscarFluxo(id);
  if (!fluxo || fluxo.etapa !== 'recepcao') throw new ErroHttp(404, 'Paciente não está aguardando retorno na recepção.', 'NAO_ENCONTRADO');
  const criado = await pool.transacao((db) => atendimentoModel.criarRetornoFila(fluxo, db));
  res.status(201).json({ sucesso: true, dados: { atendimento_id: criado && criado.id } });
}

module.exports = { listar, encaminhar, meuHistorico, filaDoMedico, iniciar, encerrar, limparHistorico, listarFluxos, confirmarFarmacia, finalizarRepouso, devolverParaFila };
