import { randomUUID } from 'node:crypto';
import { Router } from 'express';

const events = new Set([
  'checkout.session.completed',
  'invoice.paid',
  'customer.subscription.updated',
  'customer.subscription.deleted',
]);
const terminal = new Set(['canceled', 'incomplete_expired']);
const objectId = (object) => (typeof object === 'string' ? object : object?.id);

function configuration(env) {
  const {
    AUTH0_ISSUER_BASE_URL: issuerBaseURL,
    AUTH0_CLIENT_ID: clientID,
    AUTH0_CLIENT_SECRET: clientSecret,
    AUTH0_ORGANIZATION_ID: org,
    BILLING_SESSION_SECRET: secret,
    STRIPE_TEST_SECRET_KEY: apiKey,
    STRIPE_TEST_WEBHOOK_SECRET: webhookSecret,
    STRIPE_TEST_CUSTOMER_ID: customer,
    STRIPE_TEST_MONTHLY_PRICE_ID: monthly,
    STRIPE_TEST_ANNUAL_PRICE_ID: annual,
    PUBLIC_URL,
  } = env;
  if (
    !issuerBaseURL?.startsWith('https://') ||
    !clientID ||
    !clientSecret ||
    !/^org_[A-Za-z0-9]+$/.test(org || '') ||
    !secret ||
    secret.length < 32 ||
    !/^(sk|rk)_test_/.test(apiKey || '') ||
    !webhookSecret?.startsWith('whsec_') ||
    !customer?.startsWith('cus_') ||
    !monthly?.startsWith('price_') ||
    !annual?.startsWith('price_') ||
    !PUBLIC_URL
  )
    return null;
  const origin = new URL(PUBLIC_URL).origin;
  return {
    issuerBaseURL,
    clientID,
    clientSecret,
    org,
    secret,
    apiKey,
    webhookSecret,
    customer,
    monthly,
    annual,
    origin,
  };
}

export function registerBillingPilot(app, db, { env = process.env, stripeClient } = {}) {
  const config = configuration(env);
  if (!config) {
    app.get('/api/billing/status', (_req, res) => res.json({ configured: false }));
    return;
  }
  let initialized;
  app.use(async (req, res, next) => {
    if (
      req.path !== '/api/webhooks/stripe-billing' &&
      !req.path.startsWith('/api/billing/')
    )
      return next();
    initialized ??= createBillingRouter(db, config, stripeClient).catch((error) => {
      initialized = undefined;
      throw error;
    });
    const router = await initialized;
    return router(req, res, next);
  });
}

