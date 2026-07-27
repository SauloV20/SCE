require('dotenv').config();

const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const bcrypt = require('bcryptjs');
const path = require('path');
const { pool, initSchema, seedAdminIfNeeded } = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;
const isProd = process.env.NODE_ENV === 'production';

const SESSION_SECRET = process.env.SESSION_SECRET;
const INSECURE_DEFAULT_SECRET = 'troque-este-segredo-em-producao';

// ---------- Checagens de segurança na inicialização ----------
if (isProd && (!SESSION_SECRET || SESSION_SECRET === INSECURE_DEFAULT_SECRET)) {
  console.error(
    'ERRO FATAL: defina uma variável de ambiente SESSION_SECRET forte e única em produção ' +
    '(ex: gere com `openssl rand -hex 32`). O servidor não será iniciado sem isso.'
  );
  process.exit(1);
}

// ---------- Segurança HTTP básica ----------
app.disable('x-powered-by');
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // 'unsafe-inline' aqui cobre apenas os atributos style="" usados no HTML
        // (cores/gradientes dos cartões). Scripts inline continuam bloqueados
        // acima em scriptSrc, que é o que de fato importa contra XSS.
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);

app.use(express.json({ limit: '150kb' }));
app.set('trust proxy', 1);

app.use(
  session({
    secret: SESSION_SECRET || INSECURE_DEFAULT_SECRET,
    name: 'sid',
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      maxAge: 1000 * 60 * 60 * 12,
      secure: isProd,
      sameSite: 'strict',
    },
  })
);

const loginLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Muitas tentativas de login. Aguarde alguns minutos e tente novamente.' },
});

const apiLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 600,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

const CATEGORIAS = ['Hardware', 'Software', 'Rede', 'Acesso / Senha', 'Impressora', 'Outro'];
const PRIORIDADES = ['Baixa', 'Média', 'Alta', 'Crítica'];
const STATUSES = ['Aberto', 'Em andamento', 'Aguardando', 'Resolvido', 'Fechado'];
const ROLES = ['admin', 'tecnico'];

function clip(str, max) {
  return (str || '').toString().trim().slice(0, max);
}

function requireAuth(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.status(401).json({ error: 'Não autenticado.' });
}

function requireAdmin(req, res, next) {
  if (req.session && req.session.userId && req.session.role === 'admin') return next();
  return res.status(403).json({ error: 'Acesso restrito a administradores.' });
}

function requireAuthPage(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.redirect('/login.html');
}

function requireAdminPage(req, res, next) {
  if (req.session && req.session.userId && req.session.role === 'admin') return next();
  return res.redirect('/');
}

