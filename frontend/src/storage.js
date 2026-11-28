// Le versioni precedenti salvavano achievement e statistiche nel browser, uguali per chiunque lo usasse.
// Ora appartengono all'account (vedi /api/progress): i vecchi dati locali vengono eliminati.
const LEGACY_KEY = 'phishswipe:v1';

export function clearLegacyProgress() {
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignorato */
  }
}
