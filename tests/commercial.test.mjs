import { test } from 'node:test';
import assert from 'node:assert/strict';
import Stripe from 'stripe';
import { createDatabase } from '../server/db.mjs';
import { createApp } from '../server/app.mjs';

async function launch(t, options = {}) {
  const db = createDatabase(':memory:');
  const server = createApp(db, { password: 'test-admin-password', ...options }).listen(
    0,
    '127.0.0.1',
  );
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    db.close();
  });
  const url = 'http://127.0.0.1:' + server.address().port;
  const request = (path, body = undefined, headers = {}) =>
    fetch(url + '/api' + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  const cookie = async () => {
    const response = await request('/login', { password: 'test-admin-password' });
    return response.headers.get('Set-Cookie').split(';')[0];
  };
  return { db, request, cookie };
}

test('public access requests are idempotent and require administrator authentication to export', async (t) => {
  const { request, cookie } = await launch(t);
  const row = {
    email: ' Buyer@Example.com ',
    organization: 'Example Team',
    country: 'PL',
    locale: 'pl-PL',
  };
  assert.equal((await request('/access-requests', { ...row, country: '' })).status, 400);
  assert.equal((await request('/access-requests', row)).status, 202);
  assert.equal((await request('/access-requests', row)).status, 202);
  assert.equal((await request('/access-requests/export')).status, 401);
  const response = await request('/access-requests/export', undefined, { Cookie: await cookie() });
  assert.match(response.headers.get('Content-Disposition'), /attachment/);
  const leads = await response.json();
  assert.equal(leads.length, 1);
  assert.deepEqual(
    { ...leads[0], created_at: 0 },
    {
      ...row,
      email: 'buyer@example.com',
      created_at: 0,
    },
  );
});

test('consolidated financials preserve source amounts, reuse quotes, and reject missing FX rates', async (t) => {
  const calls = [];
  const { db, request, cookie } = await launch(t, {
    fxTransport: async (url) => {
      const query = new URL(url).searchParams;
      const from = query.get('base');
      const to = query.get('quotes');
      calls.push([from, to]);
      return Response.json(
        to === 'EUR'
          ? [
              {
                date: '2026-01-09',
                base: from,
                quote: to,
                rate: from === 'BRL' ? 0.16 : 0.85,
              },
            ]
          : [],
      );
    },
  });
  db.prepare(
    `INSERT INTO campaigns(id,project_id,name,source,created_at)
    VALUES('test_campaign','workspace','Native BRL','Manual','2026-01-10')`,
  ).run();
  db.prepare(
    "INSERT INTO spend(campaign_id,day,amount) VALUES('test_campaign','2026-01-10',50)",
  ).run();
  db.prepare(
    `INSERT INTO sales(id,project_id,external_id,product,amount,status,created_at,day)
    VALUES ('test_sale','workspace','external','Payout',60,'approved','2026-01-10','2026-01-10')`,
  ).run();
  db.prepare("INSERT INTO sale_currencies VALUES('test_sale','USD')").run();
  const headers = { Cookie: await cookie() };
  const path =
    '/dashboard/consolidated?project=workspace&start=2026-01-10&end=2026-01-10&currency=';
  for (let attempt = 0; attempt < 2; attempt++) {
    const response = await request(path + 'EUR', undefined, headers);
    assert.deepEqual(await response.json(), {
      currency: 'EUR',
      revenue: 51,
      spend: 8,
      fees: 0,
      profit: 43,
      roi: 537.5,
    });
  }
  assert.equal(calls.length, 2);
  assert.equal((await request(path + 'PLN', undefined, headers)).status, 503);
  assert.equal(db.prepare("SELECT amount FROM sales WHERE id='test_sale'").get().amount, 60);
});

test('the billing pilot validates signatures and reconciles subscription state once per event', async (t) => {
  const stripe = new Stripe('sk_test_fixture');
  let status = 'active';
  const env = {
    AUTH0_ISSUER_BASE_URL: 'https://placeholder.example.com',
    AUTH0_CLIENT_ID: 'client',
    AUTH0_CLIENT_SECRET: 'secret',
    AUTH0_ORGANIZATION_ID: 'org_pilot',
    BILLING_SESSION_SECRET: 's'.repeat(32),
    STRIPE_TEST_SECRET_KEY: 'sk_test_fixture',
    STRIPE_TEST_WEBHOOK_SECRET: 'whsec_fixture',
    STRIPE_TEST_CUSTOMER_ID: 'cus_fixture',
    STRIPE_TEST_MONTHLY_PRICE_ID: 'price_month',
    STRIPE_TEST_ANNUAL_PRICE_ID: 'price_annual',
    PUBLIC_URL: 'https://example.com',
  };
  let reads = 0;
  const { db, request } = await launch(t, {
    billing: {
      env,
      stripeClient: {
        webhooks: stripe.webhooks,
        subscriptions: {
          async *list() {
            reads++;
            yield { status, items: { data: [{ price: { id: 'price_month' } }] } };
          },
        },
      },
    },
  });
  assert.equal((await request('/billing/checkout', { period: 'monthly' })).status, 403);
  const path = '/webhooks/stripe-billing';
  assert.equal((await request(path, {})).status, 400);
  async function deliver(id, type) {
    const body = JSON.stringify({
      id,
      type,
      livemode: false,
      data: { object: { customer: 'cus_fixture' } },
    });
    const signature = stripe.webhooks.generateTestHeaderString({
      payload: body,
      secret: env.STRIPE_TEST_WEBHOOK_SECRET,
    });
    assert.equal((await request(path, body, { 'Stripe-Signature': signature })).status, 200);
  }
  await deliver('evt_one', 'invoice.paid');
  await deliver('evt_one', 'invoice.paid');
  assert.equal(reads, 1);
  const query = db.prepare(
    "SELECT status FROM billing_test_organizations WHERE org_id='org_pilot'",
  );
  assert.equal(query.get().status, 'active');
  status = 'canceled';
  await deliver('evt_two', 'customer.subscription.deleted');
  assert.equal(query.get().status, 'none');
});
