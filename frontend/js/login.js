// =====================================================
// Login pela API: recepção/gestor (usuário + senha) e médico (nome + PIN)
// A senha é conferida no SERVIDOR; nada de usuário/senha fica no navegador.
// =====================================================
let perfilSelecionado = 'recepcao';

function switchTab(tipo, botao) {
  perfilSelecionado = tipo;
  document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
  if (botao) botao.classList.add('active');
  $('formRecepcao').style.display = (tipo === 'recepcao' || tipo === 'gestor') ? 'block' : 'none';
  $('formMedico').style.display = tipo === 'medico' ? 'block' : 'none';
  const btn = $('formRecepcao').querySelector('button[type="submit"]');
  btn.textContent = tipo === 'gestor' ? 'Entrar como Gestor' : 'Entrar na Recepção';
  if (tipo === 'medico') carregarMedicos();
}

async function carregarMedicos() {
  const sel = $('medSelect');
  try {
    const medicos = await api('/auth/medicos');
    sel.innerHTML = medicos.length
      ? medicos.map((m) => `<option value="${Number(m.id)}">${esc(m.nome)} (${esc(m.especialidade)})</option>`).join('')
      : '<option value="">Nenhum médico cadastrado</option>';
  } catch (e) {
    sel.innerHTML = '<option value="">Não foi possível carregar</option>';
    toast(e.message);
  }
}

function entrar(dados) {
  Sessao.salvar(dados);
  const perfil = dados.usuario.perfil;
  const medico = perfil === 'medico';
  const gestor = perfil === 'admin';
  // Compatibilidade: as telas ainda não migradas para a API leem estas duas chaves
  sessionStorage.setItem('userType', medico ? 'medico' : (gestor ? 'gestor' : 'recepcao'));
  sessionStorage.setItem('user', dados.usuario.nome);
  window.location.href = medico ? 'medico.html' : (gestor ? 'gestor.html' : 'recepcao.html');
}

async function loginPorPerfil(e) {
  e.preventDefault();
  const perfilEsperado = perfilSelecionado === 'gestor' ? 'admin' : 'recepcao';
  await comBotao(e.submitter, async () => {
    try {
      const dados = await api('/auth/login', {
        metodo: 'POST',
        corpo: { login: $('recUser').value, senha: $('recPass').value }
      });
      if (dados.usuario.perfil !== perfilEsperado) {
        toast(perfilEsperado === 'admin'
          ? 'Este acesso é exclusivo do Gestor. Selecione Recepção para entrar como recepcionista.'
          : 'Este acesso é exclusivo da Recepção. Selecione Gestor para entrar como administrador.');
        return;
      }
      entrar(dados);
    } catch (err) {
      toast(err.message);
    }
  });
}

async function loginMedico(e) {
  e.preventDefault();
  const medicoId = Number($('medSelect').value);
  if (!medicoId) return toast('Selecione um médico.');
  await comBotao(e.submitter, async () => {
    try {
      entrar(await api('/auth/login-medico', { metodo: 'POST', corpo: { medico_id: medicoId, senha: $('medPass').value } }));
    } catch (err) {
      toast(err.message);
    }
  });
}

// Primeiro acesso: só aparece se o banco ainda não tem nenhum administrador
async function primeiroAcesso(e) {
  e.preventDefault();
  if ($('setSenha').value !== $('setSenha2').value) return toast('As senhas não são iguais.');
  await comBotao(e.submitter, async () => {
    try {
      entrar(await api('/auth/primeiro-acesso', {
        metodo: 'POST',
        corpo: { nome: $('setNome').value, login: $('setLogin').value, senha: $('setSenha').value },
      }));
    } catch (err) {
      toast(err.message);
    }
  });
}

// Ao abrir a página: confirma que o servidor existe e se precisa criar o 1º administrador
async function verificarServidor() {
  try {
    const dados = await api('/auth/setup');
    if (dados.precisa_configurar) {
      $('areaLogin').style.display = 'none';
      $('formSetup').style.display = 'block';
    }
  } catch (err) {
    $('avisoServidor').textContent = err.message;
    $('avisoServidor').style.display = 'block';
  }
}

if (new URLSearchParams(location.search).get('expirou')) toast('Sua sessão expirou. Entre novamente.');
verificarServidor();
