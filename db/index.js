const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

// A connection string vem da variável de ambiente DATABASE_URL.
// Em quase todo provedor de nuvem (Render, Railway, Fly.io, Supabase, Neon, etc.)
// essa variável já é fornecida automaticamente ao anexar um banco PostgreSQL.
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  console.error(
    'ERRO: variável de ambiente DATABASE_URL não definida.\n' +
    'Defina-a apontando para um banco PostgreSQL (veja .env.example).'
  );
  process.exit(1);
}

// Muitos provedores de nuvem exigem SSL para conexões externas.
// DB_SSL=false pode ser usado para desativar (ex: Postgres local/Docker).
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

module.exports = { pool, initSchema };
