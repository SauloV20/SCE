require('dotenv').config();

const express = require('express');
const session = require('express-session');
const path = require('path');
const { pool, initSchema } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

const ADMIN_USER = process.env.ADMIN_USER || 'admin';
const ADMIN_PASS = process.env.ADMIN_PASS || 'admin123';
const SESSION_SECRET = process.env.SESSION_SECRET || 'troque-este-segredo-em-producao';

app.use(express.json());
app.use(
  session({
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 12, // 12 horas
      // secure:true exige HTTPS; a maioria dos provedores de nuvem já termina TLS
      // antes do seu app (proxy), então deixamos "auto" via trust proxy abaixo.
      secure: process.env.NODE_ENV === 'production',
      sameSite: 'lax',
    },
  })
);
app.set('trust proxy', 1);

// ---------- Autenticação ----------
function requireAuth(req, res, next) {
  if (req.session && req.session.authenticated) return next();
  return res.status(401).json({ error: 'Não autenticado.' });
}

app.post('/api/login', (req, res) => {
  const { usuario, senha } = req.body || {};
  if (usuario === ADMIN_USER && senha === ADMIN_PASS) {
    req.session.authenticated = true;
    req.session.usuario = usuario;
    return res.json({ ok: true, usuario });
  }
  return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/session', (req, res) => {
  if (req.session && req.session.authenticated) {
    return res.json({ authenticated: true, usuario: req.session.usuario });
  }
  return res.json({ authenticated: false });
});

// ---------- API de chamados (protegida) ----------

// Lista todos os chamados, cada um já com seus comentários embutidos.
app.get('/api/tickets', requireAuth, async (req, res) => {
  try {
    const ticketsResult = await pool.query(
      'SELECT * FROM tickets ORDER BY atualizado_em DESC'
    );
    const commentsResult = await pool.query(
      'SELECT * FROM comentarios ORDER BY data ASC'
    );
    const commentsByTicket = {};
    for (const c of commentsResult.rows) {
      if (!commentsByTicket[c.ticket_id]) commentsByTicket[c.ticket_id] = [];
      commentsByTicket[c.ticket_id].push({
        autor: c.autor,
        texto: c.texto,
        data: c.data,
      });
    }
    const tickets = ticketsResult.rows.map((t) => ({
      id: t.id,
      titulo: t.titulo,
      solicitante: t.solicitante,
      setor: t.setor,
      categoria: t.categoria,
      prioridade: t.prioridade,
      descricao: t.descricao,
      tecnico: t.tecnico,
      status: t.status,
      criado_em: t.criado_em,
      atualizado_em: t.atualizado_em,
      comentarios: commentsByTicket[t.id] || [],
    }));
    res.json({ tickets });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao buscar chamados.' });
  }
});

// Cria um novo chamado.
app.post('/api/tickets', requireAuth, async (req, res) => {
  try {
    const {
      titulo,
      solicitante,
      setor = '',
      categoria = 'Outro',
      prioridade = 'Média',
      descricao = '',
      tecnico = '',
    } = req.body || {};

    if (!titulo || !titulo.trim() || !solicitante || !solicitante.trim()) {
      return res
        .status(400)
        .json({ error: 'Título e solicitante são obrigatórios.' });
    }

    const result = await pool.query(
      `INSERT INTO tickets (titulo, solicitante, setor, categoria, prioridade, descricao, tecnico, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Aberto') RETURNING *`,
      [titulo.trim(), solicitante.trim(), setor.trim(), categoria, prioridade, descricao.trim(), tecnico.trim()]
    );
    res.status(201).json({ ticket: { ...result.rows[0], comentarios: [] } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao criar chamado.' });
  }
});

// Atualiza status / prioridade / técnico de um chamado.
app.patch('/api/tickets/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { status, prioridade, tecnico } = req.body || {};

    const current = await pool.query('SELECT * FROM tickets WHERE id=$1', [id]);
    if (current.rows.length === 0) {
      return res.status(404).json({ error: 'Chamado não encontrado.' });
    }
    const t = current.rows[0];

    const result = await pool.query(
      `UPDATE tickets SET status=$1, prioridade=$2, tecnico=$3, atualizado_em=now()
       WHERE id=$4 RETURNING *`,
      [
        status || t.status,
        prioridade || t.prioridade,
        tecnico !== undefined ? tecnico.trim() : t.tecnico,
        id,
      ]
    );
    res.json({ ticket: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao atualizar chamado.' });
  }
});

// Exclui um chamado.
app.delete('/api/tickets/:id', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query('DELETE FROM tickets WHERE id=$1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'Chamado não encontrado.' });
    }
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao excluir chamado.' });
  }
});

// Adiciona um comentário a um chamado.
app.post('/api/tickets/:id/comentarios', requireAuth, async (req, res) => {
  try {
    const { id } = req.params;
    const { texto, autor } = req.body || {};
    if (!texto || !texto.trim()) {
      return res.status(400).json({ error: 'Comentário vazio.' });
    }

    const ticketResult = await pool.query('SELECT * FROM tickets WHERE id=$1', [id]);
    if (ticketResult.rows.length === 0) {
      return res.status(404).json({ error: 'Chamado não encontrado.' });
    }
    const t = ticketResult.rows[0];
    const autorFinal = (autor && autor.trim()) || t.tecnico || 'Equipe TI';

    await pool.query(
      'INSERT INTO comentarios (ticket_id, autor, texto) VALUES ($1,$2,$3)',
      [id, autorFinal, texto.trim()]
    );
    await pool.query('UPDATE tickets SET atualizado_em=now() WHERE id=$1', [id]);

    const updated = await pool.query('SELECT * FROM tickets WHERE id=$1', [id]);
    const comments = await pool.query(
      'SELECT autor, texto, data FROM comentarios WHERE ticket_id=$1 ORDER BY data ASC',
      [id]
    );
    res.status(201).json({ ticket: { ...updated.rows[0], comentarios: comments.rows } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao adicionar comentário.' });
  }
});

// ---------- Arquivos estáticos ----------
app.use(express.static(path.join(__dirname, 'public')));

// Página de login não exige autenticação; o resto do front-end é protegido
// no lado do cliente (app.js redireciona para /login.html se a sessão não existir).
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Healthcheck (útil para provedores de nuvem que fazem checagem de saúde do container).
app.get('/healthz', (req, res) => res.json({ ok: true }));

async function start() {
  try {
    await initSchema();
    app.listen(PORT, () => {
      console.log(`Central de Chamados rodando na porta ${PORT}`);
    });
  } catch (err) {
    console.error('Falha ao iniciar o servidor:', err);
    process.exit(1);
  }
}

start();
