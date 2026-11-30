// Erro "esperado" (validação/regra de negócio): vira resposta 4xx com a mensagem para o usuário.
class ErroHttp extends Error {
  constructor(status, mensagem, codigo) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

// O Express 4 não captura erros de funções async sozinho; este "embrulho" repassa ao middleware de erros.
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

module.exports = { ErroHttp, asyncHandler };
