const crypto = require('crypto');

const HISTORY_SIZE = 20; // ultimi round conservati per utente

// Statistiche cumulative che il frontend calcola per gli achievement (vedi emptyLifetime in frontend/src/achievements.js)
const LIFETIME_KEYS = [
  'roundsPlayed',
  'totalAnswered',
  'totalCorrect',
  'falsePositives',
  'fastCorrect',
  'bestStreak',
  'perfectRounds',
  'bestScore',
  'scoresSaved',
  'bestSurvival', // messaggi superati nella miglior partita a sopravvivenza
];
const MAX_COUNTER = 1_000_000;
const MAX_UNLOCKED = 50;
const ACHIEVEMENT_ID_RE = /^[a-z0-9_]{1,40}$/;

const USERNAME_RE = /^[A-Za-z0-9_.-]{3,20}$/;
const MIN_PASSWORD = 8;
const MAX_PASSWORD = 128;

function scrypt(password, salt) {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, (err, key) => (err ? reject(err) : resolve(key)));
  });
}

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password, salt);
  return `scrypt$${salt.toString('hex')}$${key.toString('hex')}`;
}

async function checkPassword(password, stored) {
  const [scheme, saltHex, keyHex] = String(stored).split('$');
  if (scheme !== 'scrypt' || !saltHex || !keyHex) return false;
  const expected = Buffer.from(keyHex, 'hex');
  const actual = await scrypt(password, Buffer.from(saltHex, 'hex'));
  return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
}

// Progressi achievement: { unlocked: [id], lifetime: { contatori } }, con tutti i campi sempre presenti
function normalizeProgress(progress) {
  const lifetime = {};
  for (const key of LIFETIME_KEYS) {
    const value = progress?.lifetime?.[key];
    lifetime[key] = Number.isInteger(value) && value >= 0 ? value : 0;
  }
  const unlocked = Array.isArray(progress?.unlocked) ? [...new Set(progress.unlocked)] : [];
  return { unlocked, lifetime };
}

// Restituisce i progressi ripuliti oppure null se il formato non è valido
function validateProgress(input) {
  if (!input || typeof input !== 'object') return null;
  const { unlocked, lifetime } = input;
  if (
    !Array.isArray(unlocked) ||
    unlocked.length > MAX_UNLOCKED ||
    !unlocked.every((id) => typeof id === 'string' && ACHIEVEMENT_ID_RE.test(id))
  ) {
    return null;
  }
  if (!lifetime || typeof lifetime !== 'object') return null;
  for (const key of LIFETIME_KEYS) {
    const value = lifetime[key] ?? 0;
    if (!Number.isInteger(value) || value < 0 || value > MAX_COUNTER) return null;
  }
  return normalizeProgress({ unlocked, lifetime });
}

function publicStats(user) {
  if (!user) return null;
  return {
    bestScore: user.bestScore ?? 0,
    bestSurvival: user.bestSurvival ?? 0,
    gamesPlayed: user.gamesPlayed ?? 0,
    // i round salvati prima delle modalità sono tutti classici
    history: (user.history ?? []).map((h) => ({ ...h, mode: h.mode ?? 'classic' })),
  };
}

/**
 * Archivio utenti in memoria (test / senza MongoDB).
 * Le password non vengono mai salvate in chiaro: solo hash scrypt con salt casuale.
 * Il nome utente è unico senza distinguere maiuscole/minuscole.
 */
function createMemoryUserStore() {
  const users = [];
  const find = (username) =>
    users.find((u) => u.username.toLowerCase() === String(username).toLowerCase());

  const dummy = hashPassword('password-fittizia');

  return {
    has: (username) => Boolean(find(username)),
    get(username) {
      const user = find(username);
      return user ? { username: user.username } : null;
    },
    async create(username, password) {
      if (find(username)) return null;
      const user = {
        username,
        passwordHash: await hashPassword(password),
        createdAt: new Date().toISOString(),
        bestScore: 0,
        bestSurvival: 0,
        gamesPlayed: 0,
        history: [],
        progress: normalizeProgress(),
      };
      if (find(username)) return null;
      users.push(user);
      return { username: user.username };
    },
    async recordScore(username, score, mode = 'classic') {
      const user = find(username);
      if (!user) return null;
      user.gamesPlayed = (user.gamesPlayed ?? 0) + 1;
      if (mode === 'survival') user.bestSurvival = Math.max(user.bestSurvival ?? 0, score);
      else user.bestScore = Math.max(user.bestScore ?? 0, score);
      user.history = [{ score, mode, at: new Date().toISOString() }, ...(user.history ?? [])].slice(
        0,
        HISTORY_SIZE
      );
      return publicStats(user);
    },
    stats(username) {
      return publicStats(find(username));
    },
    getProgress(username) {
      const user = find(username);
      return user ? normalizeProgress(user.progress) : null;
    },
    async saveProgress(username, incoming) {
      const user = find(username);
      if (!user) return null;
      const saved = normalizeProgress(user.progress);
      const next = normalizeProgress(incoming);
      user.progress = {
        unlocked: [...new Set([...saved.unlocked, ...next.unlocked])],
        lifetime: Object.fromEntries(
          LIFETIME_KEYS.map((key) => [key, Math.max(saved.lifetime[key], next.lifetime[key])])
        ),
      };
      return normalizeProgress(user.progress);
    },
    async verify(username, password) {
      const user = find(username);
      const ok = await checkPassword(password, user ? user.passwordHash : await dummy);
      return user && ok ? { username: user.username } : null;
    },
  };
}

