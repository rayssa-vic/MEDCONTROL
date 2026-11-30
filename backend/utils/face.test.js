// Rode com:  npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const { validarDescritor, distancia, menorDistancia, identificar } = require('./face');

function rosto(semente, ruido = 0) {
  return Array.from({ length: 128 }, (_, i) =>
    Math.sin(semente * 997 + i * 13.7) * 0.15 + Math.cos(semente * 31 + i * 7.1) * ruido);
}

test('descritor válido tem 128 números finitos', () => {
  assert.equal(validarDescritor(rosto(1)), true);
});
test('descritor inválido é rejeitado', () => {
  assert.equal(validarDescritor(rosto(1).slice(0, 127)), false);
  assert.equal(validarDescritor('abc'), false);
  assert.equal(validarDescritor(null), false);
  assert.equal(validarDescritor([...rosto(1).slice(0, 127), NaN]), false);
  assert.equal(validarDescritor([...rosto(1).slice(0, 127), '0.1']), false);
  assert.equal(validarDescritor([...rosto(1).slice(0, 127), 99]), false);
});
test('distância de um rosto para ele mesmo é zero', () => {
  assert.equal(distancia(rosto(1), rosto(1)), 0);
});
test('mesma pessoa fica abaixo do limite; pessoas diferentes ficam acima', () => {
  assert.ok(distancia(rosto(1), rosto(1, 0.01)) < 0.55);
  assert.ok(distancia(rosto(1), rosto(2)) > 0.55);
});
test('menorDistancia sem amostras retorna Infinity', () => {
  assert.equal(menorDistancia(rosto(1), []), Infinity);
});
test('identificar encontra a pessoa certa entre vários', () => {
  const c = [{ id: 10, amostras: [rosto(1)] }, { id: 20, amostras: [rosto(2)] }, { id: 30, amostras: [rosto(3)] }];
  assert.equal(identificar(rosto(2, 0.01), c, 0.55).id, 20);
});
test('identificar retorna null quando ninguém se parece', () => {
  assert.equal(identificar(rosto(99), [{ id: 10, amostras: [rosto(1)] }, { id: 20, amostras: [rosto(2)] }], 0.55), null);
});
test('identificar retorna null quando há dúvida entre dois candidatos quase idênticos', () => {
  assert.equal(identificar(rosto(5), [{ id: 1, amostras: [rosto(5, 0.005)] }, { id: 2, amostras: [rosto(5, 0.006)] }], 0.55), null);
});
test('identificar com lista vazia retorna null', () => {
  assert.equal(identificar(rosto(1), [], 0.55), null);
});
