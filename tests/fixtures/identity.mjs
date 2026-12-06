import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomBytes } from 'node:crypto';
import { createClient } from '@libsql/client';
import { createDatabase } from '../../server/db.mjs';
import { createApp } from '../../server/app.mjs';
import {
  migrateWorkspaceIdentity,
  provisionWorkspaceMember,
} from '../../scripts/workspace-identity.mjs';

export const owner = { email: 'owner@example.test', password: 'synthetic owner password' };
export const member = { email: 'member@example.test', password: 'synthetic member password' };
export const sharedPassword = 'synthetic shared password';
export const alpha = 'ws-alpha';
export const beta = 'ws-beta';

export async function startIdentityFixture() {
  const directory = await mkdtemp(join(tmpdir(), 'wetrack-identity-test-'));
  const file = join(directory, 'pilot.sqlite');
  const db = createDatabase(file, { seedDemo: false });
  const client = createClient({ url: pathToFileURL(file).href });
  const key = randomBytes(32);
  const servers = [];
  const close = async () => {
    await Promise.all(servers.map((server) => new Promise((done) => server.close(done))));
    client.close();
    db.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 });
  };
  const start = async (identityPilot) => {
    const app = createApp(db, {
      identityPilot,
      password: sharedPassword,
      secretKey: key,
      transport: async () => {
        throw new Error('Rede externa indisponível na fixture.');
      },
    });
    const server = app.listen(0, '127.0.0.1');
    servers.push(server);
    await new Promise((done, reject) => server.once('listening', done).once('error', reject));
    const base = `http://127.0.0.1:${server.address().port}`;
    const request = async (path, { method = 'GET', body, cookie, headers = {} } = {}) => {
      const response = await fetch(base + '/api' + path, {
        method,
        headers: {
          'Content-Type': 'application/json',
          ...(cookie && { Cookie: cookie }),
          ...headers,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      return {
        status: response.status,
        data: method === 'HEAD' ? null : await response.json(),
        cookie: response.headers.get('set-cookie')?.split(';')[0],
      };
    };
    return { app, base, request };
  };
  const addWorkspace = (id, name) =>
    db.prepare('INSERT INTO projects(id,name,demo) VALUES(?,?,0)').run(id, name);
  const migrate = () => migrateWorkspaceIdentity(client, owner.email, owner.password);
  const addMember = () => provisionWorkspaceMember(client, beta, member.email, member.password);
  return { db, file, close, start, addWorkspace, migrate, addMember };
}