/**
 * Archivio utenti su MongoDB (collezione `users`).
 */
function createMongoUserStore(db) {
  const col = db.collection('users');
  const find = async (username) =>
    col.findOne({ usernameLower: String(username).toLowerCase() });

  const dummy = hashPassword('password-fittizia');

  return {
    async has(username) {
      return Boolean(await find(username));
    },
    async get(username) {
      const user = await find(username);
      return user ? { username: user.username } : null;
    },
    async create(username, password) {
      if (await find(username)) return null;
      const user = {
        username,
        usernameLower: username.toLowerCase(),
        passwordHash: await hashPassword(password),
        createdAt: new Date().toISOString(),
        bestScore: 0,
        bestSurvival: 0,
        gamesPlayed: 0,
        history: [],
        progress: normalizeProgress(),
      };
      try {
        await col.insertOne(user);
        return { username: user.username };
      } catch (err) {
        if (err.code === 11000) return null; // già preso
        throw err;
      }
    },
    async recordScore(username, score, mode = 'classic') {
      const user = await find(username);
      if (!user) return null;
      const bestScore = mode === 'survival' ? user.bestScore ?? 0 : Math.max(user.bestScore ?? 0, score);
      const bestSurvival =
        mode === 'survival' ? Math.max(user.bestSurvival ?? 0, score) : user.bestSurvival ?? 0;
      const history = [
        { score, mode, at: new Date().toISOString() },
        ...(user.history ?? []),
      ].slice(0, HISTORY_SIZE);
      const gamesPlayed = (user.gamesPlayed ?? 0) + 1;
      await col.updateOne(
        { usernameLower: user.usernameLower },
        { $set: { bestScore, bestSurvival, gamesPlayed, history } }
      );
      return publicStats({ bestScore, bestSurvival, gamesPlayed, history });
    },
    async stats(username) {
      return publicStats(await find(username));
    },
    async getProgress(username) {
      const user = await find(username);
      return user ? normalizeProgress(user.progress) : null;
    },
    async saveProgress(username, incoming) {
      const user = await find(username);
      if (!user) return null;
      const saved = normalizeProgress(user.progress);
      const next = normalizeProgress(incoming);
      const progress = {
        unlocked: [...new Set([...saved.unlocked, ...next.unlocked])],
        lifetime: Object.fromEntries(
          LIFETIME_KEYS.map((key) => [key, Math.max(saved.lifetime[key], next.lifetime[key])])
        ),
      };
      await col.updateOne({ usernameLower: user.usernameLower }, { $set: { progress } });
      return normalizeProgress(progress);
    },
    async verify(username, password) {
      const user = await find(username);
      const ok = await checkPassword(password, user ? user.passwordHash : await dummy);
      return user && ok ? { username: user.username } : null;
    },
  };
}

/**
 * Crea lo store utenti.
 * - Con `db` (MongoDB): persistenza su collezione `users`
 * - Senza `db`: solo in memoria
 */
function createUserStore({ db } = {}) {
  if (db) return createMongoUserStore(db);
  return createMemoryUserStore();
}

function validateCredentials(username, password) {
  if (typeof username !== 'string' || !USERNAME_RE.test(username.trim())) {
    return 'Username di 3-20 caratteri: lettere, numeri, punto, trattino e underscore';
  }
  if (
    typeof password !== 'string' ||
    password.length < MIN_PASSWORD ||
    password.length > MAX_PASSWORD
  ) {
    return `La password deve avere tra ${MIN_PASSWORD} e ${MAX_PASSWORD} caratteri`;
  }
  return null;
}

module.exports = { createUserStore, validateCredentials, validateProgress, MIN_PASSWORD };
