// MEDCONTROL — servidor Express (ponto de entrada)
const path = require('path');
const express = require('express');
const cors = require('cors');

const env = require('./config/env');
const pool = require('./config/db');
const { ESPECIALIDADES, MOTIVOS, DESTINOS } = require('./config/constantes');
const { errorHandler, naoEncontrado } = require('./middleware/errorHandler.middleware');

const app = express();
app.set('trust proxy', 1); // atrás de proxy (Vercel etc.) o req.ip fica correto
app.disable('x-powered-by');

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()', // câmera é necessária à biometria
  });
  next();
});

// O front-end é servido por este mesmo servidor (sem CORS). Só use CORS_ORIGIN se ele ficar em outro endereço.
if (env.CORS_ORIGIN) app.use(cors({ origin: env.CORS_ORIGIN.split(',').map((o) => o.trim()) }));

app.use(express.json({ limit: '100kb' }));

// ---------------- API ----------------
app.get('/api/status', (req, res) => res.json({ sucesso: true, mensagem: 'MedControl no ar!' }));

app.get('/api/config', (req, res) => {
  res.json({ sucesso: true, dados: { unidade: env.NOME_UNIDADE, especialidades: ESPECIALIDADES, motivos: MOTIVOS, destinos: DESTINOS } });
});

app.use('/api/auth', require('./routes/auth.routes'));
app.use('/api/usuarios', require('./routes/usuarios.routes'));
app.use('/api/medicos', require('./routes/medicos.routes'));
app.use('/api/permanencias', require('./routes/permanencias.routes'));
app.use('/api/atendimentos', require('./routes/atendimentos.routes'));
app.use('/api/ponto', require('./routes/ponto.routes'));
app.use('/api', naoEncontrado);

// ---------------- Front-end ----------------
app.use(express.static(path.join(__dirname, '..', 'frontend')));

app.use(errorHandler);

if (require.main === module) {
  app.listen(env.PORT, () => {
    console.log(`MedControl rodando em http://localhost:${env.PORT}`);
    pool.query('SELECT NOW() AS agora')
      .then((r) => console.log('Banco de dados conectado:', r.rows[0].agora.toISOString()))
      .catch((err) => console.error('ERRO ao conectar no banco de dados:', err.message));
  });
}

module.exports = app;
