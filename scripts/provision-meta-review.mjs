import { createHash, randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { createClient } from '@libsql/client';
import { cloudCredentials } from '../server/cloud.mjs';
import { reviewAccessSchema, reviewSetting } from '../server/meta-review.mjs';

const [sourceId, accountId, pageId, adId, adName, credentialsFile] = process.argv.slice(2);
if (!sourceId || !credentialsFile)
  throw new Error('Supply the approved source and private credential file.');
const password = randomBytes(24).toString('base64url');
const access = reviewAccessSchema.parse({
  projectId: `ws_meta_review_${randomBytes(8).toString('hex')}`,
  accountId,
  pageId,
  adId,
  adName,
  passwordHash: createHash('sha256').update(password).digest('hex'),
  expiresAt: Date.now() + 365 * 86400000,
});

const client = createClient(cloudCredentials());
try {
  const tx = await client.transaction('write');
  try {
    const connection = (
      await tx.execute({
        sql: 'SELECT accounts, connected_at FROM meta_connections WHERE project_id=?',
        args: [sourceId],
      })
    ).rows[0];
    const account =
      connection && JSON.parse(connection.accounts).find(({ id }) => id === accountId);
    const ad = (
      await tx.execute({
        sql: `SELECT a.active FROM ads a JOIN ad_sets s ON a.adset_id=s.id JOIN campaigns c ON s.campaign_id=c.id
        JOIN meta_campaigns m ON m.campaign_id=c.id WHERE c.project_id=? AND m.account_id=? AND a.external_id=? AND a.name=?`,
        args: [sourceId, accountId, adId, adName],
      })
    ).rows[0];
    if (!account || ad?.active !== 0) throw new Error('The test ad is unavailable or unpaused.');

    await tx.batch([
      {
        sql: 'INSERT INTO projects(id,name,demo) VALUES(?,?,0)',
        args: [access.projectId, 'Meta Review — Lecciones Kids'],
      },
      {
        sql: `INSERT INTO meta_connections(project_id,token_cipher,accounts,connected_at,last_sync)
          SELECT ?,token_cipher,?,connected_at,NULL FROM meta_connections WHERE project_id=?`,
        args: [access.projectId, JSON.stringify([account]), sourceId],
      },
      {
        sql: 'INSERT INTO meta_account_selection(project_id,account_id,enabled) VALUES(?,?,1)',
        args: [access.projectId, accountId],
      },
      {
        sql: `INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value`,
        args: [reviewSetting, JSON.stringify(access)],
      },
    ]);
    await writeFile(credentialsFile, password, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
    await tx.commit();
    console.log(`Meta review workspace ready: ${access.projectId}`);
  } finally {
    tx.close();
  }
} catch {
  console.error('Could not provision the Meta review workspace.');
  process.exitCode = 1;
} finally {
  client.close();
}
