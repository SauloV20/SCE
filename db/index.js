const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error(
    'ERRO: variável de ambiente DATABASE_URL não definida.\n' +
    'Defina-a apontando para um banco PostgreSQL (veja .env.example).'
  );
  process.exit(1);
}

const useSSL = process.env.DB_SSL !== 'false';

const pool = new Pool({
  connectionString,
  ssl: useSSL ? { rejectUnauthorized: false } : false,
});

async function initSchema() {
  const schemaPath = path.join(__dirname, 'schema.sql');
  const schema = fs.readFileSync(schemaPath, 'utf8');
  await pool.query(schema);
  console.log('Schema do banco de dados verificado/criado com sucesso.');
}

// Cria o primeiro usuário administrador, apenas se a tabela de usuários
// estiver vazia (primeira execução). Depois disso, contas são gerenciadas
// pela Área do Administrador dentro do próprio sistema.
async function seedAdminIfNeeded() {
  const { rows } = await pool.query('SELECT COUNT(*)::int AS total FROM usuarios');
  if (rows[0].total > 0) return;

  const usuario = process.env.ADMIN_BOOTSTRAP_USER || 'admin';
  const senha = process.env.ADMIN_BOOTSTRAP_PASS;

  if (!senha) {
    console.warn(
      'AVISO: nenhum usuário cadastrado e ADMIN_BOOTSTRAP_PASS não foi definida.\n' +
      'Defina ADMIN_BOOTSTRAP_USER e ADMIN_BOOTSTRAP_PASS no ambiente para criar o' +
      ' primeiro administrador automaticamente.'
    );
    return;
  }

  const hash = await bcrypt.hash(senha, 12);
  await pool.query(
    `INSERT INTO usuarios (nome, usuario, senha_hash, role, ativo)
     VALUES ($1,$2,$3,'admin', true)`,
    ['Administrador', usuario, hash]
  );
  console.log(
    `Usuário administrador inicial "${usuario}" criado. ` +
    'Faça login e troque a senha o quanto antes.'
  );
}

module.exports = { pool, initSchema, seedAdminIfNeeded };
