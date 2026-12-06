import { createHmac } from 'node:crypto';
import { z } from 'zod';

const hour = 60 * 60 * 1000;
const request = z.object({
  email: z.string().trim().max(254).email().toLowerCase(),
  organization: z.string().trim().min(2).max(100),
  country: z.string().regex(/^[A-Z]{2}$/),
  locale: z
    .string()
    .max(16)
    .regex(/^[a-z]{2,3}(?:-[A-Z]{2}|-\d{3})?$/),
});

export function registerAccessRequests(app, db, { secretKey, admin }) {
  const useQuota = db.prepare(`
    INSERT INTO access_request_limits(key,count,expires_at) VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET count=count+1 WHERE count < 10
    RETURNING count
  `);
  const prune = db.prepare('DELETE FROM access_request_limits WHERE expires_at <= ?');
  const add = db.prepare(`
    INSERT INTO access_requests(email,organization,country,locale,created_at) VALUES(?,?,?,?,?)
    ON CONFLICT(email,organization) DO NOTHING
  `);
  app.post('/api/access-requests', (req, res) => {
    const data = request.safeParse(req.body);
    if (!req.is('application/json') || !data.success)
      return res.status(400).json({ code: 'INVALID_ACCESS_REQUEST' });

    const now = Date.now();
    const expires = (Math.floor(now / hour) + 1) * hour;
    const key = createHmac('sha256', secretKey).update(`${req.ip}:${expires}`).digest('hex');
    prune.run(now);
    if (!useQuota.get(key, expires))
      return res.status(429).json({ code: 'ACCESS_REQUEST_RATE_LIMIT' });
    const { email, organization, country, locale } = data.data;
    add.run(email, organization, country, locale, now);
    return res.status(202).json({ ok: true });
  });

  app.get('/api/access-requests/export', (req, res) => {
    if (!admin(req)) return res.status(401).json({ code: 'ADMIN_SESSION_REQUIRED' });
    res
      .attachment('wetrack-access-requests.json')
      .json(
        db
          .prepare(
            'SELECT email,organization,country,locale,created_at FROM access_requests ORDER BY created_at DESC',
          )
          .all(),
      );
  });
}
