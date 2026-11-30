// Cria (ou redefine a senha de) o primeiro usuário. Configure SEED_* no .env e rode: npm run seed
const bcrypt = require('bcrypt');
const pool = require('../backend/config/db');

async function main() {
  const nome = (process.env.SEED_NOME || 'Administrador').trim();
  const login = (process.env.SEED_LOGIN || 'admin').trim().toLowerCase();
  const senha = process.env.SEED_SENHA || '';
  const perfil = (process.env.SEED_PERFIL || 'admin').trim();

  if (!['admin', 'recepcao'].includes(perfil)) throw new Error('SEED_PERFIL deve ser "admin" ou "recepcao".');
  if (senha.length < 8 || senha.length > 72) throw new Error('Defina SEED_SENHA no .env com 8 a 72 caracteres.');

  const senhaHash = await bcrypt.hash(senha, 10);
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nome, login, senha_hash, perfil) VALUES ($1, $2, $3, $4)
     ON CONFLICT (login) DO UPDATE SET senha_hash = EXCLUDED.senha_hash, nome = EXCLUDED.nome, ativo = TRUE
     RETURNING id, (xmax = 0) AS criado`, [nome, login, senhaHash, perfil]);

  console.log(rows[0].criado ? `Usuário "${login}" (${perfil}) criado com sucesso.` : `Usuário "${login}" já existia: senha redefinida.`);
}

main()
  .catch((err) => { console.error('Erro no seed:', err.message); process.exitCode = 1; })
  .finally(() => pool.end());
