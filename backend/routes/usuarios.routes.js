const express = require('express');
const router = express.Router();
const c = require('../controllers/usuarios.controller');
const { asyncHandler } = require('../utils/erros');
const { autenticar, autorizar } = require('../middleware/auth.middleware');

router.use(autenticar, autorizar('admin'));
router.get('/', asyncHandler(c.listar));
router.post('/', asyncHandler(c.criar));
router.delete('/:id', asyncHandler(c.remover));

module.exports = router;
