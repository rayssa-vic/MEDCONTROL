// =====================================================
// Recepção — tudo pela API (os dados ficam no banco, não no navegador)
// =====================================================
let eu = null;
let config = { unidade: '', especialidades: [], motivos: [], destinos: [] };
let estado = { permanencias: [], presentes: 0, fluxos: {}, atendimentos: [], medicos: [] };
let docFace = null; // descritor do rosto do médico em cadastro (fica só na memória)

const TITULOS = { painel: 'Gestão da Recepção', pacientes: 'Pacientes na Unidade', atendimentos: 'Atendimentos e Histórico', ponto: 'Registro de Ponto', cadmedico: 'Equipe Médica' };

async function iniciarPagina() {
  eu = await exigirPerfil(['recepcao', 'admin']);
  if (!eu) return;

  $('userNome').textContent = eu.nome;
  $('userAvatar').textContent = iniciais(eu.nome);
  $('userPerfil').textContent = eu.perfil === 'admin' ? 'Administrador' : 'Atendimento Geral';

  try {
    config = await api('/config');
    $('unitName').textContent = config.unidade;
    preencherSelects();
  } catch (e) { toast(e.message); }

  const hoje = new Date().toLocaleDateString('sv-SE');
  const semana = new Date(Date.now() - 7 * 24 * 3600 * 1000).toLocaleDateString('sv-SE');
  $('pontoDe').value = semana;
  $('pontoAte').value = hoje;

  configurarNavegacao();
  await render(false);
  Engine.init();
  // Vários computadores usam o sistema juntos: atualiza sozinho a cada 10s
  setInterval(() => { if (document.visibilityState === 'visible') render(true); }, 10000);
}

