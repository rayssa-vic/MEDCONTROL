// Comparação de rostos feita no SERVIDOR.
// O navegador (face-api.js) converte o rosto em um "descritor" (128 números).
// Mesma pessoa => descritores próximos; pessoas diferentes => distantes (distância euclidiana).
// Os descritores guardados NUNCA voltam ao navegador, então ninguém forja um ponto sem o rosto certo.
const TAMANHO_DESCRITOR = 128;

function validarDescritor(d) {
  return Array.isArray(d) && d.length === TAMANHO_DESCRITOR &&
    d.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 10);
}

function distancia(a, b) {
  let soma = 0;
  for (let i = 0; i < TAMANHO_DESCRITOR; i++) {
    const diff = a[i] - b[i];
    soma += diff * diff;
  }
  return Math.sqrt(soma);
}

function menorDistancia(descritor, amostras) {
  if (!amostras || amostras.length === 0) return Infinity;
  return Math.min(...amostras.map((amostra) => distancia(descritor, amostra)));
}

// Identificação 1:N. candidatos: [{ id, amostras: [descritor, ...] }]
// Retorna { id, distancia } ou null (ninguém bateu, ou dúvida entre dois candidatos quase iguais).
function identificar(descritor, candidatos, limite, margem = 0.04) {
  const ranking = candidatos
    .map((c) => ({ id: c.id, distancia: menorDistancia(descritor, c.amostras) }))
    .sort((x, y) => x.distancia - y.distancia);
  const melhor = ranking[0];
  if (!melhor || melhor.distancia >= limite) return null;
  const segundo = ranking[1];
  if (segundo && segundo.distancia - melhor.distancia < margem) return null;
  return melhor;
}

module.exports = { TAMANHO_DESCRITOR, validarDescritor, distancia, menorDistancia, identificar };
