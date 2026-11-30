// =====================================================
// Painel do médico: ponto facial, fila e atendimentos — tudo pela API
// =====================================================
let eu = null;
let destinos = [];
let estado = { ponto: null, fila: [] };

const DESTINOS_PADRAO = [
  { codigo: 'alta', rotulo: 'Alta (sem encaminhamento)' },
  { codigo: 'farmacia', rotulo: 'Farmácia (precisa de medicação)' },
  { codigo: 'retorno', rotulo: 'Retorno (nova avaliação)' },
];

const MSG_ENCERRAMENTO = {
  alta: 'Atendimento encerrado. Paciente liberado (alta).',
  farmacia: 'Atendimento encerrado. Paciente encaminhado à farmácia.',
  repouso: 'Atendimento encerrado. Paciente encaminhado ao repouso (observação).',
  retorno: 'Atendimento encerrado. Paciente volta à fila para nova avaliação.',
};

const TITULOS = { inicio: 'Painel do Médico', pacientes: 'Meus Pacientes', historico: 'Histórico de Atendimentos', fluxos: 'Farmácia e Repouso' };

async function iniciarPagina() {
  eu = await exigirPerfil(['medico']);
  if (!eu) return;

  const hora = new Date().getHours();
  const saudacao = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  $('medNome').textContent = eu.nome;
  $('medAvatar').textContent = iniciais(eu.nome);
  $('medEspec').textContent = `${eu.especialidade} · CRM ${eu.crm}`;
  $('welcomeTitle').textContent = `${saudacao}, ${eu.nome}!`;
  $('filaEspec').textContent = eu.especialidade;

  document.querySelectorAll('.menu-item').forEach((b) => b.addEventListener('click', () => abrirPagina(b.dataset.page)));

  try { destinos = (await api('/config')).destinos; } catch (_) { /* usa a lista padrão */ }
  if (!destinos || !destinos.length) destinos = DESTINOS_PADRAO;

  await atualizar(false);
  Engine.init();
  // Várias pessoas usam o sistema ao mesmo tempo: atualiza a fila sozinho
  setInterval(() => { if (document.visibilityState === 'visible') atualizar(true); }, 10000);
}

function abrirPagina(nome) {
  document.querySelectorAll('.page').forEach((p) => p.classList.toggle('active', p.id === nome));
  document.querySelectorAll('.menu-item').forEach((b) => b.classList.toggle('active', b.dataset.page === nome));
  $('page-title').textContent = TITULOS[nome] || 'Painel do Médico';
  if (nome === 'historico') carregarHistorico();
  if (nome === 'fluxos') carregarFluxos();
}

async function atualizar(silencioso) {
  try {
    const [ponto, fila] = await Promise.all([api('/ponto/status'), api('/atendimentos/fila')]);
    estado = { ponto, fila };
    renderizar();
  } catch (e) {
    if (!silencioso) toast(e.message);
  }
}

function renderizar() {
  const { ponto, fila } = estado;
  const aberto = ponto.aberto;

  $('pontoTexto').innerHTML = aberto
    ? `<span class="status green">Ponto ativo</span> desde ${fmtTime(aberto.entrada)}`
    : '<span class="status red">Ponto fechado</span> Bata o ponto por biometria para atender.';
  $('btnPonto').textContent = aberto ? 'Bater ponto de saída (rosto)' : 'Bater ponto de entrada (rosto)';

  const aguardando = fila.filter((a) => !a.meu);
  $('stAtendidos').textContent = ponto.atendidos_hoje;
  $('stEmAtendimento').textContent = ponto.em_atendimento;
  $('stFila').textContent = aguardando.length;
  $('stRetornos').textContent = aguardando.filter((a) => a.retorno).length;

  const botaoAcao = (a) => {
    if (!aberto) return '<span class="hint">Bata o ponto para liberar</span>';
    return a.meu
      ? `<button class="danger-btn btn-sm" onclick="closeVisitWithFace(${Number(a.id)})">Encerrar</button>`
      : `<button class="primary btn-sm" onclick="iniciarAtendimento(${Number(a.id)})">Chamar</button>`;
  };

  $('filaTable').innerHTML = fila.map((a) => `<tr>
      <td><strong>#${Number(a.id)}</strong></td>
      <td>${esc(a.paciente_nome)} ${a.retorno ? '<span class="status yellow">Retorno</span>' : ''}</td>
      <td>${esc(a.motivo)}</td>
      <td>${fmtTime(a.inicio)}</td>
      <td><span class="status ${a.meu ? 'blue' : 'gray'}">${a.meu ? 'Em atendimento' : 'Aguardando'}</span></td>
      <td>${botaoAcao(a)}</td>
    </tr>`).join('') || `<tr><td colspan="6" class="empty">Nenhum paciente na fila de ${esc(eu.especialidade)}.</td></tr>`;

  const meus = fila.filter((a) => a.meu);
  $('agoraLista').innerHTML = meus.map((a) => `<div class="patient">
      <div class="patient-avatar">${esc(iniciais(a.paciente_nome))}</div>
      <div><strong>${esc(a.paciente_nome)}</strong><small>${esc(a.motivo)}</small></div>
    </div>`).join('') || '<p class="empty">Nenhum paciente em atendimento.</p>';

  $('meusTable').innerHTML = meus.map((a) => `<tr>
      <td><strong>${esc(a.paciente_nome)}</strong></td>
      <td>${esc(a.motivo)}</td>
      <td><span class="status blue">Em atendimento</span></td>
      <td><button class="danger-btn btn-sm" onclick="closeVisitWithFace(${Number(a.id)})">Encerrar</button></td>
    </tr>`).join('') || '<tr><td colspan="4" class="empty">Você não tem pacientes em atendimento no momento.</td></tr>';
}

