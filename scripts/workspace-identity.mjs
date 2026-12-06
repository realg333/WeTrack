import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@libsql/client';
import { cloudCredentials } from '../server/cloud.mjs';
import { accountEmail, hashAccountPassword, identityMigration } from '../server/identity.mjs';

const schema = [
  `CREATE TABLE identity_users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL
  )`,
  `CREATE TABLE workspace_memberships (
    user_id TEXT NOT NULL REFERENCES identity_users(id) ON DELETE CASCADE,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK(role IN ('owner','member')),
    PRIMARY KEY (user_id, project_id)
  )`,
  `CREATE TABLE identity_sessions (
    id_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES identity_users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  )`,
  'CREATE INDEX identity_sessions_expiry ON identity_sessions(expires_at)',
];

async function withWriteTransaction(client, work) {
  const tx = await client.transaction('write');
  try {
    await work(tx);
    await tx.commit();
  } catch (error) {
    if (!tx.closed) await tx.rollback();
    throw error;
  } finally {
    tx.close();
  }
}

const migrationRecord = {
  sql: 'SELECT name FROM schema_migrations WHERE name=?',
  args: [identityMigration],
};

export async function migrateWorkspaceIdentity(client, email, password) {
  const owner = accountEmail.parse(email);
  const passwordHash = await hashAccountPassword(password);
  await withWriteTransaction(client, async (tx) => {
    if ((await tx.execute(migrationRecord)).rows.length) {
      const existing = await tx.execute("SELECT email FROM identity_users WHERE id='legacy-owner'");
      if (existing.rows[0]?.email !== owner) throw new Error('O proprietário já foi configurado.');
      return;
    }
    if (!(await tx.execute('SELECT id FROM projects LIMIT 1')).rows.length)
      throw new Error('Inicialize a operação antes de migrar.');
    await tx.batch([
      ...schema,
      {
        sql: "INSERT INTO identity_users(id,email,password_hash) VALUES('legacy-owner',?,?)",
        args: [owner, passwordHash],
      },
      `INSERT INTO workspace_memberships(user_id,project_id,role)
       SELECT 'legacy-owner',id,'owner' FROM projects`,
      { sql: 'INSERT INTO schema_migrations(name) VALUES(?)', args: [identityMigration] },
    ]);
  });
}

export async function provisionWorkspaceMember(client, projectId, email, password) {
  const username = accountEmail.parse(email);
  const passwordHash = await hashAccountPassword(password);
  const id = randomUUID();
  await withWriteTransaction(client, async (tx) => {
    if (!(await tx.execute(migrationRecord)).rows.length)
      throw new Error('Execute a migração de identidade primeiro.');
    const project = await tx.execute({
      sql: 'SELECT id FROM projects WHERE id=?',
      args: [projectId],
    });
    if (!project.rows.length) throw new Error('Workspace inexistente.');
    await tx.batch([
      {
        sql: 'INSERT INTO identity_users(id,email,password_hash) VALUES(?,?,?)',
        args: [id, username, passwordHash],
      },
      {
        sql: "INSERT INTO workspace_memberships(user_id,project_id,role) VALUES(?,?,'member')",
        args: [id, projectId],
      },
    ]);
  });
}

export async function rollbackWorkspaceIdentity(client) {
  await withWriteTransaction(client, async (tx) => {
    if (!(await tx.execute(migrationRecord)).rows.length) return;
    await tx.batch([
      'DROP TABLE identity_sessions',
      'DROP TABLE workspace_memberships',
      'DROP TABLE identity_users',
      { sql: 'DELETE FROM schema_migrations WHERE name=?', args: [identityMigration] },
    ]);
  });
}

async function main() {
  const [target, action, arg] = process.argv.slice(2);
  if (
    !target ||
    !['migrate', 'member', 'rollback'].includes(action) ||
    (action === 'member' && !arg)
  )
    throw new Error(
      'Uso: node scripts/workspace-identity.mjs <arquivo SQLite existente|--cloud> <migrate|member <workspace-id>|rollback>',
    );
  if (target !== '--cloud' && !existsSync(target)) throw new Error('Banco SQLite inexistente.');
  const client = createClient(
    target === '--cloud' ? cloudCredentials() : { url: pathToFileURL(resolve(target)).href },
  );
  try {
    if (action === 'migrate')
      await migrateWorkspaceIdentity(
        client,
        process.env.WETRACK_ACCOUNT_EMAIL,
        process.env.WETRACK_ACCOUNT_PASSWORD,
      );
    if (action === 'member')
      await provisionWorkspaceMember(
        client,
        arg,
        process.env.WETRACK_ACCOUNT_EMAIL,
        process.env.WETRACK_ACCOUNT_PASSWORD,
      );
    if (action === 'rollback') await rollbackWorkspaceIdentity(client);
    console.log('Operação de identidade concluída.');
  } finally {
    client.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main().catch((error) => {
    // Never print parameters, connection settings or database errors containing bound values.
    const message =
      error instanceof Error &&
      /^(Uso:|Banco SQLite|Inicialize a operação|O proprietário|Execute a migração|Workspace inexistente)/.test(
        error.message,
      )
        ? error.message
        : 'Falha na operação de identidade. Confira o banco, o e-mail e a senha (12 a 256 caracteres).';
    console.error(message);
    process.exitCode = 1;
  });
