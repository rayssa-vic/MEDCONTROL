// Login (recepção/admin e médico) + dados do usuário logado
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const usuarioModel = require('../models/usuario.model');
const medicoModel = require('../models/medico.model');
const auditoria = require('../models/auditoria.model');
const { ErroHttp } = require('../utils/erros');
const pool = require('../config/db');
const { exigirId, exigirLogin, exigirSenha, exigirTexto } = require('../utils/validacao');

// Se o usuário não existe, comparamos com um hash falso mesmo assim: o tempo de
// resposta fica igual e ninguém descobre quais logins existem.
const HASH_FALSO = bcrypt.hashSync('senha-falsa-para-igualar-tempo', 10);

async function conferirSenha(senha, hash) {
  const texto = typeof senha === 'string' && senha.length > 0 && senha.length <= 72 ? senha : '';
  const confere = await bcrypt.compare(texto, hash || HASH_FALSO);
  return Boolean(hash) && texto !== '' && confere;
}

function emitirToken(usuarioId) {
  return jwt.sign({ sub: String(usuarioId) }, env.JWT_SECRET, { algorithm: 'HS256', expiresIn: env.JWT_EXPIRA_EM });
}

const credenciaisInvalidas = () => new ErroHttp(401, 'Usuário ou senha inválidos.', 'CREDENCIAIS_INVALIDAS');

function respostaLogin(res, usuario) {
  res.json({ sucesso: true, dados: { token: emitirToken(usuario.id), usuario: { id: usuario.id, nome: usuario.nome, perfil: usuario.perfil } } });
}

// POST /api/auth/login  { login, senha }
async function login(req, res) {
  const informado = typeof req.body.login === 'string' ? req.body.login.trim().toLowerCase() : '';
  const usuario = informado ? await usuarioModel.buscarPorLogin(informado, ['recepcao', 'admin']) : null;

  if (!(await conferirSenha(req.body.senha, usuario && usuario.senha_hash))) {
    await auditoria.registrar(null, 'login.falha', { login: informado.slice(0, 60), ip: req.ip });
    throw credenciaisInvalidas();
  }
  if (req.zerarLimite) req.zerarLimite();
  respostaLogin(res, usuario);
}

// POST /api/auth/login-medico  { medico_id, senha }
async function loginMedico(req, res) {
  const medicoId = exigirId(req.body.medico_id, 'Médico');
  const usuario = await usuarioModel.buscarPorMedicoId(medicoId);

  if (!(await conferirSenha(req.body.senha, usuario && usuario.senha_hash))) {
    await auditoria.registrar(null, 'login.falha', { medico_id: medicoId, ip: req.ip });
    throw credenciaisInvalidas();
  }
  if (req.zerarLimite) req.zerarLimite();
  respostaLogin(res, usuario);
}

// GET /api/auth/medicos — só id, nome e especialidade, para a tela de login
async function listarMedicosLogin(req, res) {
  res.json({ sucesso: true, dados: await medicoModel.listarParaLogin() });
}

// GET /api/auth/me
async function me(req, res) {
  const { id, nome, perfil, medico_id, crm, especialidade } = req.usuario;
  res.json({ sucesso: true, dados: { id, nome, perfil, medico_id, crm, especialidade } });
}

// GET /api/auth/setup — a tela de login pergunta se o sistema ainda precisa do primeiro administrador
async function statusSetup(req, res) {
  res.json({ sucesso: true, dados: { precisa_configurar: (await usuarioModel.contarAcessoAdministrativo()) === 0 } });
}

// POST /api/auth/primeiro-acesso { nome, login, senha }
// Só funciona enquanto NÃO existe nenhum usuário da recepção/admin.
async function primeiroAcesso(req, res) {
  const nome = exigirTexto(req.body.nome, 'Nome', 3, 150);
  const login = exigirLogin(req.body.login);
  const senha = exigirSenha(req.body.senha);
  const senhaHash = await bcrypt.hash(senha, 10);

  const usuario = await pool.transacao(async (db) => {
    // Trava: se duas pessoas tentarem ao mesmo tempo, só a primeira consegue
    await db.query('SELECT pg_advisory_xact_lock(7001)');
    if ((await usuarioModel.contarAcessoAdministrativo(db)) > 0) {
      throw new ErroHttp(403, 'O sistema já foi configurado. Entre com seu usuário e senha.', 'JA_CONFIGURADO');
    }
    if (await usuarioModel.existeLogin(login, db)) {
      throw new ErroHttp(409, 'Este nome de usuário já existe.', 'LOGIN_DUPLICADO');
    }
    const criado = await usuarioModel.criar({ nome, login, senhaHash, perfil: 'admin' }, db);
    await auditoria.registrar(criado.id, 'sistema.primeiro_acesso', { login }, db);
    return criado;
  });

  respostaLogin(res, usuario);
}

module.exports = { login, loginMedico, listarMedicosLogin, me, statusSetup, primeiroAcesso };
