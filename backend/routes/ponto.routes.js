const express = require('express');
const router = express.Router();
const c = require('../controllers/ponto.controller');
const { asyncHandler } = require('../utils/erros');
const { autenticar, autorizar } = require('../middleware/auth.middleware');
const { criarLimitador } = require('../middleware/rateLimit.middleware');

// 10 tentativas de rosto a cada 5 min por médico
const limitarBiometria = criarLimitador({
  janelaMs: 5 * 60 * 1000, max: 10, chave: (req) => `u${req.usuario.id}`,
  mensagem: 'Muitas tentativas de biometria. Aguarde alguns minutos.',
});

router.use(autenticar);
router.get('/status', autorizar('medico'), asyncHandler(c.status));
router.post('/bater', autorizar('medico'), limitarBiometria, asyncHandler(c.bater));
router.get('/', autorizar('recepcao', 'admin'), asyncHandler(c.listar));

module.exports = router;
