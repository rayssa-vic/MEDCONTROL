// Cadastro de contas exclusivas da Recepção (API protegida para perfil admin).
const formUsuarioRecepcao = document.getElementById('formUsuarioRecepcao');
const feedbackUsuario = document.getElementById('usuarioFeedback');
const tabelaUsuarios = document.getElementById('listaUsuarios');

async function carregarUsuariosRecepcao() {
  if (!tabelaUsuarios) return;
  try {
    const usuarios = await api('/usuarios');
    tabelaUsuarios.innerHTML = usuarios.length ? usuarios.map(u => `
      <tr><td>${esc(u.nome)}</td><td>${esc(u.login)}</td><td>${u.perfil === 'admin' ? 'Gestor' : 'Recepção'}</td><td>${u.criado_em ? new Date(u.criado_em).toLocaleDateString('pt-BR') : '—'}</td></tr>
    `).join('') : '<tr><td colspan="4">Nenhum usuário cadastrado.</td></tr>';
  } catch (e) {
    tabelaUsuarios.innerHTML = `<tr><td colspan="4">${esc(e.message)}</td></tr>`;
  }
}

if (formUsuarioRecepcao) {
  formUsuarioRecepcao.addEventListener('submit', async (e) => {
    e.preventDefault();
    const botao = document.getElementById('btnCriarUsuario');
    feedbackUsuario.textContent = '';
    await comBotao(botao, async () => {
      try {
        await api('/usuarios', { metodo: 'POST', corpo: {
          nome: document.getElementById('novoUsuarioNome').value.trim(),
          login: document.getElementById('novoUsuarioLogin').value.trim(),
          senha: document.getElementById('novoUsuarioSenha').value,
          perfil: 'recepcao'
        }});
        feedbackUsuario.textContent = 'Acesso da Recepção criado com sucesso.';
        feedbackUsuario.style.color = '#258447';
        formUsuarioRecepcao.reset();
        await carregarUsuariosRecepcao();
      } catch (err) {
        feedbackUsuario.textContent = err.message;
        feedbackUsuario.style.color = '#a12622';
      }
    });
  });
  carregarUsuariosRecepcao();
}