async function carregarHistorico() {
  try {
    const lista = await api('/atendimentos/meu-historico');
    const rotulo = (c) => (destinos.find((d) => d.codigo === c) || {}).rotulo || '—';
    $('histTable').innerHTML = lista.map((h) => `<tr>
        <td><strong>${esc(h.paciente_nome)}</strong> ${h.retorno ? '<span class="status yellow">Retorno</span>' : ''}</td>
        <td>${fmtDateTime(h.chamado_em || h.inicio)}</td>
        <td>${fmtDateTime(h.fim)}</td>
        <td>${fmtDuracao(h.chamado_em || h.inicio, h.fim)}</td>
        <td>${esc(rotulo(h.destino))}</td>
        <td>${h.encerramento_manual ? '<span class="status red">Encerrado sem biometria</span>' : '—'}</td>
      </tr>`).join('') || '<tr><td colspan="6" class="empty">Você ainda não encerrou atendimentos.</td></tr>';
  } catch (e) { toast(e.message); }
}

async function iniciarAtendimento(id) {
  try {
    await api(`/atendimentos/${id}/iniciar`, { metodo: 'POST' });
    toast('Atendimento iniciado.');
  } catch (e) {
    toast(e.message);
  }
  await atualizar(true);
}

// Ponto: o rosto é capturado aqui, mas conferido e registrado no SERVIDOR
async function clockByFace() {
  const descritor = await captureFace('Ponto Eletrônico Médico', 'Aproxime seu rosto da câmera');
  if (!descritor) return;
  try {
    const r = await api('/ponto/bater', { metodo: 'POST', corpo: { descritor } });
    toast(r.acao === 'entrada' ? `Ponto aberto às ${fmtTime(r.horario)}.` : `Saída registrada às ${fmtTime(r.horario)}.`);
  } catch (e) {
    toast(e.message);
  }
  await atualizar(true);
}

// Janela para escolher para onde o paciente vai ao fim do atendimento
function escolherDestino(nomePaciente) {
  return new Promise((res) => {
    const opcoes = destinos.map((d, i) =>
      `<label style="display:flex;gap:8px;align-items:center;margin:8px 0;font-size:14px;">
         <input type="radio" name="destino" value="${esc(d.codigo)}" ${i === 0 ? 'checked' : ''}> ${esc(d.rotulo)}
       </label>`).join('');
    $('modalContent').innerHTML = `<h3>Destino do paciente</h3>
      <p class="hint" style="margin:8px 0 12px;">Para onde <strong>${esc(nomePaciente)}</strong> deve ir após o atendimento?</p>
      ${opcoes}
      <div class="modal-actions">
        <button class="secondary" id="dstNo">Cancelar</button>
        <button class="primary" id="dstYes">Continuar</button>
      </div>`;
    $('modalBackdrop').classList.add('show');
    $('dstNo').onclick = () => { $('modalBackdrop').classList.remove('show'); res(null); };
    $('dstYes').onclick = () => {
      const marcado = document.querySelector('input[name="destino"]:checked');
      $('modalBackdrop').classList.remove('show');
      res(marcado ? marcado.value : null);
    };
  });
}

