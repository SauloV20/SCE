# Central de Chamados — SUPORTE.TI (versão em nuvem)

Sistema de abertura e gestão de chamados de suporte técnico (help desk), com
**backend em Node.js/Express**, **banco de dados PostgreSQL**, **login individual
por técnico**, **área administrativa**, **dashboard de indicadores** e **layout
adaptado para celular** — pronto para ser usado por toda a equipe, de qualquer
lugar e qualquer dispositivo.

## O que tem nesta versão

- Dados salvos em **PostgreSQL**, compartilhados por toda a equipe.
- **Login individual**: cada técnico/admin tem seu próprio usuário e senha
  (senhas armazenadas com hash bcrypt, nunca em texto puro).
- **Área do Administrador** (`/admin.html`), visível e acessível **somente**
  para usuários com papel de administrador — a proteção é feita no servidor,
  não apenas escondendo o link na tela.
- **Página "Finalizar & Dashboard"** (`/finalizar.html`): mostra indicadores
  úteis (chamados ativos, resolvidos hoje, tempo médio de resolução, carga por
  técnico, distribuição por categoria/prioridade) e permite finalizar chamados
  registrando a solução aplicada.
- **Layout responsivo**: no celular a tabela de chamados vira uma lista de
  cartões, os modais ocupam a tela toda (mais fáceis de usar com o dedo), os
  campos usam tamanho de fonte que evita zoom automático do iOS, e há um botão
  flutuante (+) para abrir "Novo chamado" rapidamente.
- Reforços de segurança (veja a seção dedicada abaixo).

## Estrutura do projeto

```
chamados/
├── server.js                 # Servidor Express: API REST, autenticação, segurança
├── db/
│   ├── index.js               # Conexão com PostgreSQL + criação do 1º administrador
│   └── schema.sql              # Estrutura das tabelas (criada/migrada automaticamente)
├── public/
│   ├── index.html              # Tela principal (lista e abertura de chamados)
│   ├── finalizar.html          # Dashboard + finalização de chamados
│   ├── admin.html              # Área administrativa (gestão de usuários)
│   ├── login.html              # Tela de login
│   ├── css/
│   │   ├── styles.css           # Estilos gerais + responsividade mobile
│   │   └── login.css            # Estilos da tela de login
│   └── js/
│       ├── app.js               # Lógica da tela principal
│       ├── finalizar.js         # Lógica do dashboard/finalização
│       ├── admin.js             # Lógica da área administrativa
│       └── login.js             # Lógica da tela de login
├── package.json
├── Dockerfile
├── docker-compose.yml
└── .env.example
```

## Rodando localmente (com Docker — mais simples)

Pré-requisito: [Docker](https://docs.docker.com/get-docker/) instalado.

```bash
docker compose up --build
```

Isso sobe automaticamente o banco PostgreSQL **e** a aplicação. Acesse
`http://localhost:3000` e faça login com o usuário administrador inicial
definido no `docker-compose.yml` (`ADMIN_BOOTSTRAP_USER` / `ADMIN_BOOTSTRAP_PASS`).

**Antes de usar a sério**, edite `ADMIN_BOOTSTRAP_USER`, `ADMIN_BOOTSTRAP_PASS` e
`SESSION_SECRET` no `docker-compose.yml` com valores próprios e fortes.

## Rodando localmente sem Docker

Pré-requisitos: Node.js 18+ e um PostgreSQL acessível.

```bash
npm install
cp .env.example .env
# edite o .env com os dados do seu banco PostgreSQL
npm start
```

## Colocando na nuvem para a empresa usar

Qualquer provedor que rode containers Docker ou aplicações Node.js funciona. Abaixo,
duas opções simples e com camada gratuita/baixo custo:

### Opção 1 — Render.com (recomendada, mais simples)

1. Crie uma conta em https://render.com e conecte seu repositório Git (suba este
   projeto para o GitHub/GitLab primeiro).
2. Em **New > PostgreSQL**, crie um banco de dados. Copie a "Internal Database URL"
   gerada.
3. Em **New > Web Service**, aponte para o repositório. O Render detecta o
   `Dockerfile` automaticamente (ou configure "Build Command": `npm install` e
   "Start Command": `node server.js`).
4. Em **Environment**, adicione as variáveis:
   - `DATABASE_URL` = a Internal Database URL copiada no passo 2
   - `DB_SSL` = `true`
   - `ADMIN_BOOTSTRAP_USER`, `ADMIN_BOOTSTRAP_PASS` = usuário/senha do 1º admin
   - `SESSION_SECRET` = uma string aleatória longa (ex: `openssl rand -hex 32`)
   - `NODE_ENV` = `production`
