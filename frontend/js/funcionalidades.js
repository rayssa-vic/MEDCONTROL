const STORE = 'medcontrol.novosFluxos.v1';
const FLUXOS = ['farmacia', 'repouso', 'retorno'];   // fluxos com ciclo: em andamento -> finalizado

const $ = id => document.getElementById(id);
const brDate = d => d ? String(d).split('-').reverse().join('/') : 'Data não informada';
const time = () => new Date().toLocaleString('pt-BR');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const state = Object.assign({ farmacia: [], repouso: [], retorno: [], saida: [] }, JSON.parse(localStorage.getItem(STORE) || '{}'));

// Registros antigos (sem id/status) entram como "em andamento"
FLUXOS.forEach(k => state[k].forEach(x => {
  x.id = x.id || 'R-' + Date.now() + Math.random().toString(36).slice(2, 6);
  x.status = x.status || 'andamento';
}));

const save = () => localStorage.setItem(STORE, JSON.stringify(state));

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 2500);
}

function add(form, key, read) {
  $(form).addEventListener('submit', e => {
    e.preventDefault();
    const rec = { ...read(), created: time() };
    if (FLUXOS.includes(key)) {
      rec.id = 'R-' + Date.now();
      rec.status = 'andamento';
    }
    state[key].unshift(rec);
    save();
    e.target.reset();
    render();
    toast(FLUXOS.includes(key) ? 'Registrado. Fica em andamento até ser finalizado.' : 'Registro salvo com sucesso.');
  });
}

function finalizar(key, id) {
  const r = state[key].find(x => x.id === id);
  if (!r) return;
  r.status = 'finalizado';
  r.finished = time();
  save();
  render();
  toast('Atendimento finalizado.');
}

function list(id, key, fn) {
  const arr = state[key];
  if (!arr.length) { $(id).innerHTML = '<p class="muted">Nenhum registro realizado ainda.</p>'; return; }
  const ordered = FLUXOS.includes(key)
    ? [...arr.filter(x => x.status !== 'finalizado'), ...arr.filter(x => x.status === 'finalizado')]
    : arr;
  $(id).innerHTML = ordered.map(x => {
    if (!FLUXOS.includes(key)) {
      return `<div class="record"><div>${fn(x)}</div><span class="muted">${x.created}</span></div>`;
    }
    const done = x.status === 'finalizado';
    return `<div class="record${done ? ' done' : ''}">
      <div>${fn(x)}<span class="pill ${done ? 'green' : 'blue'}">${done ? 'Finalizado' : 'Em andamento'}</span></div>
      <div class="rec-side"><span class="muted">${done ? 'Finalizado em ' + x.finished : x.created}</span>
        ${done ? '' : `<button type="button" class="primary btn-sm" onclick="finalizar('${key}','${x.id}')">Finalizar</button>`}</div>
    </div>`;
  }).join('');
}

add('farmForm', 'farmacia', () => ({ paciente: $('farmPatient').value, medicamento: $('farmMed').value, obs: $('farmNote').value }));
add('restForm', 'repouso', () => ({ paciente: $('restPatient').value, tipo: $('restType').value, tempo: $('restTime').value, profissional: $('restDoctor').value, obs: $('restNote').value }));
add('returnForm', 'retorno', () => ({ paciente: $('returnPatient').value, data: $('returnDate').value, hora: $('returnTime').value, especialidade: $('returnSpec').value, obs: $('returnNote').value }));
add('exitForm', 'saida', () => ({ medico: $('exitDoctor').value, hora: $('exitTime').value, motivo: $('exitReason').value }));

function render() {
  list('farmRows', 'farmacia', x => `<strong>${esc(x.paciente)}</strong>${esc(x.medicamento)} ${x.obs ? '· ' + esc(x.obs) : ''}<br>`);
  list('restRows', 'repouso', x => `<strong>${esc(x.paciente)} · ${esc(x.tipo)}</strong>${esc(x.tempo) || 'Tempo não informado'} ${x.profissional ? '· ' + esc(x.profissional) : ''}<br>${esc(x.obs)} `);
  list('returnRows', 'retorno', x => `<strong>${esc(x.paciente)}</strong>${brDate(x.data)} ${esc(x.hora)} · ${esc(x.especialidade) || 'Especialidade não informada'}<br>${esc(x.obs)} `);
  list('exitRows', 'saida', x => `<strong>${esc(x.medico)} · ${esc(x.hora)}</strong>${esc(x.motivo)}`);

  const total = Object.values(state).reduce((n, a) => n + a.length, 0);
  $('demandTotal').textContent = total;
  $('demandBar').style.width = Math.min(100, total * 10) + '%';
  $('demandText').textContent = total
    ? `${total} registro(s) incluído(s) nesta demonstração. A previsão real depende de histórico suficiente e integração com o modelo.`
    : 'Os dados aparecerão conforme os registros forem adicionados.';
}

document.querySelectorAll('[data-tab]').forEach(a => a.addEventListener('click', () => {
  document.querySelectorAll('[data-tab]').forEach(n => n.classList.remove('active'));
  a.classList.add('active');
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $(a.dataset.tab).classList.add('active');
  $('crumb').textContent = a.textContent.trim();
}));

render();
