
/* MedControl | páginas internas do Médico
   Serve as 3 páginas: Meus Pacientes, Minha Agenda e Histórico.
   Cada HTML informa a sua página em <body data-page="...">. Requer js/app.js carregado antes.
   Tudo fica dentro de uma função para não conflitar com os nomes do app.js. */
(function () {
  'use strict';
 
  // Acesso restrito ao perfil "medico" (o login grava userType, doctorId e user na sessão)
  if (sessionStorage.getItem('userType') !== 'medico') { location.replace('index.html'); return; }
 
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
  const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const dayKey = v => v ? new Date(v).toLocaleDateString('sv-SE') : '';           // AAAA-MM-DD (horário local)
  const isToday = v => !!v && dayKey(v) === dayKey(new Date());
  const startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const inLast = (v, days) => !!v && new Date(v).getTime() >= startOfDay(Date.now() - (days - 1) * DAY);
  const inPeriod = (v, p) => !p || (p === 'hoje' ? isToday(v) : inLast(v, +p));
  const ymd = (y, m, d) => dayKey(new Date(y, m, d));
 
  function ageNum(birth) {
    const [y, m, d] = String(birth || '').split('-').map(Number);
    if (!y) return null;
    const n = new Date();
    let a = n.getFullYear() - y;
    if (n.getMonth() + 1 < m || (n.getMonth() + 1 === m && n.getDate() < d)) a--;
    return a;
  }
  const ageLabel = b => { const a = ageNum(b); return a == null ? '—' : a + (a === 1 ? ' ano' : ' anos'); };
  const fmtDate = s => s ? String(s).split('-').reverse().join('/') : '—';
  function fmtDur(ms) {
    if (!(ms >= 0)) return '—';
    const m = Math.round(ms / 60000);
    return m >= 60 ? Math.floor(m / 60) + 'h ' + String(m % 60).padStart(2, '0') + 'min' : m + ' min';
  }
  const fmtDT = iso => iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN;
  const personName = n => String(n || '').replace(/^(dr|dra)\.?\s+/i, '').trim();
  const initials = n => personName(n).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '—';
 
  const openShift = id => db.shifts.find(s => s.doctorId === id && !s.out);
  const shiftMs = s => (s.out ? new Date(s.out) : new Date()) - new Date(s.in);
  const visitMs = v => new Date(v.end) - new Date(v.start);   // da chegada/encaminhamento ao encerramento
  const patientOf = id => db.patients.find(p => p.id === id);
  const stayOf = id => db.stays.find(s => s.id === id);
  const byStartDesc = (a, b) => new Date(b.start) - new Date(a.start);
 
  // Médico logado (id gravado pelo login; se faltar, tenta pelo CRM digitado)
  const getMe = () => db.doctors.find(d => d.id === sessionStorage.getItem('doctorId'))
    || db.doctors.find(d => norm(d.crm) === norm(sessionStorage.getItem('user')));
  const mine = d => db.visits.filter(v => v.doctorId === d.id);
 
  // Retornos da Área de Fluxos que dizem respeito a este médico:
  // paciente que ele já atendeu OU especialidade do retorno parecida com a dele.
  const isOpenRet = r => r.status !== 'finalizado';
  function retornosFor(d) {
    const names = new Set(mine(d).map(v => { const p = patientOf(v.patientId); return p ? norm(p.name) : ''; }));
    const pref = norm(d.spec).slice(0, 5);
    return loadFluxos().retorno.filter(r => names.has(norm(r.paciente)) || (r.especialidade && pref && norm(r.especialidade).includes(pref)));
  }
  function retStatus(r) {
    if (!isOpenRet(r)) return { label: 'Finalizado', cls: 'green' };
    const t = dayKey(new Date());
    return !r.data ? { label: 'Agendado', cls: 'blue' } : r.data < t ? { label: 'Atrasado', cls: 'red' } : r.data === t ? { label: 'Hoje', cls: 'orange' } : { label: 'Agendado', cls: 'blue' };
  }
  const retSort = (a, b) => (String(a.data || '9999') + (a.hora || '99:99')).localeCompare(String(b.data || '9999') + (b.hora || '99:99'));
 
  function downloadCsv(name, head, rows) {
    const q = x => { let t = String(x ?? ''); if (/^[=+\-@]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };   // ' evita fórmula no Excel
    const csv = '\ufeff' + [head, ...rows].map(r => r.map(q).join(';')).join('\r\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
 
  function openModal(html) { $('gpModalBody').innerHTML = html; $('gpModal').hidden = false; $('gpModalClose').focus(); }
  function closeModal() { $('gpModal').hidden = true; }
 
  /* ================= Menu lateral e topo (comum às páginas) ================= */
  const NAV = [
    ['medico.html', '⌂', 'Visão Geral', 'geral'],   // ajuste se a sua Visão Geral tiver outro nome de arquivo
    ['medico-pacientes.html', '♙', 'Meus Pacientes', 'pacientes'],
    ['medico-agenda.html', '▦', 'Minha Agenda', 'agenda'],
    ['medico-historico.html', '◷', 'Histórico', 'historico']
  ];
  function buildChrome(current) {
    $('gpSidebar').innerHTML = `
      <a class="gp-brand" href="medico.html" aria-label="MedControl - Visão Geral">
        <svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><path d="M24 42S5 30 5 17.5C5 11.7 9.5 7.5 15 7.5c3.5 0 7 1.8 9 5 2-3.2 5.5-5 9-5 5.5 0 10 4.2 10 10C43 30 24 42 24 42Z" stroke="#3d93ff" stroke-width="3" stroke-linejoin="round"/><path d="M10 25h9l3-7 5 13 3-6h8" stroke="#8ec0ff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
        <strong>Med<span>Control</span></strong></a>
      <div class="gp-nav-label">Menu principal</div>
      ${NAV.map(([href, ic, label, key]) => `<a class="gp-nav${key === current ? ' active' : ''}" href="${href}"${key === current ? ' aria-current="page"' : ''}><i aria-hidden="true">${ic}</i>${label}</a>`).join('')}
      <div class="gp-exit-wrap"><button type="button" class="gp-nav exit" id="gpLogout"><i aria-hidden="true">⎋</i>Sair do sistema</button></div>`;
    $('gpLogout').addEventListener('click', logout);
    $('gpModalClose').addEventListener('click', closeModal);
    $('gpModal').addEventListener('click', e => { if (e.target.id === 'gpModal') closeModal(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
    // Botões dentro da ficha do paciente (salvar anotação / encerrar atendimento)
    $('gpModalBody').addEventListener('click', e => {
      const b = e.target.closest('[data-act]'); if (b) updateVisit(b.dataset.v, b.dataset.act === 'close');
    });
  }
  function updateHeader(d) {
    $('gpUserName').textContent = d.name;
    $('gpUserRole').textContent = 'Médico · ' + d.spec;
    $('gpAvatar').textContent = (personName(d.name).charAt(0) || 'M').toUpperCase();
    const sh = openShift(d.id);
    $('gpShift').className = 'pill ' + (sh ? 'green' : 'gray');
    $('gpShift').textContent = sh ? 'Ponto ativo desde ' + fmtTime(sh.in) : 'Fora do ponto';
  }
 
  /* ================= Ficha do paciente e atendimento ================= */
  function visitBlock(v) {
    const s = stayOf(v.stayId);
    const st = v.end ? '<span class="pill green">Encerrado</span>' : '<span class="pill blue">Em atendimento</span>';
    const body = v.end
      ? (v.notes ? `<p class="note">${esc(v.notes)}</p>` : '<p class="muted">Sem anotações.</p>')
      : `<div class="fld" style="margin-top:10px"><label for="n-${esc(v.id)}">Anotações do atendimento</label>
           <textarea id="n-${esc(v.id)}" data-notes="${esc(v.id)}" placeholder="Queixa, conduta, orientações...">${esc(v.notes || '')}</textarea></div>
         <div class="actions" style="margin-top:12px">
           <button type="button" class="btn secondary" data-act="save" data-v="${esc(v.id)}">Salvar anotação</button>
           <button type="button" class="btn" data-act="close" data-v="${esc(v.id)}">Encerrar atendimento</button></div>`;
    return `<div class="vblock"><div class="vhead"><strong>${esc(v.id)}</strong>${st}
      <span class="muted">${fmtDT(v.start)}${v.end ? ' → ' + fmtDT(v.end) + ' · ' + fmtDur(visitMs(v)) : ''}</span></div>
      <p class="muted" style="margin:0">Queixa: ${esc(s ? s.reason : '—')}</p>${body}</div>`;
  }
 
  function ficha(pid) {
    const d = getMe(), p = patientOf(pid); if (!d || !p) return;
    const vs = mine(d).filter(v => v.patientId === pid).sort(byStartDesc);
    const rets = retornosFor(d).filter(r => norm(r.paciente) === norm(p.name)).sort(retSort);
    openModal(`<h3 id="gpModalTitle">${esc(p.name)}</h3>
      <p class="sub">${esc(ageLabel(p.birth))} · nascimento ${esc(fmtDate(p.birth))}</p>
      ${rets.length ? '<h4>Retornos</h4><div class="records">' + rets.map(r => { const st = retStatus(r);
        return `<div class="record"><div><strong>${esc(fmtDate(r.data))}${r.hora ? ' às ' + esc(r.hora) : ''}</strong>${esc(r.obs || 'Sem observação')}</div><span class="pill ${st.cls}">${st.label}</span></div>`; }).join('') + '</div>' : ''}
      <h4>Atendimentos comigo (${vs.length})</h4>${vs.map(visitBlock).join('') || '<p class="empty">Nenhum atendimento.</p>'}`);
  }
 
  function updateVisit(id, finish) {
    reloadDb();   // garante que estamos alterando o dado mais recente
    const d = getMe(), v = d && db.visits.find(x => x.id === id && x.doctorId === d.id);
    if (!v || v.end) { closeModal(); draw(); return toast('Este atendimento já foi encerrado.'); }
    const ta = document.querySelector('[data-notes="' + id + '"]');
    if (ta) v.notes = ta.value.trim();                // campo extra "notes" no registro do atendimento
    if (finish) v.end = nowISO();
    save();
    if (finish) closeModal();
    draw();
    toast(finish ? 'Atendimento encerrado.' : 'Anotação salva.');
  }
 
  const P = {};   // renderizadores de cada página
 
  /* ================= MEUS PACIENTES ================= */
  P.pacientes = {
    init() {
      $('fSearch').addEventListener('input', () => draw());
      $('fStatus').addEventListener('change', () => draw());
      ['activeList', 'patTable'].forEach(id => $(id).addEventListener('click', e => { const b = e.target.closest('[data-pat]'); if (b) ficha(b.dataset.pat); }));
    },
    render(d) {
      const ms = mine(d), open = ms.filter(v => !v.end), done = ms.filter(v => v.end);
      const waiting = db.visits.filter(v => !v.end && !v.doctorId && v.spec === d.spec).sort((a, b) => new Date(a.start) - new Date(b.start));
      const rets = retornosFor(d).filter(isOpenRet);
      $('sSeen').textContent = new Set(done.map(v => v.patientId)).size;
      $('sOpen').textContent = open.length;
      $('sWait').textContent = waiting.length;
      $('sRet').textContent = rets.length;
      $('openBadge').textContent = open.length;
      $('waitBadge').textContent = waiting.length;
 
      $('activeList').innerHTML = open.map(v => { const p = patientOf(v.patientId), s = stayOf(v.stayId);
        return `<div class="care"><div><strong>${esc(p ? p.name : '—')}</strong>
          <span class="muted">${esc(ageLabel(p && p.birth))} · ${esc(s ? s.reason : '—')} · encaminhado às ${fmtTime(v.start)}</span></div>
          <button type="button" class="btn" data-pat="${esc(v.patientId)}">Abrir atendimento</button></div>`; }).join('')
        || '<p class="empty">Nenhum paciente em atendimento agora.</p>';
 
      $('waitList').innerHTML = waiting.map(v => { const p = patientOf(v.patientId), s = stayOf(v.stayId);
        return `<div class="record"><div><strong>${esc(p ? p.name : '—')}</strong><span class="muted">${esc(s ? s.reason : '—')} · ${esc(ageLabel(p && p.birth))}</span></div>
          <div><span class="pill orange">Aguardando</span><div class="muted">desde ${fmtTime(v.start)}</div></div></div>`; }).join('')
        || `<p class="empty">Ninguém aguardando para ${esc(d.spec)}.</p>`;
 
      // Todos os pacientes que já passaram comigo
      const q = norm($('fSearch').value), fs = $('fStatus').value;
      const retNames = new Set(rets.map(r => norm(r.paciente)));
      const rows = [...new Set(ms.map(v => v.patientId))].map(id => {
        const p = patientOf(id), vs = ms.filter(v => v.patientId === id).sort(byStartDesc), last = vs[0], s = stayOf(last.stayId);
        const key = vs.some(v => !v.end) ? 'atendimento' : retNames.has(norm(p ? p.name : '')) ? 'retorno' : 'atendido';
        const st = { atendimento: ['Em atendimento', 'blue'], retorno: ['Retorno pendente', 'orange'], atendido: ['Atendido', 'green'] }[key];
        return { id, p, n: vs.length, last, reason: s ? s.reason : '—', key, st };
      }).filter(r => (!q || norm(r.p ? r.p.name : '').includes(q)) && (!fs || r.key === fs))
        .sort((a, b) => new Date(b.last.start) - new Date(a.last.start));
      $('patCount').textContent = rows.length + (rows.length === 1 ? ' paciente' : ' pacientes');
      $('patTable').innerHTML = rows.map(r => `<tr>
        <td><div class="who"><span class="av">${esc(initials(r.p ? r.p.name : ''))}</span><div><strong>${esc(r.p ? r.p.name : '—')}</strong></div></div></td>
        <td>${esc(ageLabel(r.p && r.p.birth))}</td><td>${r.n}</td><td>${fmtDT(r.last.start)}</td><td>${esc(r.reason)}</td>
        <td><span class="pill ${r.st[1]}">${r.st[0]}</span></td>
        <td><button type="button" class="btn-sm" data-pat="${esc(r.id)}">Ficha</button></td></tr>`
      ).join('') || '<tr><td colspan="7">Nenhum paciente encontrado.</td></tr>';
    }
  };
 
  /* ================= MINHA AGENDA ================= */
  P.agenda = {
    day: dayKey(new Date()),
    init() {
      $('btnPrev').addEventListener('click', () => this.go(-1));
      $('btnNext').addEventListener('click', () => this.go(1));
      $('btnToday').addEventListener('click', () => { this.day = dayKey(new Date()); draw(); });
      $('week').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (b) { this.day = b.dataset.day; draw(); } });
    },
    go(n) { const [y, m, d] = this.day.split('-').map(Number); this.day = ymd(y, m - 1, d + n); draw(); },
    events(d, k) {
      const cons = mine(d).filter(v => dayKey(v.start) === k).map(v => { const p = patientOf(v.patientId), s = stayOf(v.stayId), t = new Date(v.start);
        return { at: t.getHours() * 60 + t.getMinutes(), time: fmtTime(v.start), who: p ? p.name : '—', tipo: 'Consulta', det: s ? s.reason : '—',
                 st: v.end ? { label: 'Encerrada', cls: 'green' } : { label: 'Em atendimento', cls: 'blue' } }; });
      const rets = retornosFor(d).filter(r => r.data === k).map(r => { const [h, m] = String(r.hora || '').split(':').map(Number);
        return { at: r.hora ? h * 60 + (m || 0) : 1440, time: r.hora || 'Sem horário', who: r.paciente, tipo: 'Retorno', det: r.obs || '—', st: retStatus(r) }; });
      return [...cons, ...rets].sort((a, b) => a.at - b.at);
    },
    render(d) {
      const [y, m, dd] = this.day.split('-').map(Number), sel = new Date(y, m - 1, dd), today = dayKey(new Date());
      const mon = new Date(y, m - 1, dd - ((sel.getDay() + 6) % 7));
      $('week').innerHTML = Array.from({ length: 7 }, (_, i) => {
        const dt = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i), k = dayKey(dt), n = this.events(d, k).length;
        return `<button type="button" class="day${k === this.day ? ' active' : ''}${k === today ? ' today' : ''}" data-day="${k}" aria-pressed="${k === this.day}">
          <small>${dt.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')}</small><b>${dt.getDate()}</b><i>${n ? n + (n === 1 ? ' item' : ' itens') : ''}</i></button>`;
      }).join('');
      const t = sel.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
      $('dayTitle').textContent = t.charAt(0).toUpperCase() + t.slice(1);
 
      const ev = this.events(d, this.day);
      $('agendaBadge').textContent = ev.length + (ev.length === 1 ? ' compromisso' : ' compromissos');
      $('agendaTable').innerHTML = ev.map(e => `<tr><td><strong>${esc(e.time)}</strong></td><td>${esc(e.who)}</td>
        <td><span class="badge">${e.tipo}</span></td><td>${esc(e.det)}</td><td><span class="pill ${e.st.cls}">${e.st.label}</span></td></tr>`
      ).join('') || '<tr><td colspan="5">Nenhum compromisso neste dia.</td></tr>';
 
      const ms = mine(d), rets = retornosFor(d), open = rets.filter(isOpenRet).sort(retSort);
      $('sCons').textContent = ms.filter(v => isToday(v.start)).length;
      $('sOpen').textContent = ms.filter(v => !v.end).length;
      $('sRetToday').textContent = rets.filter(r => r.data === today).length;
      $('sRetPend').textContent = open.length;
      $('nextList').innerHTML = open.slice(0, 8).map(r => { const st = retStatus(r);
        return `<div class="record"><div><strong>${esc(r.paciente)}</strong><span class="muted">${esc(fmtDate(r.data))}${r.hora ? ' às ' + esc(r.hora) : ''}</span></div><span class="pill ${st.cls}">${st.label}</span></div>`; }).join('')
        || '<p class="empty">Nenhum retorno pendente.</p>';
    }
  };
 
  /* ================= HISTÓRICO ================= */
  P.historico = {
    init() {
      $('fSearch').addEventListener('input', () => draw());
      $('fPeriod').addEventListener('change', () => draw());
      $('btnCsv').addEventListener('click', () => this.csv());
      $('histTable').addEventListener('click', e => { const b = e.target.closest('[data-notes-v]'); if (b) this.notes(b.dataset.notesV); });
    },
    rows(d) {
      const q = norm($('fSearch').value), fp = $('fPeriod').value;
      return mine(d).filter(v => v.end && inPeriod(v.end, fp) && (!q || norm((patientOf(v.patientId) || {}).name).includes(q)))
        .sort((a, b) => new Date(b.end) - new Date(a.end));
    },
    render(d) {
      const rows = this.rows(d);
      $('sDone').textContent = rows.length;
      $('sPat').textContent = new Set(rows.map(v => v.patientId)).size;
      $('sAvg').textContent = fmtDur(avg(rows.map(visitMs)));
      $('sNotes').textContent = rows.filter(v => v.notes).length;
      $('histCount').textContent = rows.length + (rows.length === 1 ? ' atendimento' : ' atendimentos');
      $('histNote').textContent = rows.length > 200 ? 'Mostrando os 200 mais recentes. Use os filtros ou o CSV para ver todos.' : '';
      $('histTable').innerHTML = rows.slice(0, 200).map(v => { const p = patientOf(v.patientId), s = stayOf(v.stayId);
        return `<tr><td><strong>${esc(v.id)}</strong></td><td>${esc(p ? p.name : '—')}</td><td>${esc(ageLabel(p && p.birth))}</td><td>${esc(s ? s.reason : '—')}</td>
          <td>${fmtDT(v.start)}</td><td>${fmtDT(v.end)}</td><td>${fmtDur(visitMs(v))}</td>
          <td>${v.notes ? `<button type="button" class="btn-sm" data-notes-v="${esc(v.id)}">Ver</button>` : '—'}</td></tr>`; }).join('')
        || '<tr><td colspan="8">Nenhum atendimento encerrado com esses filtros.</td></tr>';
 
      const shifts = db.shifts.filter(s => s.doctorId === d.id).sort((a, b) => new Date(b.in) - new Date(a.in)).slice(0, 15);
      $('shiftTable').innerHTML = shifts.map(s => `<tr><td>${fmtDT(s.in)}</td>
        <td>${s.out ? fmtDT(s.out) : '<span class="pill green">Em andamento</span>'}</td><td>${fmtDur(shiftMs(s))}</td></tr>`).join('')
        || '<tr><td colspan="3">Nenhum registro de ponto.</td></tr>';
    },
    notes(id) {
      const v = db.visits.find(x => x.id === id), p = v && patientOf(v.patientId); if (!v) return;
      openModal(`<h3 id="gpModalTitle">${esc(p ? p.name : '—')}</h3><p class="sub">${esc(v.id)} · ${fmtDT(v.start)} → ${fmtDT(v.end)}</p>
        <h4>Anotações do atendimento</h4><p class="note">${esc(v.notes || 'Sem anotações.')}</p>`);
    },
    csv() {
      const d = getMe(), rows = d ? this.rows(d) : [];
      if (!rows.length) return toast('Não há atendimentos para exportar.');
      downloadCsv('meu-historico-medcontrol.csv', ['Código', 'Paciente', 'Idade', 'Queixa', 'Chegada', 'Encerramento', 'Tempo total'],
        rows.map(v => { const p = patientOf(v.patientId), s = stayOf(v.stayId);
          return [v.id, p ? p.name : '', ageLabel(p && p.birth), s ? s.reason : '', fmtDT(v.start), fmtDT(v.end), fmtDur(visitMs(v))]; }));   // anotações clínicas ficam fora do CSV
    }
  };
 
  /* ================= Inicialização ================= */
  const key = document.body.dataset.page, page = P[key];
  if (!page) return;
  buildChrome(key);
  page.init();
 
  function draw() {
    const d = getMe();
    if (!d) { toast('Seu cadastro não foi encontrado. Fale com a Recepção.'); setTimeout(logout, 1800); return; }
    updateHeader(d);
    page.render(d);
  }
  window.addEventListener('storage', e => {          // atualiza quando a Recepção altera dados em outra aba
    if (e.key === null || e.key === KEY || e.key === FLUXOS_KEY) { reloadDb(); draw(); }
  });
  draw();
})();
 