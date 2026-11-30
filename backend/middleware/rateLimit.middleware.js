// Limitador de tentativas (contra adivinhar senha/PIN). Contagem em memória:
// suficiente para um servidor; com várias instâncias, troque por Redis.
function criarLimitador({ janelaMs, max, chave, mensagem }) {
  const registros = new Map();
  const limpeza = setInterval(() => {
    const agora = Date.now();
    for (const [k, r] of registros) if (r.expiraEm <= agora) registros.delete(k);
  }, janelaMs);
  limpeza.unref();

  return function limitador(req, res, next) {
    const k = chave(req);
    const agora = Date.now();
    let r = registros.get(k);
    if (!r || r.expiraEm <= agora) {
      r = { contagem: 0, expiraEm: agora + janelaMs };
      registros.set(k, r);
    }
    r.contagem += 1;
    if (r.contagem > max) {
      const segundos = Math.ceil((r.expiraEm - agora) / 1000);
      res.set('Retry-After', String(segundos));
      return res.status(429).json({
        sucesso: false,
        erro: mensagem || `Muitas tentativas. Tente novamente em ${Math.ceil(segundos / 60)} min.`,
        codigo: 'MUITAS_TENTATIVAS',
      });
    }
    req.zerarLimite = () => registros.delete(k); // login correto zera o contador
    next();
  };
}

module.exports = { criarLimitador };
