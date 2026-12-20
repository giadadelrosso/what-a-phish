const SEED = [
  { username: 'CyberMaster', score: 150 },
  { username: 'PhishBuster', score: 120 },
];

const MAX_STORED = 100; // evita che la classifica cresca all'infinito

/**
 * Classifica in memoria (usata nei test e se MongoDB non è configurato).
 * Una sola riga per utente (confronto case-insensitive): si tiene il punteggio migliore.
 */
function createMemoryStore({ seed = SEED } = {}) {
  let entries = seed.map((e) => ({ ...e }));

  const sort = () => {
    entries.sort((a, b) => b.score - a.score);
    entries = entries.slice(0, MAX_STORED);
  };
  sort();

  return {
    async top(n) {
      return entries.slice(0, n);
    },
    async find(username) {
      const i = entries.findIndex((e) => e.username.toLowerCase() === username.toLowerCase());
      return i === -1 ? null : { username: entries[i].username, score: entries[i].score, rank: i + 1 };
    },
    async submit(username, score) {
      const existing = entries.find((e) => e.username.toLowerCase() === username.toLowerCase());
      if (existing) {
        if (score <= existing.score) return;
        existing.score = score;
      } else {
        entries.push({ username, score });
      }
      sort();
    },
  };
}

/**
 * Classifica su MongoDB (collezione `leaderboard`).
 * Documenti: { username, usernameLower, score, mode }
 */
function createMongoStore({ db, mode, seed = SEED }) {
  const col = db.collection('leaderboard');

  // Seed una sola volta se la modalità è vuota
  const ensureSeed = async () => {
    if (!seed.length) return;
    const count = await col.countDocuments({ mode });
    if (count > 0) return;
    const docs = seed.map((e) => ({
      username: e.username,
      usernameLower: e.username.toLowerCase(),
      score: e.score,
      mode,
    }));
    try {
      await col.insertMany(docs, { ordered: false });
    } catch (err) {
      // race o duplicati: ignora
      if (err.code !== 11000) console.error('Seed classifica:', err.message);
    }
  };
  let seeded = ensureSeed();

  return {
    async top(n) {
      await seeded;
      return col
        .find({ mode }, { projection: { _id: 0, username: 1, score: 1 } })
        .sort({ score: -1 })
        .limit(n)
        .toArray();
    },
    async find(username) {
      await seeded;
      const usernameLower = username.toLowerCase();
      const entry = await col.findOne(
        { mode, usernameLower },
        { projection: { _id: 0, username: 1, score: 1 } }
      );
      if (!entry) return null;
      const better = await col.countDocuments({ mode, score: { $gt: entry.score } });
      return { username: entry.username, score: entry.score, rank: better + 1 };
    },
    async submit(username, score) {
      await seeded;
      const usernameLower = username.toLowerCase();
      const existing = await col.findOne({ mode, usernameLower });
      if (existing) {
        if (score <= existing.score) return;
        await col.updateOne({ mode, usernameLower }, { $set: { score, username } });
      } else {
        try {
          await col.insertOne({ username, usernameLower, score, mode });
        } catch (err) {
          if (err.code === 11000) {
            await col.updateOne(
              { mode, usernameLower, score: { $lt: score } },
              { $set: { score, username } }
            );
          } else {
            throw err;
          }
        }
      }
      // Mantieni al massimo MAX_STORED voci per modalità
      const excess = await col
        .find({ mode }, { projection: { _id: 1 } })
        .sort({ score: -1 })
        .skip(MAX_STORED)
        .toArray();
      if (excess.length) {
        await col.deleteMany({ _id: { $in: excess.map((d) => d._id) } });
      }
    },
  };
}

/**
 * Crea uno store per la classifica.
 * - Con `db` (MongoDB): persistenza su collezione `leaderboard`
 * - Senza `db`: solo in memoria (test / sviluppo senza Mongo)
 *
 * @param {{ db?: import('mongodb').Db, mode?: string, seed?: Array<{username:string,score:number}> }} [opts]
 */
function createStore({ db, mode = 'classic', seed = SEED } = {}) {
  if (db) return createMongoStore({ db, mode, seed });
  return createMemoryStore({ seed });
}

module.exports = { createStore };
