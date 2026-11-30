// Listas dos formulários. O front-end busca em /api/config; para incluir uma
// especialidade nova, edite AQUI.
const ESPECIALIDADES = ['Clínico Geral', 'Pediatria', 'Ortopedia', 'Cardiologia'];
const MOTIVOS = ['Febre / Mal-estar', 'Dor / Desconforto', 'Queda / Trauma', 'Problema Respiratório', 'Outro'];

// Destino do paciente quando o médico encerra o atendimento
const DESTINOS = [
  { codigo: 'alta', rotulo: 'Alta (sem encaminhamento)' },
  { codigo: 'farmacia', rotulo: 'Farmácia (precisa de medicação)' },
  { codigo: 'retorno', rotulo: 'Retorno (nova avaliação)' },
];

module.exports = { ESPECIALIDADES, MOTIVOS, DESTINOS };
