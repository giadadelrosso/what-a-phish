const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 giorni

const b64 = (buf) => Buffer.from(buf).toString('base64url');

/**
 * Chiave per firmare i token. Ordine: variabile AUTH_SECRET, poi file nel volume dati
 * (così le sessioni sopravvivono ai riavvii), poi una chiave casuale solo in memoria.
 */
function loadSecret({ env = process.env.AUTH_SECRET, file } = {}) {
  if (env) return env;
  if (file) {
    try {
      const saved = fs.readFileSync(file, 'utf8').trim();
      if (saved) return saved;
    } catch {
      /* da creare */
    }
    const fresh = crypto.randomBytes(32).toString('hex');
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, fresh, { mode: 0o600 });
    } catch (err) {
      console.error('Impossibile salvare la chiave di firma:', err.message);
    }
    return fresh;
  }
  return crypto.randomBytes(32).toString('hex');
}

function sign(data, secret) {
  return crypto.createHmac('sha256', secret).update(data).digest('base64url');
}

function createToken(username, secret, now = Date.now()) {
  const payload = b64(JSON.stringify({ sub: username, exp: now + TOKEN_TTL_MS }));
  return `${payload}.${sign(payload, secret)}`;
}

// Restituisce lo username se il token è valido e non scaduto, altrimenti null
function readToken(token, secret, now = Date.now()) {
  if (typeof token !== 'string') return null;
  const [payload, signature, ...rest] = token.split('.');
  if (!payload || !signature || rest.length) return null;
  const expected = Buffer.from(sign(payload, secret));
  const actual = Buffer.from(signature);
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
  try {
    const { sub, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    return typeof sub === 'string' && Number.isFinite(exp) && exp > now ? sub : null;
  } catch {
    return null;
  }
}

/**
 * Middleware: richiede `Authorization: Bearer <token>` e che l'utente esista ancora.
 * Mette l'utente in `req.user`.
 */
function requireAuth({ secret, users }) {
  return async (req, res, next) => {
    try {
      const header = req.get('authorization') || '';
      const username = readToken(header.startsWith('Bearer ') ? header.slice(7) : '', secret);
      const user = username ? await users.get(username) : null;
      if (!user) return res.status(401).json({ error: 'Accedi per continuare' });
      req.user = user;
      next();
    } catch (err) {
      next(err);
    }
  };
}

// Limite di tentativi per chiave (IP): finestra scorrevole in memoria
function createLimiter({ max, windowMs }) {
  const hits = new Map();
  return (key, now = Date.now()) => {
    const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      hits.set(key, recent);
      return false;
    }
    recent.push(now);
    hits.set(key, recent);
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (v.every((t) => now - t >= windowMs)) hits.delete(k);
    }
    return true;
  };
}

module.exports = { loadSecret, createToken, readToken, requireAuth, createLimiter, TOKEN_TTL_MS };
