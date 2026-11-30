const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmtTime = i => i ? new Date(i).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—';
const nowISO = () => new Date().toISOString();

const KEY = 'upaplus.v2';
const fresh = () => ({
  cfg: { unit: 'Unidade de Pronto Atendimento', thr: 0.55 },
  patients: [], stays: [], visits: [], doctors: [], shifts: [], users: {}
});

let db = fresh();
try {
  const r = JSON.parse(localStorage.getItem(KEY) || 'null');
  if (r) db = { ...fresh(), ...r };
} catch (e) {}

function save() {
  localStorage.setItem(KEY, JSON.stringify(db));
}

function toast(m) {
  const t = $('toast');
  if (!t) return alert(m);
  t.textContent = m;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), 3500);
}

function logout() {
  sessionStorage.clear();
  window.location.href = 'index.html';
}

function confirmBox(title, text, ok = 'Confirmar') {
  return new Promise(res => {
    $('modalContent').innerHTML = `<h3>${esc(title)}</h3><p style="margin:12px 0 20px;font-size:13px;color:var(--muted);">${text}</p><div class="modal-actions" style="display:flex;justify-content:flex-end;gap:10px;"><button class="secondary" id="cbNo">Cancelar</button><button class="danger-btn" id="cbYes">${esc(ok)}</button></div>`;
    $('modalBackdrop').classList.add('show');
    $('cbNo').onclick = () => { $('modalBackdrop').classList.remove('show'); res(false); };
    $('cbYes').onclick = () => { $('modalBackdrop').classList.remove('show'); res(true); };
  });
}

// =====================================================
// MEDCONTROL API — funções para falar com o backend
// (as telas já migradas usam estas; as demais ainda usam o "db" acima)
// =====================================================
const fmtDateTime = (i) => (i ? new Date(i).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
const fmtDate = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const iniciais = (nome) => String(nome || '?').replace(/^(Dr\.|Dra\.)\s*/i, '').split(' ').filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');

function fmtDuracao(inicio, fim) {
  if (!inicio || !fim) return '—';
  const min = Math.max(0, Math.round((new Date(fim) - new Date(inicio)) / 60000));
  const h = Math.floor(min / 60);
  return h > 0 ? `${h}h ${String(min % 60).padStart(2, '0')}min` : `${min}min`;
}

// O token de login fica em sessionStorage (some ao fechar a aba).
const Sessao = {
  salvar({ token, usuario }) {
    sessionStorage.setItem('mc.token', token);
    sessionStorage.setItem('mc.perfil', usuario.perfil);
  },
  get token() { return sessionStorage.getItem('mc.token'); },
};

function sessaoExpirada() {
  sessionStorage.clear();
  window.location.href = 'index.html?expirou=1';
}

// api('/caminho', { metodo: 'POST', corpo: {...} }) devolve os "dados" da resposta
// ou lança um Error com .message (texto para o usuário), .status e .codigo.
async function api(caminho, { metodo = 'GET', corpo } = {}) {
  const headers = {};
  if (corpo !== undefined) headers['Content-Type'] = 'application/json';
  if (Sessao.token) headers.Authorization = `Bearer ${Sessao.token}`;

  let resp;
  try {
    resp = await fetch(`/api${caminho}`, { method: metodo, headers, body: corpo !== undefined ? JSON.stringify(corpo) : undefined });
  } catch (_) {
    const erro = new Error('Sem conexão com o servidor. Verifique se o "npm run dev" está rodando.');
    erro.status = 0;
    throw erro;
  }

  let json = null;
  try { json = await resp.json(); } catch (_) { /* resposta sem JSON */ }

  if (json === null) {
    // Acontece quando a página foi aberta pelo Live Server (porta 5500) em vez do servidor do MedControl
    const erro = new Error('Não encontrei o servidor do MedControl. Abra o sistema em http://localhost:3000 (com "npm run dev" rodando), e não pelo Live Server.');
    erro.status = resp.status;
    throw erro;
  }
  if (!resp.ok || json.sucesso === false) {
    if (resp.status === 401 && Sessao.token && !caminho.startsWith('/auth/login')) sessaoExpirada();
    const erro = new Error(json.erro || 'Erro inesperado. Tente novamente.');
    erro.status = resp.status;
    erro.codigo = json.codigo;
    throw erro;
  }
  return json.dados;
}

// Primeira linha de cada página protegida: devolve o usuário logado, ou redireciona para o login
async function exigirPerfil(perfis) {
  if (!Sessao.token) { window.location.replace('index.html'); return null; }
  try {
    const usuario = await api('/auth/me');
    if (!perfis.includes(usuario.perfil)) { logout(); return null; }
    return usuario;
  } catch (_) {
    logout();
    return null;
  }
}

// Desabilita o botão enquanto a ação roda (evita clique duplo)
async function comBotao(botao, fn) {
  if (botao) botao.disabled = true;
  try { return await fn(); } finally { if (botao) botao.disabled = false; }
}
