const { createApp } = require('./app');
const { createStore } = require('./store');
const { createUserStore } = require('./users');
const { loadSecret } = require('./auth');
const { connect, close } = require('./db');
const path = require('path');

const PORT = process.env.PORT || 3000;
const APP_URL = process.env.APP_URL;

async function main() {
  const db = await connect(process.env.MONGODB_URI);

  if (db) {
    console.log('Connesso a MongoDB');
  } else {
    console.warn('MONGODB_URI non impostata: classifica e utenti restano solo in memoria');
  }

  const store = createStore({ db, mode: 'classic' });
  const survivalStore = createStore({ db, mode: 'survival', seed: [] });
  const users = createUserStore({ db });

  // Chiave di firma: env, oppure file accanto ai dati (compatibilità con vecchi volumi)
  const dataDir = process.env.DATA_DIR || (process.env.DATA_FILE ? path.dirname(process.env.DATA_FILE) : null);
  const secret = loadSecret({ file: dataDir && path.join(dataDir, 'auth-secret') });

  const server = createApp(store, { users, secret, survivalStore }).listen(PORT, () => {
    console.log(`API pronta sulla porta ${PORT} (solo API, non una pagina web)`);
    if (APP_URL) console.log(`Apri l'app su ${APP_URL}`);
  });

  const shutdown = async (signal) => {
    console.log(`${signal}: chiusura in corso…`);
    server.close(async () => {
      await close();
      process.exit(0);
    });
  };
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.on(signal, () => shutdown(signal));
  }
}

main().catch((err) => {
  console.error('Avvio fallito:', err);
  process.exit(1);
});
