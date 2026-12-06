import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { z } from 'zod';

const derive = promisify(scrypt);
const sessionDuration = 86400000;
const digest = (value) => createHash('sha256').update(value).digest('hex');
const dummyHash = Buffer.alloc(64);
const dummySalt = Buffer.alloc(16);

export const identityMigration = 'workspace-identity-pilot-v1';
export const accountEmail = z.string().trim().max(254).email().toLowerCase();
export const accountPassword = z.string().min(12).max(256);

export async function hashAccountPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(accountPassword.parse(password), salt, 64);
  return `${salt.toString('hex')}:${key.toString('hex')}`;
}

export function createIdentity(db, secureCookies) {
  const installed = db.prepare('SELECT name FROM schema_migrations WHERE name=?');
  if (!installed.get(identityMigration)) throw new Error('WETRACK_IDENTITY_MIGRATION_MISSING');

  const cookieName = 'wt_identity';
  const sessionToken = (req) =>
    req.headers.cookie?.match(/(?:^|;\s*)wt_identity=([a-f0-9]{64})(?:;|$)/)?.[1];
  const cookie = (sid, maxAge) =>
    `${cookieName}=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secureCookies ? '; Secure' : ''}`;
  const membership = db.prepare(
    `SELECT p.* FROM workspace_memberships m JOIN projects p ON p.id=m.project_id
    WHERE m.user_id=? AND p.id=?`,
  );
  const memberships = db.prepare(
    `SELECT p.* FROM workspace_memberships m JOIN projects p ON p.id=m.project_id
    WHERE m.user_id=? ORDER BY p.demo DESC,p.name,p.id`,
  );
  const lookup = db.prepare(
    `SELECT u.id,u.email FROM identity_sessions s JOIN identity_users u ON u.id=s.user_id
    WHERE s.id_hash=? AND s.expires_at>?`,
  );

  return {
    principal(req) {
      const sid = sessionToken(req);
      return sid ? lookup.get(digest(sid), Date.now()) : undefined;
    },
    projects: (userId) => memberships.all(userId),
    project(userId, projectId) {
      const p = z.string().min(1).max(100).parse(projectId);
      const found = membership.get(userId, p);
      if (!found) throw Object.assign(new Error('Operação não encontrada.'), { status: 404 });
      return found;
    },
    async login(req, res) {
      const key = digest(`identity:${req.ip || 'unknown'}`);
      const now = Date.now();
      const attempt = db
        .prepare(
          `INSERT INTO login_attempts(ip_hash,count,expires_at) VALUES(?,1,?)
          ON CONFLICT(ip_hash) DO UPDATE SET
            count=CASE WHEN expires_at<=? THEN 1 ELSE MIN(count+1,11) END,
            expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END
          RETURNING count`,
        )
        .get(key, now + 600000, now, now);
      if (attempt.count > 10)
        return res.status(429).json({ error: 'Muitas tentativas. Tente em 10 minutos.' });

      const input = z
        .object({ email: accountEmail, password: accountPassword })
        .safeParse(req.body);
      if (!input.success) return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
      const user = db
        .prepare('SELECT id,password_hash FROM identity_users WHERE email=?')
        .get(input.data.email);
      const [salt, expected] = user?.password_hash
        .split(':')
        .map((item) => Buffer.from(item, 'hex')) || [dummySalt, dummyHash];
      const actual = await derive(input.data.password, salt, 64);
      if (!timingSafeEqual(actual, expected) || !user)
        return res.status(401).json({ error: 'E-mail ou senha inválidos.' });

      const sid = randomBytes(32).toString('hex');
      db.prepare('DELETE FROM identity_sessions WHERE expires_at<=?').run(Date.now());
      const previous = sessionToken(req);
      if (previous)
        db.prepare('DELETE FROM identity_sessions WHERE id_hash=?').run(digest(previous));
      db.prepare('INSERT INTO identity_sessions(id_hash,user_id,expires_at) VALUES(?,?,?)').run(
        digest(sid),
        user.id,
        Date.now() + sessionDuration,
      );
      db.prepare('DELETE FROM login_attempts WHERE ip_hash=?').run(key);
      res.setHeader('Set-Cookie', cookie(sid, sessionDuration / 1000));
      res.json({ ok: true });
    },
    logout(req, res) {
      const sid = sessionToken(req);
      if (sid) db.prepare('DELETE FROM identity_sessions WHERE id_hash=?').run(digest(sid));
      res.setHeader('Set-Cookie', cookie('', 0));
      res.json({ ok: true });
    },
  };
}