async function createBillingRouter(db, config, stripeClient) {
  const [{ auth }, { default: Stripe }] = await Promise.all([
    import('express-openid-connect'),
    import('stripe'),
  ]);
  const routes = Router();
  const { org, customer, origin, monthly, annual, webhookSecret } = config;
  const prices = { monthly, annual };
  const stripe = stripeClient || new Stripe(config.apiKey, { maxNetworkRetries: 1, timeout: 8000 });
  db.prepare(
    `INSERT INTO billing_test_organizations(org_id,customer_id) VALUES(?,?)
    ON CONFLICT(org_id) DO NOTHING`,
  ).run(org, customer);
  const state = db.prepare(
    'SELECT * FROM billing_test_organizations WHERE org_id=? AND customer_id=?',
  );
  if (!state.get(org, customer)) throw new Error('BILLING_TEST_CUSTOMER_CHANGED');
  const received = db.prepare('SELECT 1 FROM billing_test_receipts WHERE id=?');
  const nextRevision = db.prepare(`UPDATE billing_test_organizations
    SET sync_revision=sync_revision+1 WHERE org_id=? RETURNING sync_revision`);
  const insertReceipt = db.prepare(
    'INSERT INTO billing_test_receipts VALUES(?,?) ON CONFLICT(id) DO NOTHING',
  );
  const applyStatus = db.prepare(
    `UPDATE billing_test_organizations SET status=?,applied_revision=?
     WHERE org_id=? AND applied_revision<?`,
  );
  function persist(eventId, revision, status) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (insertReceipt.run(eventId, Date.now()).changes)
        applyStatus.run(status, revision, org, revision);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }

  async function currentSubscription() {
    for await (const subscription of stripe.subscriptions.list({
      customer,
      status: 'all',
      limit: 50,
    })) {
      if (
        !terminal.has(subscription.status) &&
        subscription.items.data.some(({ price }) => price.id === monthly || price.id === annual)
      )
        return subscription;
    }
  }

  routes.post('/api/webhooks/stripe-billing', async (req, res) => {
    let event;
    try {
      event = stripe.webhooks.constructEvent(
        req.rawBody,
        req.get('Stripe-Signature'),
        webhookSecret,
      );
    } catch {
      return res.status(400).json({ code: 'STRIPE_SIGNATURE_INVALID' });
    }
    if (
      event.livemode ||
      !events.has(event.type) ||
      objectId(event.data.object.customer) !== customer ||
      received.get(event.id)
    )
      return res.json({ received: true });

    const revision = nextRevision.get(org).sync_revision;
    const subscription = await currentSubscription();
    persist(event.id, revision, subscription?.status ?? 'none');
    return res.json({ received: true });
  });

  const reserve = db.prepare(`INSERT INTO billing_test_attempts VALUES(?,?,?,?)
    ON CONFLICT(org_id) DO UPDATE SET attempt_id=excluded.attempt_id,period=excluded.period,
      expires_at=excluded.expires_at WHERE billing_test_attempts.expires_at <= ?
    RETURNING attempt_id,period,expires_at`);
  const activeAttempt = db.prepare(
    'SELECT attempt_id,period,expires_at FROM billing_test_attempts WHERE org_id=?',
  );
  const portalURL = origin + '/billing';
  const router = Router();
  router.use(
    auth({
      authRequired: false,
      baseURL: origin + '/api/billing',
      issuerBaseURL: config.issuerBaseURL,
      clientID: config.clientID,
      clientSecret: config.clientSecret,
      secret: config.secret,
      routes: { login: false, postLogoutRedirect: portalURL },
      session: { name: 'wt_billing_session', rolling: false, absoluteDuration: 3600 },
      authorizationParams: {
        response_type: 'code',
        response_mode: 'query',
        scope: 'openid',
        organization: org,
      },
    }),
  );
  const member = (req) => req.oidc.isAuthenticated() && req.oidc.user.org_id === org;
  router.get('/login', (_req, res) => res.oidc.login({ returnTo: portalURL }));
  router.get('/status', (req, res) => {
    if (!member(req)) return res.json({ configured: true, member: false });
    const { status } = state.get(org, customer);
    return res.json({ configured: true, member: true, status, entitled: status === 'active' });
  });
  router.post('/checkout', async (req, res) => {
    if (!member(req) || req.get('origin') !== origin)
      return res.status(403).json({ code: 'ORGANIZATION_ACCESS_REQUIRED' });
    const { period } = req.body || {};
    if (period !== 'monthly' && period !== 'annual')
      return res.status(400).json({ code: 'INVALID_BILLING_PERIOD' });
    if (await currentSubscription()) return res.status(409).json({ code: 'SUBSCRIPTION_EXISTS' });

    const now = Date.now();
    const expires = Math.floor((now + 35 * 60000) / 1000) * 1000;
    const attempt = reserve.get(org, randomUUID(), period, expires, now) || activeAttempt.get(org);
    const session = await stripe.checkout.sessions.create(
      {
        mode: 'subscription',
        customer,
        line_items: [{ price: prices[attempt.period], quantity: 1 }],
        adaptive_pricing: { enabled: true },
        expires_at: attempt.expires_at / 1000,
        client_reference_id: org,
        subscription_data: { metadata: { organization: org } },
        success_url: portalURL,
        cancel_url: portalURL,
      },
      { idempotencyKey: attempt.attempt_id },
    );
    if (session.status !== 'open' || !session.url)
      return res.status(409).json({ code: 'CHECKOUT_UNAVAILABLE' });
    return res.json({ url: session.url });
  });
  routes.use('/api/billing', router);
  return routes;
}
