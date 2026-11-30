// Tratamento central de erros — toda falha cai aqui
const env = require('../config/env');

function naoEncontrado(req, res) {
  res.status(404).json({ sucesso: false, erro: 'Rota não encontrada.', codigo: 'NAO_ENCONTRADO' });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ sucesso: false, erro: 'Requisição inválida (JSON malformado).', codigo: 'VALIDACAO' });
  }
  if (err.type === 'entity.too.large') {
    return res.status(413).json({ sucesso: false, erro: 'Requisição grande demais.', codigo: 'VALIDACAO' });
  }
  if (err.status && err.status < 500) {
    return res.status(err.status).json({ sucesso: false, erro: err.message, codigo: err.codigo });
  }
  if (err.code === '23505') {
    return res.status(409).json({ sucesso: false, erro: 'Registro duplicado ou já em andamento.', codigo: 'CONFLITO' });
  }
  if (err.code === '23503') {
    return res.status(409).json({ sucesso: false, erro: 'Este registro está vinculado a outros dados.', codigo: 'CONFLITO' });
  }
  if (err.code === '22P02' || err.code === '22007' || err.code === '22008') {
    return res.status(400).json({ sucesso: false, erro: 'Dados em formato inválido.', codigo: 'VALIDACAO' });
  }
  console.error('[erro]', req.method, req.originalUrl, err);
  res.status(500).json({
    sucesso: false,
    erro: env.NODE_ENV === 'production' ? 'Erro interno no servidor.' : `Erro interno: ${err.message}`,
    codigo: 'ERRO_INTERNO',
  });
}

module.exports = { errorHandler, naoEncontrado };
