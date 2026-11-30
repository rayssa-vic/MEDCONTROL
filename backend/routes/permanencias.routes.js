const express = require('express');
const router = express.Router();
const c = require('../controllers/permanencias.controller');
const { asyncHandler } = require('../utils/erros');
const { autenticar, autorizar } = require('../middleware/auth.middleware');

router.use(autenticar, autorizar('recepcao', 'admin'));
router.get('/', asyncHandler(c.listar));
router.post('/chegada', asyncHandler(c.registrarChegada));
router.post('/saida-facial', asyncHandler(c.registrarSaidaFacial));
router.post('/:id/saida', asyncHandler(c.registrarSaida));
router.delete('/:id', asyncHandler(c.excluir));

module.exports = router;
