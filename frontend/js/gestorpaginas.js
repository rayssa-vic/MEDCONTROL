S
/* MedControl | páginas internas do Gestor
   Serve as 5 páginas: Médicos, Recepção, Pacientes, Atendimentos e Relatórios.
   Cada HTML informa a sua página em <body data-page="...">. Requer js/app.js carregado antes.
   Tudo fica dentro de uma função para não conflitar com os nomes do app.js. */
(function () {
  'use strict';
 
  // Acesso restrito ao perfil "gestor" (gravado pelo login em sessionStorage 'userType')
  if (sessionStorage.getItem('userType') !== 'gestor') { location.replace('index.html'); return; }
 
  const FLUXOS_KEY = 'medcontrol.novosFluxos.v1';
  const DAY = 86400000;
 
  /* ================= Utilidades ================= */
  function reloadDb() {
    try { const r = JSON.parse(localStorage.getItem(KEY) || 'null'); if (r) db = { ...fresh(), ...r }; } catch (e) {}
  }
  function loadFluxos() {
    let f = {};
    try { f = JSON.parse(localStorage.getItem(FLUXOS_KEY) || '{}') || {}; } catch (e) {}
    ['farmacia', 'repouso', 'retorno', 'saida'].forEach(k => { if (!Array.isArray(f[k])) f[k] = []; });
    return f;
  }
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const dayKey = v => v ? new Date(v).toLocaleDateString('sv-SE') : '';           // AAAA-MM-DD (horário local)
  const isToday = v => !!v && dayKey(v) === dayKey(new Date());
  const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const inLast = (v, days) => !!v && new Date(v).getTime() >= startOfDay(Date.now() - (days - 1) * DAY);
  const inPeriod = (v, p) => !p || (p === 'hoje' ? isToday(v) : inLast(v, +p));
 
  function parseBR(str) {   // "15/11/2026, 19:20:33" -> timestamp
    const m = String(str || '').match(/(\d{2})\/(\d{2})\/(\d{4}),?\s*(\d{2}):(\d{2})(?::(\d{2}))?/);
    return m ? new Date(+m[3], +m[2] - 1, +m[1], +m[4], +m[5], +(m[6] || 0)).getTime() : 0;
  }
  function ageNum(birth) {
    const [y, m, d] = String(birth || '').split('-').map(Number);
    if (!y) return null;
    const n = new Date();
    let a = n.getFullYear() - y;
    if (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d)) a--;
    return a;
  }
  const ageLabel = b => { const a = ageNum(b); return a == null ? '—' : a + (a === 1 ? ' ano' : ' anos'); };
  const band = a => a == null ? '' : a <= 12 ? 'crianca' : a <= 17 ? 'adolescente' : a <= 59 ? 'adulto' : 'idoso';
  const fmtDate = s => s ? String(s).split('-').reverse().join('/') : '—';
  function fmtDur(ms) {
    if (!(ms >= 0)) return '—';
    const m = Math.round(ms / 60000);
    return m >= 60 ? Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'min' : m + ' min';
  }
  const fmtDT = iso => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
  const initials = n => String(n || '').replace(/^(dr|dra)\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '—';
  const maskDoc = d => { const n = String(d || '').replace(/\D/g, ''); return !n ? '—' : (n.length === 11 ? '***.***.***-' : '••••') + n.slice(-2); };   // LGPD: mostra só o final
 
  const openShift = id => db.shifts.find(s => s.doctorId === id && !s.out);
  const shiftMs = s => (s.out ? new Date(s.out) : new Date()) - new Date(s.in);
  const visitMs = v => new Date(v.end) - new Date(v.start);   // da chegada/encaminhamento ao encerramento
  const patientOf = id => db.patients.find(p => p.id === id);
  const doctorOf = id => db.doctors.find(d => d.id === id);
  const stayOf = id => db.stays.find(s => s.id === id);
 
  function stayStatus(s) {
    if (s.out) return { label: 'Saiu da Unidade', cls: 'gray' };
    const v = db.visits.find(x => x.stayId === s.id);
    if (!v) return { label: 'Aguardando', cls: 'orange' };
    if (v.end) return { label: 'Atendimento Encerrado', cls: 'green' };
    return v.doctorId ? { label: 'Em Atendimento', cls: 'blue' } : { label: 'Aguardando', cls: 'orange' };
  }
  const visitStatus = v => v.end ? { key: 'encerrado', label: 'Atendimento Encerrado', cls: 'green' }
    : v.doctorId ? { key: 'atendimento', label: 'Em Atendimento', cls: 'blue' }
    : { key: 'aguardando', label: 'Aguardando', cls: 'orange' };
 
  function fillSelect(id, html) {
    const sel = $(id), cur = sel.value;
    sel.innerHTML = html;
    sel.value = [...sel.options].some(o => o.value === cur) ? cur : '';
  }
  const opts = (first, list) => `<option value="">${first}</option>` + list.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
 
  function downloadCsv(name, head, rows) {
    const q = x => { let t = String(x ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };   // ' evita fórmula no Excel
    const csv = '\ufeff' + [head, ...rows].map(r => r.map(q).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
 
  // Gráfico de colunas e barras horizontais
  function colChart(id, items, msg) {
    const max = Math.max(1, ...items.map(i => i.n));
    $(id).innerHTML = items.some(i => i.n) ? items.map(i =>
      `<div class="col" title="${esc(i.title || '')}"><span class="col-val">${i.n || ''}</span>
       <div class="col-track"><div class="col-fill${i.n ? '' : ' zero'}" style="height:${i.n ? Math.round(i.n / max * 100) : 1}%"></div></div>
       <span class="col-lbl">${esc(i.label)}</span></div>`).join('') : `<p class="empty">${msg}</p>`;
  }
  function rowBars(id, entries, msg) {
    const top = Math.max(1, ...entries.map(e => e[1]));
    $(id).innerHTML = entries.map(([k, n]) =>
      `<div class="hrow"><span>${esc(k)}</span><div class="hrow-track"><div class="hrow-fill" style="width:${Math.round(n / top * 100)}%"></div></div><b>${n}</b></div>`
    ).join('') || `<p class="empty">${msg}</p>`;
  }
  const countBy = (arr, fn) => { const o = {}; arr.forEach(x => { const k = fn(x); o[k] = (o[k] || 0) + 1; }); return Object.entries(o).sort((a, b) => b[1] - a[1]); };
 
  // Janela de detalhes
  function openModal(html) { $('gpModalBody').innerHTML = html; $('gpModal').hidden = false; $('gpModalClose').focus(); }
  function closeModal() { $('gpModal').hidden = true; }
 
  /* ================= Menu lateral e topo (comum às páginas) ================= */
  const NAV = [
    ['gestor.html', '⌂', 'Visão Geral', 'geral'],
    ['gestor-medicos.html', '✚', 'Médicos', 'medicos'],
    ['gestor-recepcao.html', '☎', 'Recepção', 'recepcao'],
    ['gestor-pacientes.html', '♙', 'Pacientes', 'pacientes'],
    ['gestor-atendimentos.html', '▦', 'Atendimentos', 'atendimentos'],
    ['gestor-relatorios.html', '▤', 'Relatórios', 'relatorios'],
    ['gestor.html#demanda', '↗', 'Previsão de Demanda', 'demanda']   // ajuste o link se a sua previsão estiver em outra página
  ];
  function buildChrome(current) {
    $('gpSidebar').innerHTML = `
      <a class="gp-brand" href="gestor.html" aria-label="MedControl - Visão Geral">
        <svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M24 42S5 30 5 17.500C5 11.700 9.500 7.500 15 7.500c3.500 0 7 1.800 9 5 2-3.200 5.500-5 9-5 5.500 0 10 4.200 10 10C43 30 24 42 24 42Z" stroke="#3d93ff" stroke-width="3" stroke-linejoin="round"/><path d="M10 25h9l3-7 5 13 3-6h8" stroke="#8ec0ff" stroke-width="2.500" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <strong>Med<span>Control</span></strong></a>
      <div class="gp-nav-label">Menu administrativo</div>
      ${NAV.map(([href, ic, label, key]) => `<a class="gp-nav${key === current ? ' active' : ''}" href="${href}"${key === current ? ' aria-current="page"' : ''}><i aria-hidden="true">${ic}</i>${label}</a>`).join('')}
      <button type="button" class="gp-nav exit" id="gpLogout"><i aria-hidden="true">⎋</i>Sair</button>`;
    $('gpLogout').addEventListener('click', logout);
 
    const u = sessionStorage.getItem('user') || '';
    $('gpUserName').textContent = u ? u.charAt(0).toUpperCase() + u.slice(1) : 'Administrador';
    $('gpAvatar').textContent = (u || 'G').charAt(0).toUpperCase();
 
    $('gpModalClose').addEventListener('click', closeModal);
    $('gpModal').addEventListener('click', e => { if (e.target.id === 'gpModal') closeModal(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
  }
 
  const P = {};   // renderizadores de cada página
 
  /* ================= MÉDICOS ================= */
  P.medicos = {
    init() {
      $('fSearch').addEventListener('input', () => this.render());
      ['fSpec', 'fPonto'].forEach(id => $(id).addEventListener('change', () => this.render()));
      $('docTable').addEventListener('click', e => { const b = e.target.closest('[data-doc]'); if (b) this.detail(b.dataset.doc); });
    },
    rows() {
      const q = norm($('fSearch').value), fs = $('fSpec').value, fp = $('fPonto').value;
      return db.doctors.map(d => {
        const mine = db.visits.filter(v => v.doctorId === d.id), done = mine.filter(v => v.end);
        return { d, shift: openShift(d.id), open: mine.length - done.length,
                 today: done.filter(v => isToday(v.end)).length, total: done.length, avg: avg(done.map(visitMs)),
                 hours: db.shifts.filter(s => s.doctorId === d.id && isToday(s.in)).reduce((t, s) => t + shiftMs(s), 0) };
      }).filter(r => (!q || norm(r.d.name + ' ' + r.d.crm).includes(q)) && (!fs || r.d.spec === fs) && (!fp || (fp === 'ativo') === !!r.shift));
    },
    render() {
      const docIds = new Set(db.doctors.map(d => d.id));
      $('sTotal').textContent = db.doctors.length;
      $('sActive').textContent = db.shifts.filter(s => !s.out && docIds.has(s.doctorId)).length;
      $('sOpen').textContent = db.visits.filter(v => !v.end && v.doctorId).length;
      $('sToday').textContent = db.visits.filter(v => v.end && isToday(v.end)).length;
      fillSelect('fSpec', opts('Todas as especialidades', [...new Set(db.doctors.map(d => d.spec))].sort().map(s => [s, s])));
 
      const rows = this.rows();
      $('docCount').textContent = rows.length + (rows.length === 1 ? ' médico' : ' médicos');
      $('docTable').innerHTML = rows.map(r => `<tr>
        <td><div class="who"><span class="av">${esc(initials(r.d.name))}</span><strong>${esc(r.d.name)}</strong></div></td>
        <td>${esc(r.d.crm)}</td>
        <td><span class="badge">${esc(r.d.spec)}</span></td>
        <td>${r.shift ? `<span class="pill green">Ponto Ativo</span><div class="muted">desde ${fmtTime(r.shift.in)}</div>` : '<span class="pill gray">Fora do Ponto</span>'}</td>
        <td>${r.open}</td><td>${r.today}</td><td>${r.total}</td>
        <td>${fmtDur(r.avg)}</td><td>${r.hours ? fmtDur(r.hours) : '—'}</td>
        <td><button type="button" class="btn-sm" data-doc="${esc(r.d.id)}">Detalhes</button></td></tr>`
      ).join('') || '<tr><td colspan="10">Nenhum médico encontrado.</td></tr>';
 
      const exits = loadFluxos().saida.sort((a, b) => parseBR(b.created) - parseBR(a.created));
      $('exitList').innerHTML = exits.slice(0, 10).map(x =>
        `<div class="record"><div><strong>${esc(x.medico)} · saída às ${esc(x.hora)}</strong>${esc(x.motivo)}</div><span class="muted">${esc(x.created)}</span></div>`
      ).join('') || '<p class="empty">Nenhuma justificativa registrada.</p>';
    },
    detail(id) {
      const d = doctorOf(id); if (!d) return;
      const vs = db.visits.filter(v => v.doctorId === id).sort((a, b) => new Date(b.start) - new Date(a.start)).slice(0, 8);
      const sh = db.shifts.filter(s => s.doctorId === id).sort((a, b) => new Date(b.in) - new Date(a.in)).slice(0, 6);
      const nome = d.name.trim().toLowerCase();
      const ex = loadFluxos().saida.filter(x => String(x.medico || '').trim().toLowerCase() === nome).slice(0, 3);
      openModal(`<h3 id="gpModalTitle">${esc(d.name)}</h3><p class="sub">${esc(d.spec)} · CRM ${esc(d.crm)}</p>
        <h4>Últimos atendimentos</h4>
        <div class="table-wrap"><table><thead><tr><th>Código</th><th>Paciente</th><th>Chegada</th><th>Tempo total</th><th>Status</th></tr></thead><tbody>
        ${vs.map(v => { const p = patientOf(v.patientId), st = visitStatus(v); return `<tr><td>${esc(v.id)}</td><td>${esc(p ? p.name : '—')}</td><td>${fmtDT(v.start)}</td><td>${v.end ? fmtDur(visitMs(v)) : '—'}</td><td><span class="pill ${st.cls}">${st.label}</span></td></tr>`; }).join('') || '<tr><td colspan="5">Sem atendimentos.</td></tr>'}
        </tbody></table></div>
        <h4>Ponto recente</h4>
        <div class="table-wrap"><table><thead><tr><th>Entrada</th><th>Saída</th><th>Duração</th></tr></thead><tbody>
        ${sh.map(s => `<tr><td>${fmtDT(s.in)}</td><td>${s.out ? fmtDT(s.out) : '<span class="pill green">Em andamento</span>'}</td><td>${fmtDur(shiftMs(s))}</td></tr>`).join('') || '<tr><td colspan="3">Sem registros.</td></tr>'}
        </tbody></table></div>
        ${ex.length ? '<h4>Justificativas de saída</h4><div class="records">' + ex.map(x => `<div class="record"><div><strong>Saída às ${esc(x.hora)}</strong>${esc(x.motivo)}</div><span class="muted">${esc(x.created)}</span></div>`).join('') + '</div>' : ''}`);
    }
  };
 
  /* ================= RECEPÇÃO ================= */
  P.recepcao = {
    init() {},
    fluxos() {
      const f = loadFluxos(), open = x => x.status !== 'finalizado';
      return { f, items: [
        ...f.farmacia.map(x => ({ t: 'Farmácia', who: x.paciente, det: x.medicamento, open: open(x), when: x.created })),
        ...f.repouso.map(x => ({ t: x.tipo || 'Repouso', who: x.paciente, det: x.tempo || 'Tempo não informado', open: open(x), when: x.created })),
        ...f.retorno.map(x => ({ t: 'Retorno', who: x.paciente, open: open(x), when: x.created,
          det: 'Volta em ' + fmtDate(x.data) + (x.hora ? ' às ' + x.hora : '') }))
      ] };
    },
    render() {
      const present = db.stays.filter(s => !s.out);
      const queued = db.visits.filter(v => !v.end && !v.doctorId).length;
      const notSent = present.filter(s => !db.visits.some(v => v.stayId === s.id)).length;
      $('sPresent').textContent = present.length;
      $('sWaiting').textContent = queued + notSent;
      $('sArrivals').textContent = db.stays.filter(s => isToday(s.in)).length;
      $('sDepart').textContent = db.stays.filter(s => s.out && isToday(s.out)).length;
 
      const { f, items } = this.fluxos();
      const set = (a, b, arr) => { const o = arr.filter(x => x.status !== 'finalizado').length, d = arr.length - o;
        $(a).textContent = o; $(b).textContent = d + (d === 1 ? ' finalizado' : ' finalizados'); };
      set('fxFarm', 'fxFarmDone', f.farmacia); set('fxRest', 'fxRestDone', f.repouso); set('fxReturn', 'fxReturnDone', f.retorno);
      $('fxExit').textContent = f.saida.length;
 
      const list = [...present].sort((a, b) => new Date(a.in) - new Date(b.in));
      $('stayCount').textContent = list.length + ' presente(s)';
      $('stayTable').innerHTML = list.map(s => {
        const p = patientOf(s.patientId), st = stayStatus(s), v = db.visits.find(x => x.stayId === s.id && !x.end), d = v && doctorOf(v.doctorId);
        return `<tr><td><strong>${esc(p ? p.name : '—')}</strong></td><td>${esc(s.spec || 'Clínico Geral')}</td><td>${esc(s.reason)}</td>
          <td>${fmtTime(s.in)}</td><td>${fmtDur(Date.now() - new Date(s.in))}</td><td>${esc(d ? d.name : '—')}</td>
          <td><span class="pill ${st.cls}">${st.label}</span></td></tr>`;
      }).join('') || '<tr><td colspan="7">Nenhum paciente na unidade no momento.</td></tr>';
 
      const open = items.filter(x => x.open).sort((a, b) => parseBR(a.when) - parseBR(b.when));
      $('openCount').textContent = open.length;
      $('openList').innerHTML = open.slice(0, 8).map(o =>
        `<div class="record"><div><strong>${esc(o.t)} · ${esc(o.who)}</strong>${esc(o.det)}</div><span class="muted">${esc(o.when)}</span></div>`
      ).join('') || '<p class="empty">Nenhum fluxo em andamento.</p>';
 
      const recent = [...items.map(o => ({ t: o.t, who: o.who, st: o.open ? 'Em andamento' : 'Finalizado', when: o.when })),
                      ...f.saida.map(x => ({ t: 'Saída médica', who: x.medico, st: 'Registrada', when: x.created }))]
        .sort((a, b) => parseBR(b.when) - parseBR(a.when));
      $('recentList').innerHTML = recent.slice(0, 8).map(o =>
        `<div class="record"><div><strong>${esc(o.t)} · ${esc(o.who)}</strong><span class="muted">${esc(o.st)}</span></div><span class="muted">${esc(o.when)}</span></div>`
      ).join('') || '<p class="empty">Ainda não há registros.</p>';
 
      // Acessos cadastrados (só perfil, usuário e data; a biometria nunca é exibida)
      const users = Object.entries(db.users || {}).map(([k, u]) => {
        const m = k.match(/^(medico|gestor):(.*)$/);
        return { perfil: m ? (m[1] === 'medico' ? 'Médico' : 'Gestor') : 'Recepção', user: m ? m[2] : k, at: u && u.createdAt, bio: !!(u && u.face) };
      }).sort((a, b) => String(b.at).localeCompare(String(a.at)));
      $('accessTable').innerHTML = users.map(u => `<tr><td><span class="pill ${u.perfil === 'Recepção' ? 'blue' : u.perfil === 'Médico' ? 'green' : 'gray'}">${u.perfil}</span></td>
        <td>${esc(u.user)}</td><td>${u.bio ? 'Cadastrada' : '—'}</td><td>${fmtDT(u.at)}</td></tr>`
      ).join('') || '<tr><td colspan="4">Nenhum acesso cadastrado ainda.</td></tr>';
    }
  };
 
  /* ================= PACIENTES ================= */
  P.pacientes = {
    init() {
      $('fSearch').addEventListener('input', () => this.render());
      ['fAge', 'fStatus'].forEach(id => $(id).addEventListener('change', () => this.render()));
      $('patTable').addEventListener('click', e => { const b = e.target.closest('[data-pat]'); if (b) this.detail(b.dataset.pat); });
    },
    rows() {
      const q = norm($('fSearch').value), fa = $('fAge').value, fs = $('fStatus').value;
      return db.patients.map(p => {
        const stays = db.stays.filter(s => s.patientId === p.id).sort((a, b) => new Date(b.in) - new Date(a.in));
        const present = stays.find(s => !s.out);
        const st = present ? stayStatus(present) : stays.length ? { label: 'Fora da unidade', cls: 'gray' } : { label: 'Sem visitas', cls: 'gray' };
        return { p, stays, last: stays[0], present: !!present, st };
      }).filter(r => (!q || norm(r.p.name + ' ' + (r.p.doc || '')).includes(q)) && (!fa || band(ageNum(r.p.birth)) === fa)
                      && (!fs || (fs === 'presente') === r.present))
        .sort((a, b) => (b.last ? new Date(b.last.in) : 0) - (a.last ? new Date(a.last.in) : 0));
    },
    render() {
      const ages = db.patients.map(p => ageNum(p.birth)).filter(a => a != null);
      $('sTotal').textContent = db.patients.length;
      $('sPresent').textContent = new Set(db.stays.filter(s => !s.out).map(s => s.patientId)).size;
      $('sToday').textContent = new Set(db.stays.filter(s => isToday(s.in)).map(s => s.patientId)).size;
      $('sAge').textContent = ages.length ? Math.round(avg(ages)) + ' anos' : '—';
 
      const rows = this.rows();
      $('patCount').textContent = rows.length + (rows.length === 1 ? ' paciente' : ' pacientes');
      $('patTable').innerHTML = rows.slice(0, 300).map(r => `<tr>
        <td><div class="who"><span class="av">${esc(initials(r.p.name))}</span><strong>${esc(r.p.name)}</strong></div></td>
        <td>${esc(ageLabel(r.p.birth))}</td><td>${esc(maskDoc(r.p.doc))}</td><td>${r.stays.length}</td>
        <td>${r.last ? fmtDT(r.last.in) : '—'}</td><td>${esc(r.last ? r.last.reason : '—')}</td>
        <td><span class="pill ${r.st.cls}">${r.st.label}</span></td>
        <td><button type="button" class="btn-sm" data-pat="${esc(r.p.id)}">Histórico</button></td></tr>`
      ).join('') || '<tr><td colspan="8">Nenhum paciente encontrado.</td></tr>';
    },
    detail(id) {
      const p = patientOf(id); if (!p) return;
      const stays = db.stays.filter(s => s.patientId === id).sort((a, b) => new Date(b.in) - new Date(a.in));
      openModal(`<h3 id="gpModalTitle">${esc(p.name)}</h3>
        <p class="sub">${esc(ageLabel(p.birth))} · nascimento ${esc(fmtDate(p.birth))} · documento ${esc(maskDoc(p.doc))}</p>
        <h4>Histórico de visitas (${stays.length})</h4>
        <div class="table-wrap"><table><thead><tr><th>Chegada</th><th>Especialidade</th><th>Queixa</th><th>Médico</th><th>Saída</th><th>Status</th></tr></thead><tbody>
        ${stays.map(s => { const v = db.visits.find(x => x.stayId === s.id), d = v && doctorOf(v.doctorId), st = stayStatus(s);
          return `<tr><td>${fmtDT(s.in)}</td><td>${esc(s.spec || '—')}</td><td>${esc(s.reason)}</td><td>${esc(d ? d.name : '—')}</td><td>${fmtDT(s.out)}</td><td><span class="pill ${st.cls}">${st.label}</span></td></tr>`; }).join('') || '<tr><td colspan="6">Sem visitas registradas.</td></tr>'}
        </tbody></table></div>`);
    }
  };
 
  /* ================= ATENDIMENTOS ================= */
  P.atendimentos = {
    init() {
      $('fSearch').addEventListener('input', () => this.render());
      ['fDoc', 'fSpec', 'fStatus', 'fPeriod'].forEach(id => $(id).addEventListener('change', () => this.render()));
      $('btnCsv').addEventListener('click', () => this.csv());
    },
    rows() {
      const q = norm($('fSearch').value), fd = $('fDoc').value, fs = $('fSpec').value, fst = $('fStatus').value, fp = $('fPeriod').value;
      return db.visits.filter(v => {
        const p = patientOf(v.patientId);
        if (q && !norm((p ? p.name : '') + ' ' + v.id).includes(q)) return false;
        if (fd === '__none' ? !!v.doctorId : (fd && v.doctorId !== fd)) return false;
        if (fs && (v.spec || '') !== fs) return false;
        if (fst && visitStatus(v).key !== fst) return false;
        return inPeriod(v.start, fp);
      }).sort((a, b) => new Date(b.start) - new Date(a.start));
    },
    render() {
      fillSelect('fDoc', opts('Todos os médicos', [['__none', 'Aguardando (sem médico)'], ...db.doctors.map(d => [d.id, d.name])]));
      fillSelect('fSpec', opts('Todas as especialidades', [...new Set([...db.doctors.map(d => d.spec), ...db.visits.map(v => v.spec)].filter(Boolean))].sort().map(s => [s, s])));
      const rows = this.rows(), done = rows.filter(v => v.end);
      $('sWait').textContent = rows.filter(v => !v.end && !v.doctorId).length;
      $('sOpen').textContent = rows.filter(v => !v.end && v.doctorId).length;
      $('sDone').textContent = done.length;
      $('sAvg').textContent = fmtDur(avg(done.map(visitMs)));
      $('visitCount').textContent = rows.length + (rows.length === 1 ? ' atendimento' : ' atendimentos');
      $('visitNote').textContent = rows.length > 200 ? 'Mostrando os 200 mais recentes. Use os filtros ou o CSV para ver todos.' : '';
      $('visitTable').innerHTML = rows.slice(0, 200).map(v => {
        const p = patientOf(v.patientId), d = doctorOf(v.doctorId), s = stayOf(v.stayId), st = visitStatus(v);
        return `<tr><td><strong>${esc(v.id)}</strong></td><td>${esc(p ? p.name : '—')}</td><td>${esc(v.spec || '—')}</td>
          <td>${esc(d ? d.name : 'Aguardando na Fila')}</td><td>${esc(s ? s.reason : '—')}</td>
          <td>${fmtDT(v.start)}</td><td>${fmtDT(v.end)}</td><td>${v.end ? fmtDur(visitMs(v)) : '—'}</td>
          <td><span class="pill ${st.cls}">${st.label}</span></td></tr>`;
      }).join('') || '<tr><td colspan="9">Nenhum atendimento encontrado com esses filtros.</td></tr>';
    },
    csv() {
      const rows = this.rows();
      if (!rows.length) return toast('Não há atendimentos para exportar.');
      downloadCsv('atendimentos-medcontrol.csv',
        ['Código', 'Paciente', 'Especialidade', 'Médico', 'Queixa', 'Chegada', 'Encerramento', 'Tempo total', 'Status'],
        rows.map(v => { const p = patientOf(v.patientId), d = doctorOf(v.doctorId), s = stayOf(v.stayId);
          return [v.id, p ? p.name : '', v.spec || '', d ? d.name : 'Aguardando', s ? s.reason : '', fmtDT(v.start), fmtDT(v.end), v.end ? fmtDur(visitMs(v)) : '', visitStatus(v).label]; }));
    }
  };
 
  /* ================= RELATÓRIOS ================= */
  P.relatorios = {
    init() {
      $('rPeriod').addEventListener('change', () => this.render());
      $('btnPrint').addEventListener('click', () => window.print());
      $('btnCsv').addEventListener('click', () => this.csv());
    },
    data() {
      const days = +$('rPeriod').value, inP = v => inLast(v, days);
      const stays = db.stays.filter(s => inP(s.in)), visits = db.visits.filter(v => inP(v.start));
      return { days, inP, stays, visits, done: visits.filter(v => v.end) };
    },
    render() {
      const { days, inP, stays, visits, done } = this.data();
      const label = days === 1 ? 'Hoje' : 'Últimos ' + days + ' dias';
      $('printHead').textContent = 'Relatório MedControl · ' + label + ' · gerado em ' + new Date().toLocaleString('pt-BR');
      $('chartTitle').textContent = days === 1 ? 'Chegadas por horário' : 'Chegadas por dia';
 
      const byHour = Array(24).fill(0);
      stays.forEach(s => byHour[new Date(s.in).getHours()]++);
      const peak = Math.max(...byHour);
      $('kArr').textContent = stays.length;
      $('kDone').textContent = done.length;
      $('kAvg').textContent = fmtDur(avg(done.map(visitMs)));
      $('kPeak').textContent = peak ? String(byHour.indexOf(peak)).padStart(2, '0') + 'h – ' + String((byHour.indexOf(peak) + 1) % 24).padStart(2, '0') + 'h' : '—';
      $('kRate').textContent = stays.length ? Math.round(done.length / stays.length * 100) + '%' : '—';
      $('kDaily').textContent = (stays.length / days).toFixed(days === 1 ? 0 : 1).replace('.', ',');
 
      // Gráfico
      if (days === 1) {
        const used = byHour.map((n, h) => n ? h : -1).filter(h => h >= 0);
        const lo = Math.min(6, ...used), hi = Math.max(20, ...used), items = [];
        for (let h = lo; h <= hi; h++) items.push({ label: String(h).padStart(2, '0'), n: byHour[h], title: byHour[h] + ' chegada(s) às ' + h + 'h' });
        colChart('chart', items, 'Nenhuma chegada registrada no período.');
      } else {
        const items = [];
        for (let i = days - 1; i >= 0; i--) {
          const dt = new Date(Date.now() - i * DAY), k = dayKey(dt), n = stays.filter(s => dayKey(s.in) === k).length;
          const dm = dt.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
          items.push({ label: (days > 10 && i % 5 !== 0) ? '' : dm, n, title: dm + ': ' + n + ' chegada(s)' });
        }
        colChart('chart', items, 'Nenhuma chegada registrada no período.');
      }
 
      rowBars('complaints', countBy(stays, s => s.reason || 'Não informada').slice(0, 6), 'Sem queixas registradas no período.');
 
      // Por especialidade
      const specs = [...new Set([...stays.map(s => s.spec || 'Clínico Geral'), ...visits.map(v => v.spec || 'Clínico Geral')])].sort();
      $('specTable').innerHTML = specs.map(sp => {
        const a = stays.filter(s => (s.spec || 'Clínico Geral') === sp).length, vs = visits.filter(v => (v.spec || 'Clínico Geral') === sp), dn = vs.filter(v => v.end);
        return `<tr><td><span class="badge">${esc(sp)}</span></td><td>${a}</td><td>${vs.length}</td><td>${dn.length}</td><td>${fmtDur(avg(dn.map(visitMs)))}</td></tr>`;
      }).join('') || '<tr><td colspan="5">Sem dados no período.</td></tr>';
 
      // Por médico
      $('docTable').innerHTML = db.doctors.map(d => {
        const dn = db.visits.filter(v => v.doctorId === d.id && v.end && inP(v.end)), hrs = db.shifts.filter(s => s.doctorId === d.id && inP(s.in)).reduce((t, s) => t + shiftMs(s), 0);
        return `<tr><td><strong>${esc(d.name)}</strong></td><td>${esc(d.spec)}</td><td>${dn.length}</td><td>${fmtDur(avg(dn.map(visitMs)))}</td><td>${hrs ? fmtDur(hrs) : '—'}</td></tr>`;
      }).join('') || '<tr><td colspan="5">Nenhum médico cadastrado.</td></tr>';
 
      // Fluxos do período
      const f = loadFluxos(), inF = x => inP(parseBR(x.created)), open = x => x.status !== 'finalizado';
      const line = (t, arr) => { const a = arr.filter(inF); return `<div class="record"><div><strong>${t}</strong></div><span>${a.length}${arr === f.saida ? '' : ' · ' + a.filter(open).length + ' em andamento'}</span></div>`; };
      $('fxSummary').innerHTML = line('Farmácia', f.farmacia) + line('Repouso / observação', f.repouso) + line('Retornos', f.retorno) + line('Saídas médicas justificadas', f.saida);
    },
    csv() {
      const { visits } = this.data();
      if (!visits.length) return toast('Não há atendimentos no período para exportar.');
      downloadCsv('relatorio-medcontrol.csv',
        ['Código', 'Paciente', 'Especialidade', 'Médico', 'Queixa', 'Chegada', 'Encerramento', 'Tempo total', 'Status'],
        visits.map(v => { const p = patientOf(v.patientId), d = doctorOf(v.doctorId), s = stayOf(v.stayId);
          return [v.id, p ? p.name : '', v.spec || '', d ? d.name : 'Aguardando', s ? s.reason : '', fmtDT(v.start), fmtDT(v.end), v.end ? fmtDur(visitMs(v)) : '', visitStatus(v).label]; }));
    }
  };
 
  /* ================= Inicialização ================= */
  const key = document.body.dataset.page, page = P[key];
  if (!page) return;
  buildChrome(key);
  page.init();
  const draw = () => page.render();
  window.addEventListener('storage', e => {            // atualiza quando a Recepção/Médico alteram dados em outra aba
    if (e.key === null || e.key === KEY || e.key === FLUXOS_KEY) { reloadDb(); draw(); }
  });
  draw();
})();
 