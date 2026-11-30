const { ErroHttp } = require('./erros');

function invalido(mensagem) {
  return new ErroHttp(400, mensagem, 'VALIDACAO');
}

function exigirTexto(valor, campo, min, max) {
  const texto = typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '';
  if (texto.length < min || texto.length > max) {
    throw invalido(`${campo} deve ter entre ${min} e ${max} caracteres.`);
  }
  return texto;
}

function exigirId(valor, campo) {
  const n = Number(valor);
  if (!Number.isInteger(n) || n <= 0) throw invalido(`${campo} inválido.`);
  return n;
}

function exigirDaLista(valor, lista, campo) {
  if (typeof valor !== 'string' || !lista.includes(valor)) throw invalido(`${campo} inválido.`);
  return valor;
}

// AAAA-MM-DD, existente e não futura
function exigirDataNascimento(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) throw invalido('Data de nascimento inválida.');
  const data = new Date(`${valor}T00:00:00Z`);
  const existe = !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor;
  if (!existe || data > new Date() || data.getUTCFullYear() < 1900) throw invalido('Data de nascimento inválida.');
  return valor;
}

// Documento é opcional; guarda só letras e números
function normalizarDocumento(valor) {
  if (valor === undefined || valor === null || valor === '') return null;
  const limpo = String(valor).replace(/[^0-9A-Za-z]/g, '');
  if (!limpo) return null;
  if (limpo.length < 5 || limpo.length > 20) throw invalido('Documento inválido.');
  return limpo.toUpperCase();
}

// CRM no formato 123456-PE
function normalizarCrm(valor) {
  const limpo = typeof valor === 'string' ? valor.replace(/\s+/g, '').toUpperCase() : '';
  const m = limpo.match(/^(\d{3,10})-?([A-Z]{2})$/);
  if (!m) throw invalido('CRM inválido. Use o formato 123456-PE.');
  return `${m[1]}-${m[2]}`;
}

// Nome de usuário: minúsculas, números, ponto, hífen e _
function exigirLogin(valor) {
  const login = typeof valor === 'string' ? valor.trim().toLowerCase() : '';
  if (!/^[a-z0-9._-]{3,60}$/.test(login)) {
    throw invalido('Usuário deve ter de 3 a 60 caracteres: letras, números, ponto, hífen ou _.');
  }
  return login;
}

function exigirSenha(valor) {
  if (typeof valor !== 'string' || valor.length < 8 || valor.length > 72) {
    throw invalido('A senha deve ter entre 8 e 72 caracteres.');
  }
  return valor;
}

module.exports = { exigirLogin, exigirSenha, exigirTexto, exigirId, exigirDaLista, exigirDataNascimento, normalizarDocumento, normalizarCrm };
