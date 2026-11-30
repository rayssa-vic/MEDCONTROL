// Contas de acesso da recepção/administração (só o administrador gerencia)
const bcrypt = require('bcrypt');
const pool = require('../config/db');
const usuarioModel = require('../models/usuario.model');
const auditoria = require('../models/auditoria.model');
const { ErroHttp } = require('../utils/erros');
const { exigirTexto, exigirLogin, exigirSenha, exigirId, exigirDaLista } = require('../utils/validacao');

async function listar(req, res) {
  res.json({ sucesso: true, dados: await usuarioModel.listarAdministrativos() });
}

// POST /api/usuarios { nome, login, senha, perfil }
async function criar(req, res) {
  const nome = exigirTexto(req.body.nome, 'Nome', 3, 150);
  const login = exigirLogin(req.body.login);
  const senha = exigirSenha(req.body.senha);
  const perfil = exigirDaLista(req.body.perfil, ['recepcao', 'admin'], 'Perfil');

  if (await usuarioModel.existeLogin(login)) {
    throw new ErroHttp(409, 'Este nome de usuário já existe.', 'LOGIN_DUPLICADO');
  }
  const senhaHash = await bcrypt.hash(senha, 10);
  const usuario = await usuarioModel.criar({ nome, login, senhaHash, perfil });
  await auditoria.registrar(req.usuario.id, 'usuario.criado', { usuario_id: usuario.id, perfil });
  res.status(201).json({ sucesso: true, dados: { id: usuario.id } });
}

// DELETE /api/usuarios/:id — inativa o acesso
async function remover(req, res) {
  const id = exigirId(req.params.id, 'Usuário');
  if (id === req.usuario.id) throw new ErroHttp(400, 'Você não pode remover o seu próprio acesso.', 'VALIDACAO');

  await pool.transacao(async (db) => {
    const alvo = await usuarioModel.buscarAtivoPorId(id, db);
    if (!alvo || !['admin', 'recepcao'].includes(alvo.perfil)) throw new ErroHttp(404, 'Usuário não encontrado.', 'NAO_ENCONTRADO');
    if (alvo.perfil === 'admin' && (await usuarioModel.contarAdminsAtivos(db)) <= 1) {
      throw new ErroHttp(409, 'Não é possível remover o último administrador.', 'ULTIMO_ADMIN');
    }
    await usuarioModel.inativar(id, db);
    await auditoria.registrar(req.usuario.id, 'usuario.removido', { usuario_id: id }, db);
  });

  res.json({ sucesso: true });
}

module.exports = { listar, criar, remover };