function preencherSelects() {
  const opcoes = (lista) => lista.map((x) => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  if (config.especialidades.length) {
    $('patientSpec').innerHTML = opcoes(config.especialidades);
    $('docSpec').innerHTML = opcoes(config.especialidades);
  }
  if (config.motivos.length) {
    $('patientReason').innerHTML = '<option value="">Selecione o sintoma</option>' + opcoes(config.motivos);
  }
}

function configurarNavegacao() {
  document.querySelectorAll('.nav').forEach((n) => {
    n.addEventListener('click', () => {
      if (!n.dataset.page) return;
      document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
      document.querySelectorAll('.nav').forEach((x) => x.classList.remove('active'));
      $(`page-${n.dataset.page}`).classList.add('active');
      n.classList.add('active');
      $('crumb').textContent = TITULOS[n.dataset.page] || '';
      if (n.dataset.page === 'ponto') carregarPonto();
      $('sidebar').classList.remove('open');
    });
  });
  $('menuBtn').addEventListener('click', () => $('sidebar').classList.toggle('open'));
}

// Busca tudo o que as telas precisam e redesenha
async function render(silencioso) {
  try {
    const [pm, atendimentos, medicos] = await Promise.all([api('/permanencias'), api('/atendimentos'), api('/medicos')]);
    estado = { ...pm, atendimentos, medicos };
    renderPacientes();
    renderVisitas();
    renderMedicos();
    renderPainel();
  } catch (e) {
    if (!silencioso) toast(e.message);
  }
}

// ---------------- Pacientes ----------------
async function registerPatient() {
  const nome = $('patientName').value.trim();
  const nascimento = $('patientBirth').value;
  const motivo = $('patientReason').value;
  if (!nome || !nascimento || !motivo) return toast('Preencha os campos obrigatórios (*).');

  try {
    await api('/permanencias/chegada', {
      metodo: 'POST',
      corpo: { nome, nascimento, documento: $('patientDoc').value, especialidade: $('patientSpec').value, motivo },
    });
    clearPatient();
    toast('Paciente registrado na unidade!');
    await render(true);
  } catch (e) {
    toast(e.message);
  }
}

function clearPatient() {
  $('patientName').value = '';
  $('patientBirth').value = '';
  $('patientDoc').value = '';
  $('patientReason').value = '';
}

function renderPacientes() {
  $('patientCountBadge').textContent = `${estado.presentes} Paciente(s) Presente(s)`;
  $('patientTable').innerHTML = estado.permanencias.map((p) => `<tr>
    <td><strong>${esc(p.nome)}</strong></td>
    <td><span class="badge">${esc(p.especialidade)}</span></td>
    <td><span class="pill ${esc(p.status.cor)}">${esc(p.status.rotulo)}</span></td>
    <td>${fmtTime(p.entrada)}</td>
    <td>
      ${p.status.codigo === 'retorno_recepcao' ? `<button class="primary btn-sm" onclick="retornarFila(${Number(p.id)})">Cadastrar retorno na fila</button>` : ''}
      ${!p.saida && p.status.codigo !== 'retorno_recepcao' ? `<button class="secondary btn-sm" onclick="depart(${Number(p.id)})">Dar Saída</button>` : ''}
      <button class="danger-btn btn-sm" onclick="deletePatient(${Number(p.id)})">Excluir</button>
    </td>
  </tr>`).join('') || '<tr><td colspan="5">Nenhum paciente registrado.</td></tr>';
}


async function retornarFila(permanenciaId) {
  const paciente = estado.permanencias.find(p => Number(p.id) === Number(permanenciaId));
  if (!paciente || !paciente.fluxo_id) return toast('Não foi possível localizar o fluxo de retorno.');
  try {
    await api(`/atendimentos/fluxos/${paciente.fluxo_id}/retornar-fila`, { metodo: 'POST' });
    toast('Paciente cadastrado novamente na fila do médico.');
  } catch (e) { toast(e.message); }
  await render(true);
}

async function depart(id) {
  try {
    await api(`/permanencias/${id}/saida`, { metodo: 'POST' });
    toast('Saída do paciente registrada.');
  } catch (e) { toast(e.message); }
  await render(true);
}

async function deletePatient(id) {
  if (!(await confirmBox('Excluir Paciente', 'Deseja remover este registro de paciente e seu atendimento? Se for a única passagem dele, o cadastro e a biometria também são apagados.'))) return;
  try {
    await api(`/permanencias/${id}`, { metodo: 'DELETE' });
    toast('Paciente excluído com sucesso.');
  } catch (e) { toast(e.message); }
  await render(true);
}

// ---------------- Atendimentos ----------------
const rotuloDestino = (codigo) => (config.destinos.find((d) => d.codigo === codigo) || {}).rotulo || '—';

function renderVisitas() {
  $('visitTable').innerHTML = estado.atendimentos.map((a) => `<tr>
    <td><strong>A-${Number(a.id)}</strong></td>
    <td>${esc(a.paciente_nome)} ${a.retorno ? '<span class="pill orange">Retorno</span>' : ''}</td>
    <td>${esc(a.especialidade)}</td>
    <td>${esc(a.medico_nome || 'Aguardando na Fila')}</td>
    <td>${fmtTime(a.inicio)}</td>
    <td>${fmtTime(a.fim)}</td>
    <td>${esc(a.destino ? rotuloDestino(a.destino) : '—')}</td>
    <td><span class="pill ${esc(a.status.cor)}">${esc(a.status.rotulo)}</span></td>
  </tr>`).join('') || '<tr><td colspan="8">Nenhum atendimento na fila.</td></tr>';
}

function openVisitModal() {
  // Quem pode ser encaminhado: está na unidade e não tem atendimento em aberto
  const candidatos = estado.permanencias.filter((p) => !p.saida && ['aguardando', 'encerrado', 'farmacia', 'repouso'].includes(p.status.codigo));
  if (!candidatos.length) return toast('Não há pacientes aguardando encaminhamento.');

  const opcoes = candidatos.map((p) => `<option value="${Number(p.id)}">${esc(p.nome)} (${esc(p.especialidade)})</option>`).join('');
  $('modalContent').innerHTML = `
    <h3>Encaminhar Paciente para Atendimento</h3>
    <div class="field" style="margin-top:15px;"><label>Selecione o Paciente</label><select id="vStay">${opcoes}</select></div>
    <div class="modal-actions" style="margin-top:20px;display:flex;justify-content:flex-end;gap:10px;">
      <button class="secondary" onclick="$('modalBackdrop').classList.remove('show')">Cancelar</button>
      <button class="primary" onclick="confirmVisitModal()">Confirmar Encaminhamento</button>
    </div>`;
  $('modalBackdrop').classList.add('show');
}

async function confirmVisitModal() {
  const permanenciaId = Number($('vStay').value);
  try {
    await api('/atendimentos', { metodo: 'POST', corpo: { permanencia_id: permanenciaId } });
    $('modalBackdrop').classList.remove('show');
    toast('Paciente encaminhado para a fila de atendimento!');
  } catch (e) { toast(e.message); }
  await render(true);
}

async function clearVisitsHistory() {
  if (!(await confirmBox('Limpar Histórico', 'Deseja apagar o histórico de atendimentos já encerrados? Os que estão em andamento são mantidos.'))) return;
  try {
    const r = await api('/atendimentos/historico', { metodo: 'DELETE' });
    toast(`Histórico limpo (${r.apagados} registro(s)).`);
  } catch (e) { toast(e.message); }
  await render(true);
}

// ---------------- Equipe médica ----------------
function renderMedicos() {
  $('doctorTable').innerHTML = estado.medicos.map((m) => `<tr>
    <td><strong>${esc(m.nome)}</strong></td>
    <td>${esc(m.crm)}</td>
    <td><span class="badge">${esc(m.especialidade)}</span></td>
    <td>${m.ponto_desde
      ? `<span class="pill green">Ponto Ativo</span><div class="hint">desde ${fmtTime(m.ponto_desde)}</div>`
      : '<span class="pill gray">Fora do Ponto</span>'}</td>
    <td><button class="danger-btn btn-sm" onclick="deleteDoctor(${Number(m.id)})">Excluir</button></td>
  </tr>`).join('') || '<tr><td colspan="5">Nenhum médico cadastrado.</td></tr>';
}

// O botão de capturar o rosto só libera depois do consentimento (LGPD)
function refreshDocConsent() {
  const ok = $('docConsent').checked;
  $('docFaceBtn').disabled = !ok;
  if (!ok) { docFace = null; $('docFaceStatus').textContent = 'Biometria não capturada'; }
}

async function captureDoctorFace() {
  const descritor = await captureFace('Cadastro de biometria do médico', 'Posicione o rosto do médico em frente à câmera.');
  if (!descritor) return;
  docFace = descritor;
  $('docFaceStatus').textContent = '✔ Biometria capturada';
}

async function registerDoctor() {
  const nome = $('docName').value.trim(), crm = $('docCrm').value.trim(), pin = $('docPin').value;
  if (!nome || !crm) return toast('Preencha o Nome e o CRM do médico.');
  if (pin.length < 4) return toast('O PIN do médico deve ter pelo menos 4 caracteres.');
  if (!$('docConsent').checked) return toast('É necessário o consentimento do médico para a biometria.');
  if (!docFace) return toast('Capture o rosto do médico antes de salvar.');

  try {
    await api('/medicos', {
      metodo: 'POST',
      corpo: { nome, crm, especialidade: $('docSpec').value, senha: pin, consentimento: true, descritor: docFace },
    });
    ['docName', 'docCrm', 'docPin'].forEach((id) => { $(id).value = ''; });
    $('docConsent').checked = false;
    refreshDocConsent();
    toast('Médico cadastrado com sucesso!');
    await render(true);
  } catch (e) {
    toast(e.message);
  }
}

async function deleteDoctor(id) {
  if (!(await confirmBox('Excluir Médico', 'Confirma a exclusão deste profissional? A biometria dele será apagada; o histórico de ponto é mantido.'))) return;
  try {
    await api(`/medicos/${id}`, { metodo: 'DELETE' });
    toast('Médico excluído.');
  } catch (e) { toast(e.message); }
  await render(true);
}

// ---------------- Registro de ponto ----------------
async function carregarPonto() {
  try {
    const r = await api(`/ponto?de=${encodeURIComponent($('pontoDe').value)}&ate=${encodeURIComponent($('pontoAte').value)}`);
    $('pontoTable').innerHTML = r.registros.map((p) => `<tr>
      <td><strong>${esc(p.medico_nome)}</strong></td>
      <td>${esc(p.crm)}</td>
      <td><span class="badge">${esc(p.especialidade)}</span></td>
      <td>${fmtDateTime(p.entrada)}</td>
      <td>${p.saida ? fmtDateTime(p.saida) : '—'}</td>
      <td>${fmtDuracao(p.entrada, p.saida)}</td>
      <td><span class="pill ${p.saida ? 'gray' : 'green'}">${p.saida ? 'Encerrado' : 'Em serviço'}</span></td>
    </tr>`).join('') || '<tr><td colspan="7">Nenhum registro de ponto neste período.</td></tr>';
  } catch (e) { toast(e.message); }
}

// ---------------- Painel ----------------
function renderPainel() {
  const lista = estado.permanencias;
  const cod = (c) => lista.filter((p) => p.status.codigo === c).length;
  const fx = estado.fluxos || {};
  const parte = (x) => x || { em_andamento: 0, finalizados: 0 };
  const fin = (n) => `${n} ${n === 1 ? 'finalizado' : 'finalizados'}`;

  $('pnPresent').textContent = estado.presentes;
  $('pnWaiting').textContent = cod('aguardando') + cod('na_fila') + cod('retorno');
  $('pnOpen').textContent = cod('em_atendimento');
  $('pnDocs').textContent = estado.medicos.filter((m) => m.ponto_desde).length;

  $('pnFarm').textContent = parte(fx.farmacia).em_andamento;
  $('pnFarmDone').textContent = fin(parte(fx.farmacia).finalizados);
  $('pnRest').textContent = parte(fx.repouso).em_andamento;
  $('pnRestDone').textContent = fin(parte(fx.repouso).finalizados);
  $('pnReturn').textContent = parte(fx.retorno).em_andamento;
  $('pnReturnDone').textContent = fin(parte(fx.retorno).finalizados);
  $('pnExit').textContent = '—';

  const emFluxo = lista.filter((p) => ['farmacia', 'repouso', 'retorno'].includes(p.status.codigo));
  $('pnOpenBadge').textContent = emFluxo.length;
  $('pnOpenList').innerHTML = emFluxo.slice(0, 8).map((p) =>
    `<div class="record"><div><strong>${esc(p.status.rotulo)} · ${esc(p.nome)}</strong>${esc(p.especialidade)}</div><div class="muted">${fmtDateTime(p.entrada)}</div></div>`
  ).join('') || '<p class="record-empty">Nenhum fluxo em andamento.</p>';

  $('pnRecent').innerHTML = lista.slice(0, 8).map((p) =>
    `<div class="record"><div><strong>${esc(p.nome)}</strong><span class="muted">${esc(p.status.rotulo)}</span></div><span class="muted">${fmtDateTime(p.entrada)}</span></div>`
  ).join('') || '<p class="record-empty">Ainda não há registros para exibir.</p>';
}

iniciarPagina();
