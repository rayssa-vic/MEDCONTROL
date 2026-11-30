const express = require('express');
const router = express.Router();
const c = require('../controllers/atendimentos.controller');
const { asyncHandler } = require('../utils/erros');
const { autenticar, autorizar } = require('../middleware/auth.middleware');
const { criarLimitador } = require('../middleware/rateLimit.middleware');

const limitarBiometria = criarLimitador({
  janelaMs: 5 * 60 * 1000, max: 20, chave: (req) => `u${req.usuario.id}`,
  mensagem: 'Muitas tentativas de biometria. Aguarde alguns minutos.',
});

router.use(autenticar);

// Recepção
router.get('/', autorizar('recepcao', 'admin'), asyncHandler(c.listar));
router.post('/', autorizar('recepcao', 'admin'), asyncHandler(c.encaminhar));
router.delete('/historico', autorizar('recepcao', 'admin'), asyncHandler(c.limparHistorico));

// Médico
router.get('/fila', autorizar('medico'), asyncHandler(c.filaDoMedico));
router.get('/meu-historico', autorizar('medico'), asyncHandler(c.meuHistorico));
router.get('/fluxos', autorizar('medico'), asyncHandler(c.listarFluxos));
router.post('/fluxos/:id/farmacia-concluida', autorizar('medico'), asyncHandler(c.confirmarFarmacia));
router.post('/fluxos/:id/repouso-concluido', autorizar('medico'), asyncHandler(c.finalizarRepouso));
router.post('/fluxos/:id/retornar-fila', autorizar('recepcao', 'admin'), asyncHandler(c.devolverParaFila));
router.post('/:id/iniciar', autorizar('medico'), asyncHandler(c.iniciar));
router.post('/:id/encerrar', autorizar('medico'), limitarBiometria, asyncHandler(c.encerrar));

module.exports = router;
