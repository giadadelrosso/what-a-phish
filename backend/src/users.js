const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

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

function load(file) {
  if (!file) return [];
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch {
    return []; // file assente o corrotto -> nessun utente
  }
}

function persist(file, users) {
  if (!file) return;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(users), { mode: 0o600 });
  fs.renameSync(tmp, file); // scrittura atomica
}

/**
 * Archivio utenti. Le password non vengono mai salvate in chiaro: solo hash scrypt con salt casuale.
 * Il nome utente è unico senza distinguere maiuscole/minuscole. Senza `file` resta in memoria.
 */
function createUserStore({ file } = {}) {
  const users = load(file);
  const find = (username) =>
    users.find((u) => u.username.toLowerCase() === String(username).toLowerCase());

  // Hash di riferimento per login con utente inesistente: stesso tempo di risposta
  // di un utente reale, così non si può scoprire chi è registrato dai tempi.
  const dummy = hashPassword('password-fittizia');

  return {
    has: (username) => Boolean(find(username)),
    get(username) {
      const user = find(username);
      return user ? { username: user.username } : null;
    },
    // Restituisce null se il nome è già preso
    async create(username, password) {
      if (find(username)) return null;
      const user = {
        username,
        passwordHash: await hashPassword(password),
        createdAt: new Date().toISOString(),
        bestScore: 0, // modalità classica
        bestSurvival: 0, // modalità sopravvivenza
        gamesPlayed: 0,
        history: [], // dal più recente: { score, at }
        progress: normalizeProgress(),
      };
      if (find(username)) return null; // un'altra registrazione può essere finita nel frattempo
      users.push(user);
      persist(file, users);
      return { username: user.username };
    },
    // Registra un round dell'utente: storico, numero di partite e record personale della modalità
    recordScore(username, score, mode = 'classic') {
      const user = find(username);
      if (!user) return null;
      user.gamesPlayed = (user.gamesPlayed ?? 0) + 1;
      if (mode === 'survival') user.bestSurvival = Math.max(user.bestSurvival ?? 0, score);
      else user.bestScore = Math.max(user.bestScore ?? 0, score);
      user.history = [{ score, mode, at: new Date().toISOString() }, ...(user.history ?? [])].slice(
        0,
        HISTORY_SIZE
      );
      persist(file, users);
      return this.stats(username);
    },
    stats(username) {
      const user = find(username);
      if (!user) return null;
      return {
        bestScore: user.bestScore ?? 0,
        bestSurvival: user.bestSurvival ?? 0,
        gamesPlayed: user.gamesPlayed ?? 0,
        // i round salvati prima delle modalità sono tutti classici
        history: (user.history ?? []).map((h) => ({ ...h, mode: h.mode ?? 'classic' })),
      };
    },
    getProgress(username) {
      const user = find(username);
      return user ? normalizeProgress(user.progress) : null;
    },
    // Unisce i progressi ricevuti con quelli salvati: achievement in unione, contatori al massimo.
    // Così un dispositivo con dati vecchi non può far tornare indietro l'account.
    saveProgress(username, incoming) {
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
      persist(file, users);
      return normalizeProgress(user.progress);
    },
    // Restituisce l'utente se le credenziali sono giuste, altrimenti null
    async verify(username, password) {
      const user = find(username);
      const ok = await checkPassword(password, user ? user.passwordHash : await dummy);
      return user && ok ? { username: user.username } : null;
    },
  };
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
