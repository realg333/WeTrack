import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import { createApp } from '../server/app.mjs';
import { createDatabase } from '../server/db.mjs';
import { reviewSetting } from '../server/meta-review.mjs';

test('the Meta reviewer can only read its own workspace and never receives an admin session', async (t) => {
  const db = createDatabase(':memory:');
  const reviewPassword = 'generated-test-password';
  const projectId = 'ws_meta_review_1234567890123456';
  db.prepare('INSERT INTO projects VALUES(?,?,?)').run(projectId, 'Meta Review', 0);
  db.prepare('INSERT INTO settings VALUES(?,?)').run(
    reviewSetting,
    JSON.stringify({
      projectId,
      accountId: 'act_123',
      pageId: '123',
      adId: '345',
      adName: 'Paused review ad',
      passwordHash: createHash('sha256').update(reviewPassword).digest('hex'),
      expiresAt: Date.now() + 60000,
    }),
  );
  const server = createApp(db, { password: 'admin-password' }).listen(0, '127.0.0.1');
  t.after(() => {
    server.close();
    db.close();
  });
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}/api`;
  const login = await fetch(origin + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: reviewPassword }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers
    .getSetCookie()
    .find((value) => value.startsWith('wt_meta_review='))
    .split(';')[0];
  assert.ok(login.headers.getSetCookie().some((value) => value.startsWith('wt_session=;')));
  const get = (path) => fetch(origin + path, { headers: { Cookie: cookie } });
  assert.deepEqual(
    (await (await get('/projects')).json()).map(({ id }) => id),
    [projectId],
  );
  assert.equal((await get(`/dashboard?project=${projectId}`)).status, 200);
  assert.equal((await get('/dashboard?project=workspace')).status, 403);
  assert.equal((await get(`/meta/pages/456/posts?project=${projectId}`)).status, 403);
  assert.equal((await get('/internal/storage-check')).status, 403);
  const activate = await fetch(origin + '/meta/entities/ads/target', {
    method: 'PATCH',
    headers: { Cookie: cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ project_id: projectId, active: true }),
  });
  assert.equal(activate.status, 403);
  db.prepare('DELETE FROM settings WHERE key=?').run(reviewSetting);
  assert.equal((await get('/projects')).status, 401);
});
