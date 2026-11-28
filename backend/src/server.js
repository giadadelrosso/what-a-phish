const { createApp } = require('./app');
const { createStore } = require('./store');
const { createUserStore } = require('./users');
const { loadSecret } = require('./auth');
const path = require('path');

const PORT = process.env.PORT || 3000;
// Se DATA_FILE è impostato la classifica sopravvive ai riavvii (vedi volume in docker-compose)
const store = createStore({ file: process.env.DATA_FILE });

// Utenti e chiave di firma stanno accanto alla classifica, nello stesso volume
const dataDir = process.env.DATA_FILE ? path.dirname(process.env.DATA_FILE) : null;
const users = createUserStore({
  file: process.env.USERS_FILE || (dataDir && path.join(dataDir, 'users.json')),
});
const secret = loadSecret({ file: dataDir && path.join(dataDir, 'auth-secret') });

// Indirizzo a cui si apre l'app (lo imposta docker-compose): la porta del backend è solo l'API,
// non una pagina da aprire nel browser
const APP_URL = process.env.APP_URL;

// Classifica della modalità sopravvivenza: file a parte nello stesso volume, parte senza voci
const survivalStore = createStore({
  file: process.env.SURVIVAL_DATA_FILE || (dataDir && path.join(dataDir, 'leaderboard-survival.json')),
  seed: [],
});

const server = createApp(store, { users, secret, survivalStore }).listen(PORT, () => {
  console.log(`API pronta sulla porta ${PORT} (solo API, non una pagina web)`);
  if (APP_URL) console.log(`Apri l'app su ${APP_URL}`);
});

// In Docker node è PID 1: senza questo handler `docker stop` aspetta 10s e poi uccide il processo
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
