# Central de Chamados — SUPORTE.TI (versão em nuvem)

Sistema de abertura e gestão de chamados de suporte técnico (help desk), agora com
**backend em Node.js/Express**, **banco de dados PostgreSQL** e **login**, pronto para
ser usado por toda a equipe a partir de qualquer lugar.

## O que mudou em relação à versão original

- Os dados deixaram de ficar no `localStorage` do navegador e passaram a ser
  salvos em um **banco de dados PostgreSQL real**, compartilhado por todos os usuários.
- Foi adicionado um **backend em Node/Express** que expõe uma API REST (`/api/...`).
- Foi adicionada uma **tela de login** simples (usuário/senha únicos da equipe,
  configuráveis por variável de ambiente).
- O projeto ganhou `Dockerfile` e `docker-compose.yml`, podendo ser hospedado em
  praticamente qualquer provedor de nuvem ou servidor próprio.

## Estrutura do projeto

```
chamados/
├── server.js              # Servidor Express (API REST + login + arquivos estáticos)
├── db/
│   ├── index.js            # Conexão com PostgreSQL
│   └── schema.sql           # Estrutura das tabelas (criada automaticamente)
├── public/
│   ├── index.html           # Tela principal do sistema
│   ├── login.html           # Tela de login
│   ├── css/styles.css
│   └── js/app.js            # Lógica do front-end (consome a API)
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
`http://localhost:3000`, faça login com:

- usuário: `admin`
- senha: `troque-esta-senha` (definida no `docker-compose.yml`)

**Antes de usar a sério**, edite as variáveis `ADMIN_USER`, `ADMIN_PASS` e
`SESSION_SECRET` dentro do `docker-compose.yml`.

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
   - `ADMIN_USER`, `ADMIN_PASS`, `SESSION_SECRET` = defina valores próprios
   - `NODE_ENV` = `production`
5. Deploy. O Render fornece uma URL pública (`https://seu-app.onrender.com`) —
   compartilhe com a equipe.

### Opção 2 — Railway.app

1. Crie um projeto em https://railway.app, adicione o serviço **PostgreSQL** (um clique).
2. Adicione um segundo serviço a partir do seu repositório Git — o Railway detecta o
   `Dockerfile` sozinho.
3. No serviço da aplicação, em "Variables", adicione uma referência à variável
   `DATABASE_URL` do serviço PostgreSQL (Railway permite linkar automaticamente) e as
   demais variáveis (`ADMIN_USER`, `ADMIN_PASS`, `SESSION_SECRET`, `DB_SSL=true`,
   `NODE_ENV=production`).
4. Gere um domínio público em "Settings > Networking".

### Opção 3 — Servidor próprio / VPS da empresa (Docker)

Se a empresa já tem um servidor (VPS, servidor on-premise, etc.):

```bash
git clone <seu-repositorio>
cd chamados
# edite docker-compose.yml com senhas e segredo de sessão fortes
docker compose up -d --build
```

Configure um proxy reverso (Nginx, Caddy ou Traefik) na frente para expor com HTTPS
em um domínio da empresa, por exemplo `chamados.suaempresa.com.br`.

## Login e usuários

Por padrão existe **um único usuário/senha compartilhado** pela equipe de TI,
definido via variáveis de ambiente `ADMIN_USER` e `ADMIN_PASS`. É o modelo mais simples
para começar. Se depois você quiser login individual por técnico (cada um com seu
próprio usuário e histórico de ações), posso evoluir o sistema para isso — é só pedir.

## Backup dos dados

Como os dados agora ficam no PostgreSQL, faça backups periódicos com `pg_dump`,
por exemplo:

```bash
pg_dump "$DATABASE_URL" > backup-chamados-$(date +%Y%m%d).sql
```

A maioria dos provedores de nuvem (Render, Railway, Supabase, Neon) já oferece
backup automático do banco.

## Tecnologias

- Node.js + Express (backend / API REST)
- PostgreSQL (banco de dados)
- express-session (login/autenticação)
- HTML5, CSS3, JavaScript puro (front-end, sem frameworks)
- Docker / Docker Compose (empacotamento e deploy)
