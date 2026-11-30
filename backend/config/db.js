// Conexão com o PostgreSQL (pool). O SSL do Neon vem da própria DATABASE_URL (?sslmode=require).
const env = require('./env');

// Padrão: driver "pg" (porta 5432). Se a rede bloquear a porta 5432, defina DB_DRIVER=neon-ws no .env:
// aí a conexão vai por WebSocket na porta 443 (a mesma dos sites), que quase nenhuma rede bloqueia.
let Pool;
if (process.env.DB_DRIVER === 'neon-ws') {
  const neon = require('@neondatabase/serverless');
  neon.neonConfig.webSocketConstructor = require('ws');
  Pool = neon.Pool;
} else {
  Pool = require('pg').Pool;
}

const pool = new Pool({
  connectionString: env.DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 30000, // o Neon gratuito "dorme" e pode levar alguns segundos para acordar
});

pool.on('error', (err) => {
  console.error('[db] Erro em conexão ociosa do pool:', err.message);
});

// Várias queries como UMA transação: ou tudo é gravado, ou nada.
//   await pool.transacao(async (db) => { await db.query(...); });
pool.transacao = async function transacao(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await fn(client);
    await client.query('COMMIT');
    return resultado;
  } catch (err) {
    try { await client.query('ROLLBACK'); } catch (_) { /* conexão já caiu */ }
    throw err;
  } finally {
    client.release();
  }
};

module.exports = pool;
