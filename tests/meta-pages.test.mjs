import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { createApp } from '../server/app.mjs';
import { createDatabase } from '../server/db.mjs';
import { createMetaService, encrypt } from '../server/meta.mjs';

test('Meta Pages routes require an admin and read only Pages authorized in the workspace', async (t) => {
  const previousVersion = process.env.META_GRAPH_VERSION;
  process.env.META_GRAPH_VERSION = 'v99.0';
  const db = createDatabase(':memory:');
  const key = randomBytes(32);
  const userToken = 'mock-user-token';
  const pageToken = 'mock-page-token';
  db.prepare('INSERT INTO meta_connections VALUES(?,?,?,?,?)').run(
    'workspace',
    encrypt(userToken, key),
    '[]',
    new Date().toISOString(),
    null,
  );
  const requests = [];
  const transport = async (url, options) => {
    requests.push(url.pathname);
    if (url.pathname.endsWith('/me/accounts')) {
      assert.equal(options.headers.Authorization, `Bearer ${userToken}`);
      if (url.searchParams.get('fields') === 'id,name')
        return Response.json({
          data: [{ id: '123', name: 'Review Page', access_token: pageToken }],
        });
      assert.equal(url.searchParams.get('fields'), 'id,access_token');
      return Response.json({ data: [{ id: '123', access_token: pageToken }] });
    }
    assert.equal(url.pathname, '/v99.0/123/published_posts');
    assert.equal(options.headers.Authorization, `Bearer ${pageToken}`);
    assert.equal(url.searchParams.get('limit'), '10');
    return Response.json({
      data: [
        {
          id: '123_1',
          message: 'Published post',
          created_time: '2026-12-02T12:00:00Z',
          permalink_url: 'https://www.facebook.com/review/posts/1',
          shares: { count: 3 },
        },
        { id: '123_2', permalink_url: 'https://facebook.com.example.org/invalid' },
      ],
    });
  };
  const server = createApp(db, { password: 'test-password', secretKey: key, transport }).listen(
    0,
    '127.0.0.1',
  );
  t.after(() => {
    server.close();
    db.close();
    if (previousVersion === undefined) delete process.env.META_GRAPH_VERSION;
    else process.env.META_GRAPH_VERSION = previousVersion;
  });
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  assert.equal((await fetch(base + '/meta/pages?project=workspace')).status, 401);
  assert.equal(requests.length, 0);
  const login = await fetch(base + '/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: 'test-password' }),
  });
  const headers = { Cookie: login.headers.get('set-cookie').split(';')[0] };
  const get = (path) => fetch(base + path, { headers });
  const listed = await get('/meta/pages?project=workspace');
  assert.equal(listed.status, 200);
  assert.deepEqual(await listed.json(), { pages: [{ id: '123', name: 'Review Page' }] });
  assert.equal((await get('/meta/pages/123/posts?project=demo')).status, 409);
  assert.equal((await get('/meta/pages/999/posts?project=workspace')).status, 404);
  assert.ok(requests.every((path) => path.endsWith('/me/accounts')));
  const posts = await get('/meta/pages/123/posts?project=workspace');
  assert.equal(posts.status, 200);
  assert.deepEqual(await posts.json(), {
    posts: [
      {
        id: '123_1',
        message: 'Published post',
        created_at: '2026-12-02T12:00:00Z',
        permalink: 'https://www.facebook.com/review/posts/1',
        shares: 3,
      },
      { id: '123_2', message: '', created_at: null, permalink: null, shares: null },
    ],
  });
});

test('Meta Pages falls back to the Pages explicitly granted for both permissions', async (t) => {
  const env = { META_GRAPH_VERSION: 'v99.0', META_APP_ID: '1234', META_APP_SECRET: 'test-secret' };
  for (const [name, value] of Object.entries(env)) {
    const previous = process.env[name];
    process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  const db = createDatabase(':memory:');
  t.after(() => db.close());
  const key = randomBytes(32);
  db.prepare('INSERT INTO meta_connections VALUES(?,?,?,?,?)').run(
    'workspace',
    encrypt('user-token', key),
    '[]',
    new Date().toISOString(),
    null,
  );
  const meta = createMetaService(db, key, async (url, { headers }) => {
    if (url.pathname.endsWith('/me/accounts')) return Response.json({ data: [] });
    if (url.pathname.endsWith('/debug_token')) {
      assert.equal(url.searchParams.get('input_token'), 'user-token');
      assert.equal(headers.Authorization, 'Bearer 1234|test-secret');
      return Response.json({
        data: {
          is_valid: true,
          app_id: '1234',
          granular_scopes: [
            { scope: 'pages_show_list', target_ids: ['123', '456'] },
            { scope: 'pages_read_engagement', target_ids: ['123', '789'] },
          ],
        },
      });
    }
    if (url.pathname === '/v99.0/123') {
      assert.equal(url.searchParams.get('fields'), 'id,name,access_token');
      assert.equal(headers.Authorization, 'Bearer user-token');
      return Response.json({ id: '123', name: 'Review Page', access_token: 'page-token' });
    }
    assert.equal(url.pathname, '/v99.0/123/published_posts');
    assert.equal(headers.Authorization, 'Bearer page-token');
    return Response.json({ data: [{ id: '123_1' }] });
  });
  assert.deepEqual(await meta.pagesFor('workspace'), [{ id: '123', name: 'Review Page' }]);
  await assert.rejects(meta.publishedPagePosts('workspace', '456'), { status: 404 });
  assert.equal((await meta.publishedPagePosts('workspace', '123'))[0].id, '123_1');
});
