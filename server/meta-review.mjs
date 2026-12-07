import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';

export const reviewSetting = 'meta-app-review-access';
export const reviewAccessSchema = z.object({
  projectId: z.string().regex(/^ws_meta_review_[a-f0-9]{16}$/),
  accountId: z.string().regex(/^act_\d+$/),
  pageId: z.string().regex(/^\d+$/),
  adId: z.string().regex(/^\d+$/),
  adName: z.string().min(1).max(185),
  passwordHash: z.string().regex(/^[a-f0-9]{64}$/),
  expiresAt: z.number().int().positive(),
});

const day = 86400;
const cookieName = 'wt_meta_review';
const digest = (value) => createHash('sha256').update(value).digest('hex');
const equal = (a, b) => timingSafeEqual(Buffer.from(a), Buffer.from(b));
const denied = () =>
  Object.assign(new Error('Unavailable in the Meta review workspace.'), { status: 403 });

export function createMetaReview(db, key, secure) {
  const query = db.prepare('SELECT value FROM settings WHERE key=?');
  const cookie = (value, maxAge) =>
    `${cookieName}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
  const clearCookie = cookie('', 0);

  function configured() {
    const row = query.get(reviewSetting);
    if (!row) return undefined;
    try {
      const result = reviewAccessSchema.parse(JSON.parse(row.value));
      if (result.expiresAt > Date.now()) return result;
    } catch {
      return undefined;
    }
  }

  const signature = (access, expires) =>
    createHmac('sha256', key)
      .update(JSON.stringify([cookieName, access, expires]))
      .digest('hex');

  return {
    clearCookie,
    signIn(password) {
      if (typeof password !== 'string') return undefined;
      const access = configured();
      if (!access || !equal(digest(password), access.passwordHash)) return undefined;
      const expires = Math.min(
        Math.floor(access.expiresAt / 1000),
        Math.floor(Date.now() / 1000) + day,
      );
      return cookie(`${expires}.${signature(access, expires)}`, day);
    },
    principal(req) {
      const match = req.headers.cookie?.match(
        /(?:^|;\s*)wt_meta_review=(\d{1,12})\.([a-f0-9]{64})(?:;|$)/,
      );
      if (!match || Number(match[1]) * 1000 <= Date.now()) return undefined;
      const access = configured();
      if (access && equal(match[2], signature(access, Number(match[1])))) return access;
    },
    authorize(req, path, access) {
      if (
        (req.method === 'GET' && path === '/api/projects') ||
        (req.method === 'POST' && path === '/api/logout')
      )
        return;

      if (req.method === 'GET' && req.query.project === access.projectId) {
        if (
          ['/api/dashboard', '/api/ad-hierarchy', '/api/integrations', '/api/meta/pages'].includes(
            path,
          ) ||
          path === `/api/meta/pages/${access.pageId}/posts` ||
          /^\/api\/meta\/entities\/ads\/[^/]+$/.test(path)
        )
          return;
      }
      if (req.body?.project_id === access.projectId) {
        if (req.method === 'POST' && path === '/api/meta/sync') {
          const enabled = db
            .prepare(
              'SELECT account_id FROM meta_account_selection WHERE project_id=? AND enabled=1',
            )
            .all(access.projectId);
          if (enabled.length === 1 && enabled[0].account_id === access.accountId) return;
        }
        if (
          req.method === 'PATCH' &&
          /^\/api\/meta\/entities\/ads\/[^/]+$/.test(path) &&
          req.body.active === undefined &&
          req.body.budget === undefined &&
          [access.adName, `${access.adName} [Review test]`].includes(req.body.name)
        )
          return;
      }
      throw denied();
    },
    ad(access, entity) {
      if (
        entity.account_id !== access.accountId ||
        entity.external_id !== access.adId ||
        entity.status !== 'PAUSED'
      )
        throw denied();
    },
  };
}
