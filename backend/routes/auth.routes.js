const express = require('express');
const router = express.Router();
const c = require('../controllers/auth.controller');
const { asyncHandler } = require('../utils/erros');
const { autenticar } = require('../middleware/auth.middleware');
const { criarLimitador } = require('../middleware/rateLimit.middleware');

// 8 tentativas a cada 10 min, por (computador + usuário)
const limitarLogin = criarLimitador({
  janelaMs: 10 * 60 * 1000,
  max: 8,
  chave: (req) => `${req.ip}|${String((req.body && (req.body.login || req.body.medico_id)) || '').toLowerCase()}`,
});

const limitarSetup = criarLimitador({ janelaMs: 10 * 60 * 1000, max: 10, chave: (req) => `setup|${req.ip}` });

router.get('/setup', asyncHandler(c.statusSetup));
router.post('/primeiro-acesso', limitarSetup, asyncHandler(c.primeiroAcesso));
router.post('/login', limitarLogin, asyncHandler(c.login));
router.post('/login-medico', limitarLogin, asyncHandler(c.loginMedico));
router.get('/medicos', asyncHandler(c.listarMedicosLogin));
router.get('/me', autenticar, asyncHandler(c.me));

module.exports = router;