app.post('/api/login', loginLimiter, async (req, res) => {
  try {
    const usuario = clip(req.body && req.body.usuario, 100);
    const senha = (req.body && req.body.senha) || '';
    if (!usuario || !senha) {
      return res.status(400).json({ error: 'Informe usuário e senha.' });
    }

    const result = await pool.query(
      'SELECT * FROM usuarios WHERE usuario = $1 AND ativo = true',
      [usuario]
    );
    const user = result.rows[0];

    if (!user) {
      await bcrypt.compare(senha, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinva');
      return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
    }

    const ok = await bcrypt.compare(senha, user.senha_hash);
    if (!ok) {
      return res.status(401).json({ error: 'Usuário ou senha inválidos.' });
    }

    req.session.regenerate((err) => {
      if (err) {
        console.error(err);
        return res.status(500).json({ error: 'Erro ao iniciar sessão.' });
      }
      req.session.userId = user.id;
      req.session.usuario = user.usuario;
      req.session.nome = user.nome;
      req.session.role = user.role;
      return res.json({ ok: true, usuario: user.usuario, nome: user.nome, role: user.role });
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao autenticar.' });
  }
});

app.post('/api/logout', (req, res) => {
  req.session.destroy(() => res.json({ ok: true }));
});

app.get('/api/session', (req, res) => {
  if (req.session && req.session.userId) {
    return res.json({
      authenticated: true,
      usuario: req.session.usuario,
      nome: req.session.nome,
      role: req.session.role,
    });
  }
  return res.json({ authenticated: false });
});

app.post('/api/me/senha', requireAuth, async (req, res) => {
  try {
    const senhaAtual = (req.body && req.body.senhaAtual) || '';
    const novaSenha = (req.body && req.body.novaSenha) || '';
    if (!novaSenha || novaSenha.length < 8) {
      return res.status(400).json({ error: 'A nova senha deve ter ao menos 8 caracteres.' });
    }
    const result = await pool.query('SELECT * FROM usuarios WHERE id=$1', [req.session.userId]);
    const user = result.rows[0];
    if (!user) return res.status(404).json({ error: 'Usuário não encontrado.' });

    const ok = await bcrypt.compare(senhaAtual, user.senha_hash);
    if (!ok) return res.status(401).json({ error: 'Senha atual incorreta.' });

    const hash = await bcrypt.hash(novaSenha, 12);
    await pool.query('UPDATE usuarios SET senha_hash=$1 WHERE id=$2', [hash, user.id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao trocar senha.' });
  }
});

app.get('/api/tickets', requireAuth, async (req, res) => {
  try {
    const ticketsResult = await pool.query('SELECT * FROM tickets ORDER BY atualizado_em DESC');
    const commentsResult = await pool.query('SELECT * FROM comentarios ORDER BY data ASC');
    const commentsByTicket = {};
    for (const c of commentsResult.rows) {
      if (!commentsByTicket[c.ticket_id]) commentsByTicket[c.ticket_id] = [];
      commentsByTicket[c.ticket_id].push({ autor: c.autor, texto: c.texto, data: c.data });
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
      resolucao: t.resolucao,
      finalizado_em: t.finalizado_em,
      finalizado_por: t.finalizado_por,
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

app.post('/api/tickets', requireAuth, async (req, res) => {
  try {
    const titulo = clip(req.body && req.body.titulo, 200);
    const solicitante = clip(req.body && req.body.solicitante, 150);
    const setor = clip(req.body && req.body.setor, 100);
    const descricao = clip(req.body && req.body.descricao, 5000);
    const tecnico = clip(req.body && req.body.tecnico, 100);
    let categoria = clip(req.body && req.body.categoria, 50) || 'Outro';
    let prioridade = clip(req.body && req.body.prioridade, 20) || 'Média';

    if (!titulo || !solicitante) {
      return res.status(400).json({ error: 'Título e solicitante são obrigatórios.' });
    }
    if (!CATEGORIAS.includes(categoria)) categoria = 'Outro';
    if (!PRIORIDADES.includes(prioridade)) prioridade = 'Média';

    const result = await pool.query(
      `INSERT INTO tickets (titulo, solicitante, setor, categoria, prioridade, descricao, tecnico, status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'Aberto') RETURNING *`,
      [titulo, solicitante, setor, categoria, prioridade, descricao, tecnico]
    );
    res.status(201).json({ ticket: { ...result.rows[0], comentarios: [] } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao criar chamado.' });
  }
});

app.patch('/api/tickets/:id', requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido.' });

    const current = await pool.query('SELECT * FROM tickets WHERE id=$1', [id]);
    if (current.rows.length === 0) return res.status(404).json({ error: 'Chamado não encontrado.' });
    const t = current.rows[0];

    let status = req.body && req.body.status;
    let prioridade = req.body && req.body.prioridade;
    const tecnico = req.body && req.body.tecnico;

    if (status !== undefined && !STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Status inválido.' });
    }
    if (prioridade !== undefined && !PRIORIDADES.includes(prioridade)) {
      return res.status(400).json({ error: 'Prioridade inválida.' });
    }

    const result = await pool.query(
      `UPDATE tickets SET status=$1, prioridade=$2, tecnico=$3, atualizado_em=now()
       WHERE id=$4 RETURNING *`,
      [status || t.status, prioridade || t.prioridade, tecnico !== undefined ? clip(tecnico, 100) : t.tecnico, id]
    );
    res.json({ ticket: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao atualizar chamado.' });
  }
});

app.patch('/api/tickets/:id/finalizar', requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido.' });

    const status = (req.body && req.body.status) || 'Resolvido';
    const resolucao = clip(req.body && req.body.resolucao, 5000);

    if (!['Resolvido', 'Fechado'].includes(status)) {
      return res.status(400).json({ error: 'Status de finalização inválido.' });
    }
    if (!resolucao) {
      return res.status(400).json({ error: 'Descreva como o chamado foi resolvido.' });
    }

    const current = await pool.query('SELECT * FROM tickets WHERE id=$1', [id]);
    if (current.rows.length === 0) return res.status(404).json({ error: 'Chamado não encontrado.' });

    const result = await pool.query(
      `UPDATE tickets SET status=$1, resolucao=$2, finalizado_em=now(), finalizado_por=$3, atualizado_em=now()
       WHERE id=$4 RETURNING *`,
      [status, resolucao, req.session.nome || req.session.usuario, id]
    );

    await pool.query(
      'INSERT INTO comentarios (ticket_id, autor, texto) VALUES ($1,$2,$3)',
      [id, req.session.nome || req.session.usuario, `Chamado finalizado (${status}): ${resolucao}`]
    );

    const comments = await pool.query(
      'SELECT autor, texto, data FROM comentarios WHERE ticket_id=$1 ORDER BY data ASC',
      [id]
    );

    res.json({ ticket: { ...result.rows[0], comentarios: comments.rows } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao finalizar chamado.' });
  }
});

app.delete('/api/tickets/:id', requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido.' });
    const result = await pool.query('DELETE FROM tickets WHERE id=$1 RETURNING id', [id]);
    if (result.rows.length === 0) return res.status(404).json({ error: 'Chamado não encontrado.' });
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao excluir chamado.' });
  }
});

app.post('/api/tickets/:id/comentarios', requireAuth, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido.' });
    const texto = clip(req.body && req.body.texto, 2000);
    if (!texto) return res.status(400).json({ error: 'Comentário vazio.' });

    const ticketResult = await pool.query('SELECT * FROM tickets WHERE id=$1', [id]);
    if (ticketResult.rows.length === 0) return res.status(404).json({ error: 'Chamado não encontrado.' });
    const t = ticketResult.rows[0];
    const autorFinal = req.session.nome || req.session.usuario || t.tecnico || 'Equipe TI';

    await pool.query('INSERT INTO comentarios (ticket_id, autor, texto) VALUES ($1,$2,$3)', [id, autorFinal, texto]);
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

app.get('/api/dashboard', requireAuth, async (req, res) => {
  try {
    const ticketsResult = await pool.query('SELECT * FROM tickets');
    const tickets = ticketsResult.rows;

    const porStatus = {};
    STATUSES.forEach((s) => (porStatus[s] = 0));
    const porCategoria = {};
    CATEGORIAS.forEach((c) => (porCategoria[c] = 0));
    const porPrioridadeAtiva = {};
    PRIORIDADES.forEach((p) => (porPrioridadeAtiva[p] = 0));
    const porTecnico = {};

    let resolvidosHoje = 0;
    let somaHorasResolucao = 0;
    let countResolucao = 0;
    const hoje = new Date();

    for (const t of tickets) {
      if (porStatus[t.status] !== undefined) porStatus[t.status]++;
      if (porCategoria[t.categoria] !== undefined) porCategoria[t.categoria]++;

      const ativo = t.status !== 'Resolvido' && t.status !== 'Fechado';
      if (ativo && porPrioridadeAtiva[t.prioridade] !== undefined) porPrioridadeAtiva[t.prioridade]++;
      if (ativo) {
        const chave = t.tecnico && t.tecnico.trim() ? t.tecnico.trim() : 'Não atribuído';
        porTecnico[chave] = (porTecnico[chave] || 0) + 1;
      }

      if (t.finalizado_em) {
        const f = new Date(t.finalizado_em);
        if (f.getDate() === hoje.getDate() && f.getMonth() === hoje.getMonth() && f.getFullYear() === hoje.getFullYear()) {
          resolvidosHoje++;
        }
        const horas = (f - new Date(t.criado_em)) / (1000 * 60 * 60);
        if (horas >= 0) {
          somaHorasResolucao += horas;
          countResolucao++;
        }
      }
    }

    const abertosAtivos = tickets.filter((t) => t.status !== 'Resolvido' && t.status !== 'Fechado');
    const maisAntigoAberto = abertosAtivos.map((t) => t.criado_em).sort((a, b) => new Date(a) - new Date(b))[0] || null;

    res.json({
      totalChamados: tickets.length,
      porStatus,
      porCategoria,
      porPrioridadeAtiva,
      porTecnico,
      resolvidosHoje,
      tempoMedioResolucaoHoras: countResolucao ? somaHorasResolucao / countResolucao : null,
      chamadosAtivos: abertosAtivos.length,
      maisAntigoAberto,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao calcular indicadores do dashboard.' });
  }
});

app.get('/api/admin/usuarios', requireAuth, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query('SELECT id, nome, usuario, role, ativo, criado_em FROM usuarios ORDER BY criado_em ASC');
    res.json({ usuarios: result.rows });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao listar usuários.' });
  }
});

app.post('/api/admin/usuarios', requireAuth, requireAdmin, async (req, res) => {
  try {
    const nome = clip(req.body && req.body.nome, 150);
    const usuario = clip(req.body && req.body.usuario, 100).toLowerCase();
    const senha = (req.body && req.body.senha) || '';
    let role = clip(req.body && req.body.role, 20) || 'tecnico';

    if (!nome || !usuario) return res.status(400).json({ error: 'Nome e usuário são obrigatórios.' });
    if (senha.length < 8) return res.status(400).json({ error: 'A senha deve ter ao menos 8 caracteres.' });
    if (!ROLES.includes(role)) role = 'tecnico';

    const existing = await pool.query('SELECT id FROM usuarios WHERE usuario=$1', [usuario]);
    if (existing.rows.length > 0) return res.status(409).json({ error: 'Já existe um usuário com esse nome de login.' });

    const hash = await bcrypt.hash(senha, 12);
    const result = await pool.query(
      `INSERT INTO usuarios (nome, usuario, senha_hash, role, ativo)
       VALUES ($1,$2,$3,$4,true) RETURNING id, nome, usuario, role, ativo, criado_em`,
      [nome, usuario, hash, role]
    );
    res.status(201).json({ usuario: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao criar usuário.' });
  }
});

app.patch('/api/admin/usuarios/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido.' });

    const current = await pool.query('SELECT * FROM usuarios WHERE id=$1', [id]);
    if (current.rows.length === 0) return res.status(404).json({ error: 'Usuário não encontrado.' });
    const u = current.rows[0];

    let { role, ativo, novaSenha } = req.body || {};
    if (role !== undefined && !ROLES.includes(role)) {
      return res.status(400).json({ error: 'Papel (role) inválido.' });
    }

    if ((role === 'tecnico' || ativo === false) && u.role === 'admin') {
      const { rows } = await pool.query(
        "SELECT COUNT(*)::int AS total FROM usuarios WHERE role='admin' AND ativo=true AND id<>$1",
        [id]
      );
      if (rows[0].total === 0) {
        return res.status(400).json({ error: 'Não é possível remover o último administrador ativo.' });
      }
    }

    let senha_hash = u.senha_hash;
    if (novaSenha) {
      if (novaSenha.length < 8) return res.status(400).json({ error: 'A nova senha deve ter ao menos 8 caracteres.' });
      senha_hash = await bcrypt.hash(novaSenha, 12);
    }

    const result = await pool.query(
      `UPDATE usuarios SET role=$1, ativo=$2, senha_hash=$3 WHERE id=$4
       RETURNING id, nome, usuario, role, ativo, criado_em`,
      [role !== undefined ? role : u.role, ativo !== undefined ? !!ativo : u.ativo, senha_hash, id]
    );

    if (req.session.userId === id) req.session.role = result.rows[0].role;

    res.json({ usuario: result.rows[0] });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao atualizar usuário.' });
  }
});

app.delete('/api/admin/usuarios/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id)) return res.status(400).json({ error: 'ID inválido.' });
    if (id === req.session.userId) return res.status(400).json({ error: 'Você não pode excluir sua própria conta.' });

    const current = await pool.query('SELECT * FROM usuarios WHERE id=$1', [id]);
    if (current.rows.length === 0) return res.status(404).json({ error: 'Usuário não encontrado.' });
    if (current.rows[0].role === 'admin') {
      const { rows } = await pool.query(
        "SELECT COUNT(*)::int AS total FROM usuarios WHERE role='admin' AND ativo=true AND id<>$1",
        [id]
      );
      if (rows[0].total === 0) return res.status(400).json({ error: 'Não é possível excluir o último administrador ativo.' });
    }

    await pool.query('DELETE FROM usuarios WHERE id=$1', [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Erro ao excluir usuário.' });
  }
});

// ---------- Páginas ----------
app.get('/admin.html', requireAuthPage, requireAdminPage, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});
app.get('/finalizar.html', requireAuthPage, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'finalizar.html'));
});
app.get(['/', '/index.html'], requireAuthPage, (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.use(express.static(path.join(__dirname, 'public')));

app.get('/healthz', (req, res) => res.json({ ok: true }));

async function start() {
  try {
    await initSchema();
    await seedAdminIfNeeded();
    app.listen(PORT, () => {
      console.log(`Central de Chamados rodando na porta ${PORT}`);
    });
  } catch (err) {
    console.error('Falha ao iniciar o servidor:', err);
    process.exit(1);
  }
}

start();
