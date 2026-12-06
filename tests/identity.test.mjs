import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { backup, DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { createApp } from '../server/app.mjs';
import { dateKey } from '../server/domain.mjs';
import {
  alpha,
  beta,
  member,
  owner,
  sharedPassword,
  startIdentityFixture,
} from './fixtures/identity.mjs';

const post = (body, cookie) => ({ method: 'POST', body, cookie });
const sale = (id, amount) => ({
  order_id: id,
  status: 'approved',
  amount,
  product: `Pedido ${id}`,
});

test('individual sessions list only memberships and dashboard reads stay in the selected workspace', async (t) => {
  const fixture = await startIdentityFixture();
  t.after(fixture.close);
  const { db, start, addWorkspace, migrate, addMember } = fixture;
  addWorkspace(alpha, 'Operação Alfa');
  const legacy = await start(false);
  const { cookie: legacyCookie } = await legacy.request(
    '/login',
    post({ password: sharedPassword }),
  );
  const alphaToken = await legacy.request(
    '/tokens',
    post(
      {
        name: 'Checkout Alfa',
        platform: 'API personalizada',
        project_id: alpha,
      },
      legacyCookie,
    ),
  );
  await legacy.request(`/webhooks/${alphaToken.data.token}`, post(sale('alfa', 37)));
  const pixel = await legacy.request(
    '/pixels',
    post(
      {
        project_id: alpha,
        name: 'Pixel Alfa',
        domain: 'https://alpha.example.test',
      },
      legacyCookie,
    ),
  );
  assert.equal(pixel.status, 201);
  await migrate();

  addWorkspace(beta, 'Operação Beta');
  await addMember();
  const betaToken = await legacy.request(
    '/tokens',
    post(
      {
        name: 'Checkout Beta',
        platform: 'API personalizada',
        project_id: beta,
      },
      legacyCookie,
    ),
  );
  const { app, request } = await start(true);
  t.mock.method(app.locals.rules, 'run', async () => assert.fail('Dashboard invoked rules'));
  assert.equal(
    (await request(`/webhooks/${betaToken.data.token}`, post(sale('beta', 81)))).status,
    200,
  );
  assert.equal(
    (
      await request(`/collect/${pixel.data.id}`, {
        ...post({
          event_id: 'synthetic-page-view',
          event_name: 'PageView',
          visitor_id: 'synthetic-visitor',
          page_url: 'https://alpha.example.test/oferta',
        }),
        headers: { Origin: 'https://alpha.example.test' },
      })
    ).status,
    200,
  );

  assert.equal((await request('/projects')).status, 401);
  assert.equal((await request('/projects', { cookie: legacyCookie })).status, 401);
  assert.equal((await request('/access-requests/export', { cookie: legacyCookie })).status, 401);
  assert.equal((await request('/login', post({ password: sharedPassword }))).status, 401);
  assert.equal(
    (
      await request('/login', {
        ...post(owner),
        headers: { Origin: 'https://other.example.test' },
      })
    ).status,
    403,
  );
  const [ownerLogin, memberLogin] = await Promise.all([
    request('/login', post({ ...owner, email: ' OWNER@example.test ' })),
    request('/login', post(member)),
  ]);
  assert.equal(ownerLogin.status, 200);
  assert.equal(memberLogin.status, 200);
  const asOwner = { cookie: ownerLogin.cookie };
  const asMember = { cookie: memberLogin.cookie };
  const secondInstance = await start(true);
  assert.equal((await secondInstance.request('/session', asMember)).data.authenticated, true);

  for (const [auth, own, other, amount] of [
    [asOwner, alpha, beta, 37],
    [asMember, beta, alpha, 81],
  ]) {
    assert.deepEqual(
      (await request('/projects', auth)).data.map((p) => p.id),
      [own],
    );
    const result = await request(`/dashboard?project=${own}`, auth);
    assert.equal(result.status, 200);
    assert.equal(result.data.project.id, own);
    assert.equal(result.data.metrics.revenue, amount);
    assert.equal(result.data.sales.length, 1);
    assert.equal(result.data.sales[0].project_id, own);
    const denied = await request(`/dashboard?project=${other}`, auth);
    assert.equal(denied.status, 404);
    assert.deepEqual(denied.data, (await request('/dashboard?project=unknown', auth)).data);
    const consolidated = await request(`/dashboard/consolidated?currency=BRL&project=${own}`, auth);
    assert.equal(consolidated.status, 200);
    assert.equal(consolidated.data.revenue, amount);
    assert.equal(
      (await request(`/dashboard/consolidated?currency=BRL&project=${other}`, auth)).status,
      404,
    );
    assert.equal((await request('/access-requests/export', auth)).status, 401);
    assert.equal(
      (await request(`/dashboard?project=${other}`, { ...auth, method: 'HEAD' })).status,
      404,
    );
    assert.equal((await request('/dashboard', auth)).status, 400);
    assert.equal((await request(`/integrations?project=${own}`, auth)).status, 403);
    assert.equal(
      (await request('/projects', post({ name: 'Novo workspace' }, auth.cookie))).status,
      403,
    );
    assert.equal(
      (await request('/meta/oauth/links', post({ project_id: own }, auth.cookie))).status,
      403,
    );
    assert.equal((await request('/meta/oauth/callback')).status, 403);
  }
  assert.equal(app.locals.rules.run.mock.callCount(), 0);
  assert.equal((await request('/logout', post(undefined, asMember.cookie))).status, 200);
  assert.equal((await request('/projects', asMember)).status, 401);
  assert.equal((await request('/projects', asOwner)).status, 200);
  db.prepare('DELETE FROM workspace_memberships WHERE project_id=?').run(alpha);
  assert.deepEqual((await request('/projects', asOwner)).data, []);
  assert.equal((await request(`/dashboard?project=${alpha}`, asOwner)).status, 404);
});

test('libSQL migration and rollback preserve existing workspace IDs, events and sales', async (t) => {
  const fixture = await startIdentityFixture();
  t.after(fixture.close);
  const { db, file, addWorkspace, start } = fixture;
  const command = (action, account = owner) =>
    promisify(execFile)(process.execPath, ['scripts/workspace-identity.mjs', file, action], {
      env: {
        ...process.env,
        WETRACK_ACCOUNT_EMAIL: account.email,
        WETRACK_ACCOUNT_PASSWORD: account.password,
      },
    });
  addWorkspace(alpha, 'Operação anterior');
  addWorkspace(beta, 'Segunda operação anterior');
  const legacy = await start(false);
  const { cookie } = await legacy.request('/login', post({ password: sharedPassword }));
  const token = await legacy.request(
    '/tokens',
    post(
      {
        name: 'Checkout existente',
        platform: 'API personalizada',
        project_id: alpha,
      },
      cookie,
    ),
  );
  const path = `/webhooks/${token.data.token}`;
  const first = await legacy.request(path, post(sale('existente', 45)));
  assert.equal(first.status, 200);
  const snapshot = (source = db) =>
    ['projects', 'integrations', 'sales'].map((table) =>
      source.prepare(`SELECT * FROM ${table} ORDER BY id`).all(),
    );
  const before = snapshot();
  const backupFile = `${file}.before`;
  await backup(db, backupFile);
  const saved = new DatabaseSync(backupFile, { readOnly: true });
  try {
    assert.deepEqual(snapshot(saved), before);
  } finally {
    saved.close();
  }
  assert.throws(() => createApp(db, { identityPilot: true }), /WETRACK_IDENTITY_MIGRATION_MISSING/);
  await command('migrate');
  await command('migrate');
  await assert.rejects(command('migrate', member), /proprietário/);
  assert.deepEqual(snapshot(), before);

  const pilot = await start(true);
  const ownerLogin = await pilot.request('/login', post(owner));
  assert.equal(ownerLogin.status, 200);
  assert.deepEqual(
    (await pilot.request('/projects', { cookie: ownerLogin.cookie })).data.map((p) => p.id),
    [alpha, beta],
  );
  assert.equal(
    (
      await pilot.request(`/dashboard?project=${alpha}&start=${dateKey()}`, {
        cookie: ownerLogin.cookie,
      })
    ).data.sales[0].id,
    first.data.id,
  );
  assert.deepEqual(snapshot(), before);
  await command('rollback');
  await command('rollback');
  assert.deepEqual(snapshot(), before);
  assert.equal(
    db
      .prepare(
        "SELECT COUNT(*) AS n FROM sqlite_master WHERE name IN ('identity_users','workspace_memberships','identity_sessions')",
      )
      .get().n,
    0,
  );
  const returned = await legacy.request(path, post(sale('existente', 45)));
  assert.equal(returned.status, 200);
  assert.equal(returned.data.id, first.data.id);
  assert.equal(returned.data.duplicate, true);
});
