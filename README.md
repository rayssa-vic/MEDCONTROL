# MedControl

Sistema web desenvolvido como projeto acadêmico para ajudar na organização e no acompanhamento dos atendimentos em unidades de saúde, como hospitais e Unidades de Pronto Atendimento (UPAs).

O sistema reúne informações de pacientes, médicos e movimentações internas da unidade em uma única plataforma.

## Funcionalidades

- **Recepção:** cadastro de pacientes e médicos, registro de entrada e consulta ao histórico de atendimentos.
- **Área médica:** acesso do profissional, acompanhamento das informações relacionadas aos atendimentos e registro de justificativa de saída durante o expediente.
- **Fluxo de pacientes:** acompanhamento das etapas de farmácia, repouso/observação e retorno.
- **Gestão:** painel para visualizar informações gerais da unidade, registros da recepção, pacientes, médicos e relatórios.
- **Previsão de demanda:** tela demonstrativa com níveis de movimento. A previsão real depende da integração e validação de um modelo de Machine Learning com dados históricos.
- **Acesso por perfil:** controle de acesso para recepção, médico e administrador/gestor.

## Tecnologias utilizadas

- HTML, CSS e JavaScript no front-end.
- Node.js e Express no back-end.
- PostgreSQL como banco de dados, com hospedagem possível no Neon.
- Autenticação com JSON Web Token (JWT) e senhas armazenadas com hash.

## Estrutura do projeto

```text
medcontrol-Copia/
├── backend/       # Servidor, rotas, controladores e acesso ao banco
├── database/     # Estrutura do banco e criação do primeiro usuário
├── frontend/     # Páginas, estilos, imagens e scripts do sistema
├── .env.example  # Exemplo das variáveis necessárias
├── package.json
├── package-lock.json
└── render.yaml    # Configuração de publicação no Render
```

## Requisitos

- Node.js 20.
- npm.
- Banco de dados PostgreSQL.

## Configuração do banco de dados

1. Crie um banco PostgreSQL (por exemplo, no Neon).
2. Abra o SQL Editor do banco e execute o arquivo `database/schema.sql`.
3. Se estiver atualizando um banco que já possui a estrutura anterior, confira se a migração `database/migracao_fluxo_farmacia_repouso.sql` é necessária e execute-a uma única vez.
4. Guarde a URL de conexão do banco. Ela será configurada no arquivo `.env` local ou nas variáveis de ambiente do serviço de hospedagem.

Não execute novamente uma migração já aplicada. Não apague um banco que contenha dados importantes.

## Executar localmente

Abra a pasta `medcontrol-Copia` no VS Code e execute no terminal:

```bash
npm install
```

Crie uma cópia do arquivo `.env.example` com o nome `.env` e preencha, no mínimo, estas variáveis:

```env
DATABASE_URL=sua_url_de_conexao_postgresql
JWT_SECRET=seu_segredo_com_pelo_menos_32_caracteres
PORT=3000
NODE_ENV=development
```

Para gerar um segredo JWT, execute:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Depois, inicie o servidor:

```bash
npm start
```

Acesse no navegador: http://localhost:3000

Mantenha o terminal aberto enquanto estiver usando o sistema. Para encerrar o servidor, pressione `Ctrl + C` no terminal.

## Primeiro acesso

Quando o banco ainda não tiver um administrador cadastrado, a tela inicial apresenta a opção de criar o primeiro administrador. Após criar o acesso, entre com o usuário e a senha definidos. O perfil administrador é direcionado ao painel de gestão.

## Publicação no GitHub e Render

1. Crie um repositório no GitHub.
2. Envie os arquivos do projeto para o repositório, mantendo a pasta `medcontrol-Copia` como raiz do projeto (ou envie o conteúdo dela como raiz).
3. No Render, crie um serviço usando o repositório e a configuração do arquivo `render.yaml` (Blueprint).
4. Configure no Render a variável `DATABASE_URL` com a URL do PostgreSQL.
5. O `render.yaml` configura o comando de instalação e inicialização e gera o `JWT_SECRET` automaticamente.
6. Após a publicação, acesse o endereço fornecido pelo Render e teste os perfis e as funcionalidades.

Se o `render.yaml` estiver dentro de uma subpasta, configure no Render o diretório raiz (`Root Directory`) para essa pasta antes de criar o Blueprint.

## Segurança

- **Nunca envie o arquivo `.env` para o GitHub.**
- Não publique senhas, tokens ou URLs de conexão com credenciais.
- O arquivo `.gitignore` está configurado para ignorar arquivos `.env` e a pasta `node_modules`.
- O arquivo `.env.example` contém apenas nomes e exemplos de variáveis; não coloque credenciais reais nele.
- Use HTTPS na publicação, especialmente para os recursos que acessam a câmera.

## Testes

Para executar os testes automatizados disponíveis:

```bash
npm test
```

Antes de apresentar ou publicar uma versão, teste o login, os perfis de acesso, os cadastros, o fluxo de pacientes e a conexão com o banco de dados.

## Observação sobre o projeto

O MedControl é um projeto acadêmico em desenvolvimento. Algumas informações e telas, como a previsão de demanda, podem estar em modo demonstrativo e precisam ser validadas com dados reais e testes antes de qualquer utilização em uma unidade de saúde.
