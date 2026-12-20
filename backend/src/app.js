const express = require('express');
const cors = require('cors');
const { createStore } = require('./store');
const { createUserStore, validateCredentials, validateProgress } = require('./users');
const { createToken, requireAuth, createLimiter, loadSecret } = require('./auth');

const LEADERBOARD_SIZE = 10;
// Tetto di sanità: un round da 10 carte vale al massimo 850 punti
// (vedi maxRoundScore in frontend/src/game.js). 1000 lascia un po' di margine.
const MAX_SCORE = 1000;
// Sopravvivenza: la partita non ha un numero fisso di carte, quindi il tetto è solo di sicurezza
const MAX_SURVIVAL_SCORE = 100000;
const LIMITS = { classic: MAX_SCORE, survival: MAX_SURVIVAL_SCORE };
const MODES = Object.keys(LIMITS);

// Tentativi di accesso/registrazione per IP: frena chi prova password a raffica
const AUTH_ATTEMPTS = { max: 20, windowMs: 10 * 60 * 1000 };

function createApp(store = createStore(), options = {}) {
  const {
    users = createUserStore(),
    secret = loadSecret(),
    authAttempts = AUTH_ATTEMPTS,
    survivalStore = createStore({ seed: [] }), // classifica separata, parte vuota
  } = options;
  const stores = { classic: store, survival: survivalStore };
  const app = express();
  app.set('trust proxy', 1); // dietro nginx: req.ip è l'IP del client (X-Forwarded-For)
  app.use(cors());
  app.use(express.json({ limit: '4kb' }));

  const auth = requireAuth({ secret, users });
  const allowAttempt = createLimiter(authAttempts);
  const limitAuth = (req, res, next) =>
    allowAttempt(req.ip)
      ? next()
      : res.status(429).json({ error: 'Troppi tentativi: riprova tra qualche minuto' });
  const session = (user) => ({ token: createToken(user.username, secret), user });

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  // Ottieni la classifica (già ordinata in modo decrescente)
  app.get('/api/leaderboard', async (req, res, next) => {
    try {
      const mode = req.query.mode ?? 'classic';
      if (!MODES.includes(mode)) return res.status(400).json({ error: 'Modalità non valida' });
      res.json(await stores[mode].top(LEADERBOARD_SIZE));
    } catch (err) {
      next(err);
    }
  });

  // ── Account ────────────────────────────────────────────────────────────
  app.post('/api/auth/register', limitAuth, async (req, res, next) => {
    try {
      const username = typeof req.body?.username === 'string' ? req.body.username.trim() : '';
      const { password } = req.body ?? {};
      const problem = validateCredentials(username, password);
      if (problem) return res.status(400).json({ error: problem });
      // I nomi già presenti in classifica (dati storici e seed) non hanno un proprietario: restano riservati
      if ((await store.find(username)) && !(await users.has(username))) {
        return res.status(409).json({ error: 'Username già in uso' });
      }
      const user = await users.create(username, password);
      if (!user) return res.status(409).json({ error: 'Username già in uso' });
      res.status(201).json(session(user));
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/auth/login', limitAuth, async (req, res, next) => {
    try {
      const { username, password } = req.body ?? {};
      if (typeof username !== 'string' || typeof password !== 'string') {
        return res.status(400).json({ error: 'Inserisci username e password' });
      }
      const user = await users.verify(username.trim(), password);
      if (!user) return res.status(401).json({ error: 'Username o password non corretti' });
      res.json(session(user));
    } catch (err) {
      next(err);
    }
  });

  // Utente corrente: record, partite e ultimi punteggi salvati nel suo account.
  // `rank` è la posizione in classifica e può mancare se è fuori dalle righe conservate.
  app.get('/api/me', auth, async (req, res, next) => {
    try {
      const { username } = req.user;
      const stats = await users.stats(username);
      // il record in classifica può essere più alto di quello dell'account (dati precedenti agli account)
      const bestOf = async (mode, recorded) => {
        const entry = await stores[mode].find(username);
        return recorded > 0 || entry
          ? { score: Math.max(recorded, entry?.score ?? 0), rank: entry?.rank ?? null }
          : null;
      };
      res.json({
        username,
        best: await bestOf('classic', stats.bestScore),
        bestSurvival: await bestOf('survival', stats.bestSurvival),
        gamesPlayed: stats.gamesPlayed,
        history: stats.history,
        progress: await users.getProgress(username),
      });
    } catch (err) {
      next(err);
    }
  });

  // Achievement dell'account: il client invia le sue statistiche, il server le unisce a quelle salvate
  app.put('/api/progress', auth, async (req, res, next) => {
    try {
      const clean = validateProgress(req.body);
      if (!clean) return res.status(400).json({ error: 'Progressi non validi' });
      res.json({ progress: await users.saveProgress(req.user.username, clean) });
    } catch (err) {
      next(err);
    }
  });

  // Salva il punteggio dell'utente autenticato: il nome arriva dal token, non dal body
  app.post('/api/score', auth, async (req, res, next) => {
    try {
      const score = req.body?.score;
      const mode = req.body?.mode ?? 'classic';
      if (!MODES.includes(mode)) return res.status(400).json({ error: 'Modalità non valida' });
      if (!Number.isInteger(score) || score < 0 || score > LIMITS[mode]) {
        return res
          .status(400)
          .json({ error: `Punteggio non valido (intero tra 0 e ${LIMITS[mode]})` });
      }
      await users.recordScore(req.user.username, score, mode); // storico nell'account
      await stores[mode].submit(req.user.username, score); // classifica della modalità (conta il migliore)
      res.json({ success: true, message: 'Punteggio salvato!' });
    } catch (err) {
      next(err);
    }
  });

  // JSON malformato o troppo grande -> 400 invece di uno stack trace
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
      return res.status(400).json({ error: 'Body non valido' });
    }
    next(err);
  });

  return app;
}

module.exports = { createApp, MAX_SCORE, MAX_SURVIVAL_SCORE };
