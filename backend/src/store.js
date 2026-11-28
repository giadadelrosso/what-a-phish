const fs = require('fs');
const path = require('path');

const SEED = [
  { username: 'CyberMaster', score: 150 },
  { username: 'PhishBuster', score: 120 },
];

const MAX_STORED = 100; // evita che il file cresca all'infinito

function load(file) {
  if (!file) return null;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(data) ? data : null;
  } catch {
    return null; // file assente o corrotto -> si riparte dal seed
  }
}

function persist(file, entries) {
  if (!file) return;
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(entries));
    fs.renameSync(tmp, file); // scrittura atomica: niente file a metà se il processo muore
  } catch (err) {
    console.error('Impossibile salvare la classifica:', err.message);
  }
}

/**
 * Classifica con una sola riga per utente (confronto case-insensitive):
 * si tiene il punteggio migliore. Senza `file` resta solo in memoria.
 */
function createStore({ file, seed = SEED } = {}) {
  let entries = load(file) ?? seed.map((e) => ({ ...e }));

  const sort = () => {
    entries.sort((a, b) => b.score - a.score);
    entries = entries.slice(0, MAX_STORED);
  };
  sort();

  return {
    top(n) {
      return entries.slice(0, n);
    },
    // Punteggio migliore e posizione di un utente (null se non è ancora in classifica)
    find(username) {
      const i = entries.findIndex((e) => e.username.toLowerCase() === username.toLowerCase());
      return i === -1 ? null : { username: entries[i].username, score: entries[i].score, rank: i + 1 };
    },
    submit(username, score) {
      const existing = entries.find(
        (e) => e.username.toLowerCase() === username.toLowerCase()
      );
      if (existing) {
        if (score <= existing.score) return; // niente da aggiornare
        existing.score = score;
      } else {
        entries.push({ username, score });
      }
      sort();
      persist(file, entries);
    },
  };
}

module.exports = { createStore };
