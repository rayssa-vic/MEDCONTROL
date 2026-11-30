
// A área gerencial é exclusiva do perfil administrador/gestor.
exigirPerfil(['admin']).then((usuario) => {
    if (!usuario) return;
    const nome = document.querySelector('.profile strong');
    if (nome) nome.textContent = usuario.nome;
});

const menuItems = document.querySelectorAll(".menu-item");
const pages = document.querySelectorAll(".page");
const pageTitle = document.getElementById("page-title");

const titles = {
    inicio: "Painel do Gestor",
    medicos: "Equipe Médica",
    recepcao: "Recepção",
    pacientes: "Pacientes Cadastrados",
    atendimentos: "Atendimentos da Unidade",
    relatorios: "Relatórios",
    previsao: "Previsão de Demanda"
};

function abrirPagina(nomePagina) {
    pages.forEach(page => {
        page.classList.toggle("active", page.id === nomePagina);
    });

    menuItems.forEach(item => {
        item.classList.toggle(
            "active",
            item.dataset.page === nomePagina
        );
    });

    pageTitle.textContent = titles[nomePagina] || "Painel do Gestor";
}

menuItems.forEach(item => {
    item.addEventListener("click", () => {
        abrirPagina(item.dataset.page);
    });
});

document.querySelectorAll("[data-go]").forEach(button => {
    button.addEventListener("click", () => {
        abrirPagina(button.dataset.go);
    });
});

function sair() {
    logout();
}
