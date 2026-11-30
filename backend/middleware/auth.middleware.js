// Autenticação (quem é você?) e autorização (o que pode fazer?)
const jwt = require('jsonwebtoken');
const env = require('../config/env');
const usuarioModel = require('../models/usuario.model');

function naoAutenticado(res, erro, codigo) {
  return res.status(401).json({ sucesso: false, erro, codigo });
}

// Confere o token E consulta o banco: se o usuário foi desativado (ex.: médico removido),
// o acesso cai na mesma hora, sem esperar o token expirar.
async function autenticar(req, res, next) {
  try {
    const cabecalho = req.headers.authorization || '';
    if (!cabecalho.startsWith('Bearer ')) return naoAutenticado(res, 'Faça login para continuar.', 'NAO_AUTENTICADO');

    let payload;
    try {
      payload = jwt.verify(cabecalho.slice(7), env.JWT_SECRET, { algorithms: ['HS256'] });
    } catch (_) {
      return naoAutenticado(res, 'Sessão expirada ou inválida. Faça login novamente.', 'SESSAO_INVALIDA');
    }

    const id = Number(payload.sub);
    const usuario = Number.isInteger(id) ? await usuarioModel.buscarAtivoPorId(id) : null;
    if (!usuario) return naoAutenticado(res, 'Sessão expirada ou inválida. Faça login novamente.', 'SESSAO_INVALIDA');

    req.usuario = usuario;
    next();
  } catch (err) {
    next(err);
  }
}

// Uso: router.get('/x', autenticar, autorizar('recepcao', 'admin'), controller)
function autorizar(...perfis) {
  return (req, res, next) => {
    if (req.usuario && perfis.includes(req.usuario.perfil)) return next();
    res.status(403).json({ sucesso: false, erro: 'Você não tem permissão para esta ação.', codigo: 'SEM_PERMISSAO' });
  };
}

module.exports = { autenticar, autorizar };