5. Deploy. O Render fornece uma URL pública (`https://seu-app.onrender.com`) —
   compartilhe com a equipe. Funciona no navegador do celular normalmente,
   sem precisar instalar nada.

### Opção 2 — Railway.app

1. Crie um projeto em https://railway.app, adicione o serviço **PostgreSQL** (um clique).
2. Adicione um segundo serviço a partir do seu repositório Git — o Railway detecta o
   `Dockerfile` sozinho.
3. No serviço da aplicação, em "Variables", adicione uma referência à variável
   `DATABASE_URL` do serviço PostgreSQL e as demais variáveis
   (`ADMIN_BOOTSTRAP_USER`, `ADMIN_BOOTSTRAP_PASS`, `SESSION_SECRET`, `DB_SSL=true`,
   `NODE_ENV=production`).
4. Gere um domínio público em "Settings > Networking".

### Opção 3 — Servidor próprio / VPS da empresa (Docker)

```bash
git clone <seu-repositorio>
cd chamados
# edite docker-compose.yml com senhas e segredo de sessão fortes
docker compose up -d --build
```

Configure um proxy reverso (Nginx, Caddy ou Traefik) na frente para expor com HTTPS
em um domínio da empresa, por exemplo `chamados.suaempresa.com.br` — HTTPS é
importante inclusive para o acesso funcionar bem em navegadores de celular.

## Login, usuários e permissões

- Na **primeira execução**, o sistema cria automaticamente um administrador usando
  `ADMIN_BOOTSTRAP_USER` / `ADMIN_BOOTSTRAP_PASS`. Depois disso essas variáveis não
  têm mais efeito.
- **Faça login com esse administrador e troque a senha (ou crie seu usuário
  definitivo) imediatamente.**
- Novos usuários (técnicos ou administradores) são criados pela **Área do
  Administrador** (`/admin.html`), dentro do próprio sistema — não é mais
  necessário editar variáveis de ambiente para adicionar alguém à equipe.
- Um administrador pode: criar usuários, promover/rebaixar entre "técnico" e
  "administrador", ativar/desativar contas e redefinir senhas. O sistema impede
  remover ou desativar o último administrador ativo, para a equipe nunca ficar
  sem acesso à área administrativa.
- Qualquer pessoa logada pode trocar a própria senha pela API `/api/me/senha`.

## Segurança

Pontos corrigidos/reforçados nesta versão:

- **Sem mais usuário/senha único compartilhado** — cada pessoa tem login próprio,
  o que também permite saber quem fez o quê (comentários e finalizações são
  assinados pelo usuário autenticado, nunca por um texto livre enviado pelo cliente).
- **Senhas com hash bcrypt** (nunca gravadas em texto puro).
- **Limite de tentativas de login** (rate limiting) para dificultar força bruta,
  além de um limite geral na API contra abuso.
- **Cabeçalhos de segurança HTTP** via Helmet, incluindo uma Content-Security-Policy
  que bloqueia scripts inline (proteção adicional contra XSS).
- **Sessão renovada no login** (evita fixação de sessão) e cookies `httpOnly`,
  `sameSite=strict` e `secure` em produção.
- **Área administrativa protegida no servidor**: quem não é admin recebe redirecionamento
  antes mesmo do HTML da página ser enviado — não depende de esconder um botão no
  front-end.
- **Validação e limite de tamanho de todos os campos** enviados pelo cliente
  (título, descrição, categoria, prioridade, status, etc.), com listas de valores
  permitidos no servidor.
- O servidor **recusa iniciar em produção** sem um `SESSION_SECRET` forte definido.
- Textos exibidos na tela sempre passam por escape antes de ir para o HTML
  (proteção contra XSS armazenado).

## Backup dos dados

```bash
pg_dump "$DATABASE_URL" > backup-chamados-$(date +%Y%m%d).sql
```

A maioria dos provedores de nuvem (Render, Railway, Supabase, Neon) já oferece
backup automático do banco.

## Tecnologias

- Node.js + Express (backend / API REST)
- PostgreSQL (banco de dados)
- express-session + bcryptjs (login individual e senhas com hash)
- helmet + express-rate-limit (segurança HTTP e proteção contra força bruta)
- HTML5, CSS3, JavaScript puro (front-end responsivo, sem frameworks)
- Docker / Docker Compose (empacotamento e deploy)