// Encerramento: escolhe o destino e, se o paciente tem biometria, confere o rosto
async function closeVisitWithFace(id) {
  const item = estado.fila.find((a) => a.id === id);
  if (!item) return;

  const destino = await escolherDestino(item.paciente_nome);
  if (!destino) return;

  const corpo = { destino };
  if (destino === 'farmacia') {
    const dados = await pedirOrientacaoFarmacia(item.paciente_nome);
    if (!dados) return;
    corpo.descricao_medica = dados.descricao;
    corpo.tempo_repouso = dados.tempo;
  }
  if (item.paciente_tem_biometria) {
    const descritor = await captureFace('Encerramento com Biometria', `Confirme o rosto do paciente: ${item.paciente_nome}`);
    if (descritor) corpo.descritor = descritor;
  }
  await enviarEncerramento(id, corpo);
}


function pedirOrientacaoFarmacia(nome) {
  return new Promise((resolve) => {
    $('modalContent').innerHTML = `<h3>Orientações para ${esc(nome)}</h3>
      <div class="field" style="margin-top:12px"><label>Medicação e orientação *</label><textarea id="descricaoMedica" rows="4" style="width:100%;padding:10px;border:1px solid #ccd4e0;border-radius:8px" placeholder="Informe o que o paciente deverá tomar"></textarea></div>
      <div class="field" style="margin-top:12px"><label>Tempo de repouso *</label><input id="tempoRepouso" style="width:100%;padding:10px;border:1px solid #ccd4e0;border-radius:8px" placeholder="Ex.: 30 minutos"></div>
      <div class="modal-actions"><button class="secondary" id="orientNo">Cancelar</button><button class="primary" id="orientYes">Salvar e encaminhar</button></div>`;
    $('modalBackdrop').classList.add('show');
    $('orientNo').onclick = () => { $('modalBackdrop').classList.remove('show'); resolve(null); };
    $('orientYes').onclick = () => {
      const descricao = $('descricaoMedica').value.trim(), tempo = $('tempoRepouso').value.trim();
      if (!descricao || !tempo) return toast('Preencha a medicação e o tempo de repouso.');
      $('modalBackdrop').classList.remove('show'); resolve({ descricao, tempo });
    };
  });
}

async function carregarFluxos() {
  try {
    const lista = await api('/atendimentos/fluxos');
    $('fluxosTable').innerHTML = lista.map(f => {
      const etapa = f.etapa === 'farmacia' ? 'Aguardando medicação' : 'Em repouso';
      const acao = f.etapa === 'farmacia'
        ? `<button class="primary btn-sm" onclick="concluirFarmacia(${Number(f.id)})">Medicação realizada · enviar ao repouso</button>`
        : `<button class="primary btn-sm" onclick="concluirRepouso(${Number(f.id)})">Finalizar repouso · liberar recepção</button>`;
      return `<tr><td><strong>${esc(f.paciente_nome)}</strong></td><td>${esc(f.descricao_medica)}</td><td>${esc(f.tempo_repouso)}</td><td>${etapa}</td><td>${acao}</td></tr>`;
    }).join('') || '<tr><td colspan="5" class="empty">Nenhum paciente na farmácia ou no repouso.</td></tr>';
  } catch (e) { toast(e.message); }
}

async function concluirFarmacia(id) {
  try { await api(`/atendimentos/fluxos/${id}/farmacia-concluida`, { metodo: 'POST' }); toast('Paciente encaminhado para o repouso.'); await carregarFluxos(); }
  catch (e) { toast(e.message); }
}

async function concluirRepouso(id) {
  try { await api(`/atendimentos/fluxos/${id}/repouso-concluido`, { metodo: 'POST' }); toast('Paciente liberado para a recepção.'); await carregarFluxos(); }
  catch (e) { toast(e.message); }
}

async function enviarEncerramento(id, corpo) {
  try {
    await api(`/atendimentos/${id}/encerrar`, { metodo: 'POST', corpo });
    toast(MSG_ENCERRAMENTO[corpo.destino] || 'Atendimento encerrado.');
  } catch (e) {
    if (e.codigo === 'BIOMETRIA_DIVERGENTE' || e.codigo === 'BIOMETRIA_NAO_CONFERIDA') {
      const ok = await confirmBox('Divergência Biométrica', `${e.message} Deseja encerrar manualmente? Isso ficará registrado.`, 'Encerrar manualmente');
      if (!ok) return;
      return enviarEncerramento(id, { destino: corpo.destino, forcar: true });
    }
    toast(e.message);
  }
  await atualizar(true);
}

iniciarPagina();
