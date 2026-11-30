// Lê e VALIDA as variáveis de ambiente na partida: se algo obrigatório faltar,
// o servidor para na hora com uma mensagem clara.
require('dotenv').config();

function obrigatoria(nome) {
  const valor = process.env[nome];
  if (!valor || !valor.trim()) {
    console.error(`[config] Variável ausente: ${nome}. Copie ".env.example" para ".env" e preencha.`);
    process.exit(1);
  }
  return valor.trim();
}

const env = {
  NODE_ENV: process.env.NODE_ENV || 'development',
  PORT: Number(process.env.PORT) || 3000,
  DATABASE_URL: obrigatoria('DATABASE_URL'),
  JWT_SECRET: obrigatoria('JWT_SECRET'),
  JWT_EXPIRA_EM: process.env.JWT_EXPIRA_EM || '8h',
  FACE_THRESHOLD: Number(process.env.FACE_THRESHOLD) || 0.55,
  CORS_ORIGIN: (process.env.CORS_ORIGIN || '').trim(),
  FUSO_UNIDADE: process.env.FUSO_UNIDADE || 'America/Recife',
  NOME_UNIDADE: process.env.NOME_UNIDADE || 'Unidade de Pronto Atendimento',
};

if (env.JWT_SECRET.length < 32) {
  console.error('[config] JWT_SECRET precisa ter pelo menos 32 caracteres.');
  process.exit(1);
}
if (!(env.FACE_THRESHOLD > 0 && env.FACE_THRESHOLD < 1)) {
  console.error('[config] FACE_THRESHOLD deve estar entre 0 e 1 (ex.: 0.55).');
  process.exit(1);
}

module.exports = env;
