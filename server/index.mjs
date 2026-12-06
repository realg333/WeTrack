import { createDatabase } from './db.mjs';
import { createApp } from './app.mjs';
import { loadSecretKey } from './meta.mjs';
const host = process.env.HOST || '127.0.0.1';
if (
  !['127.0.0.1', 'localhost', '::1'].includes(host) &&
  !process.env.ADMIN_PASSWORD &&
  process.env.WETRACK_IDENTITY_PILOT !== '1'
)
  throw new Error('Configure a autenticação antes de expor o painel na rede.');
const db = createDatabase();
const app = createApp(db, {
  secretKey: loadSecretKey(process.env.SECRETS_KEY_PATH || './data/secret.key'),
});
const worker = setInterval(
  () =>
    void app.locals
      .drain()
      .catch(() => console.error('Falha temporária no processamento de webhooks/CAPI.')),
  30000,
);
worker.unref();
const rulesWorker = setInterval(
  () =>
    void app.locals.rules
      .runAll()
      .catch(() => console.error('Falha temporária na verificação de regras.')),
  60000,
);
rulesWorker.unref();
const server = app.listen(Number(process.env.PORT || 3001), host, () =>
  console.log(`WeTrack API: http://${host}:${process.env.PORT || 3001}`),
);
for (const signal of ['SIGINT', 'SIGTERM'])
  process.on(signal, () => {
    clearInterval(worker);
    clearInterval(rulesWorker);
    server.close(() => {
      db.close();
      process.exit(0);
    });
  });
