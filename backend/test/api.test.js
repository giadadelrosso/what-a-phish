const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp, MAX_SCORE, MAX_SURVIVAL_SCORE } = require('../src/app');
const { createStore } = require('../src/store');
const { createUserStore } = require('../src/users');

const PASSWORD = 'password-sicura-1';

async function startApp(store = createStore(), options = {}) {
  const app = createApp(store, {
    users: createUserStore(),
    secret: 'segreto-di-test',
    authAttempts: { max: 1000, windowMs: 60_000 }, // nei test il limite non deve intervenire
    ...options,
  });
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const send = (url, body, { token, raw } = {}) =>
    fetch(`${base}${url}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: raw ?? JSON.stringify(body),
    });
  const api = {
    base,
    close() {
      server.closeAllConnections();
      server.close();
    },
    register: (username, password = PASSWORD) => send('/api/auth/register', { username, password }),
    login: (username, password = PASSWORD) => send('/api/auth/login', { username, password }),
    // registra un utente e restituisce il suo token
    async signUp(username) {
      const res = await api.register(username);
      assert.equal(res.status, 201);
      return (await res.json()).token;
    },
    post: (body, token, raw) => send('/api/score', body, { token, raw }),
    me: (token) =>
      fetch(`${base}/api/me`, { headers: token ? { Authorization: `Bearer ${token}` } : {} }),
    leaderboard: (mode) =>
      fetch(`${base}/api/leaderboard${mode ? `?mode=${mode}` : ''}`).then((r) => r.json()),
    leaderboardStatus: (mode) => fetch(`${base}/api/leaderboard?mode=${mode}`).then((r) => r.status),
  };
  return api;
}

async function withApp(fn, store, options) {
  const app = await startApp(store, options);
  try {
    await fn(app);
  } finally {
    app.close();
  }
}

test('GET /api/health risponde ok', () =>
  withApp(async (app) => {
    const res = await fetch(`${app.base}/api/health`);
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { status: 'ok' });
  }));

test('la classifica è pubblica e parte con i dati seed ordinati', () =>
  withApp(async (app) => {
    const board = await app.leaderboard();
    assert.deepEqual(
      board.map((e) => e.username),
      ['CyberMaster', 'PhishBuster']
    );
  }));

// ── Registrazione e accesso ────────────────────────────────────────────────

test('la registrazione crea l\'utente e restituisce un token', () =>
  withApp(async (app) => {
    const res = await app.register('Vanessa');
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.user.username, 'Vanessa');
    assert.ok(body.token);
    assert.equal(JSON.stringify(body).includes(PASSWORD), false);
  }));

test('la registrazione rifiuta credenziali non valide con 400', () =>
  withApp(async (app) => {
    const invalid = [
      ['ab', PASSWORD], // troppo corto
      ['x'.repeat(21), PASSWORD], // troppo lungo
      ['nome con spazi', PASSWORD],
      ['<script>', PASSWORD],
      ['Valido', 'corta'], // password troppo corta
      ['Valido', 'x'.repeat(129)],
      [123, PASSWORD],
      ['Valido', 12345678],
    ];
    for (const [username, password] of invalid) {
      const res = await app.register(username, password);
      assert.equal(res.status, 400, `doveva fallire: ${JSON.stringify([username, password])}`);
    }
  }));

test('uno username è unico, senza distinguere maiuscole e minuscole', () =>
  withApp(async (app) => {
    await app.signUp('Anna');
    assert.equal((await app.register('anna')).status, 409);
    assert.equal((await app.register('ANNA')).status, 409);
  }));

test('i nomi già in classifica (seed) non si possono registrare', () =>
  withApp(async (app) => {
    assert.equal((await app.register('CyberMaster')).status, 409);
    assert.equal((await app.register('cybermaster')).status, 409);
  }));

test('il login funziona con le credenziali giuste e ignora le maiuscole nello username', () =>
  withApp(async (app) => {
    await app.signUp('Anna');
    const res = await app.login('anna');
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.user.username, 'Anna'); // nome come registrato
    assert.ok(body.token);
  }));

test('il login rifiuta password sbagliata e utente inesistente con lo stesso messaggio', () =>
  withApp(async (app) => {
    await app.signUp('Anna');
    const wrong = await app.login('Anna', 'password-sbagliata');
    const unknown = await app.login('Nessuno');
    assert.equal(wrong.status, 401);
    assert.equal(unknown.status, 401);
    assert.deepEqual(await wrong.json(), await unknown.json());
    assert.equal((await app.login(undefined, undefined)).status, 400);
  }));

test('troppi tentativi di accesso dallo stesso IP -> 429', () =>
  withApp(
    async (app) => {
      for (let i = 0; i < 3; i++) assert.equal((await app.login('Nessuno')).status, 401);
      assert.equal((await app.login('Nessuno')).status, 429);
    },
    undefined,
    { authAttempts: { max: 3, windowMs: 60_000 } }
  ));

test('GET /api/me richiede il token e mostra il record dell\'utente', () =>
  withApp(async (app) => {
    assert.equal((await app.me()).status, 401);
    assert.equal((await app.me('token.falso')).status, 401);

    const token = await app.signUp('Vanessa');
    let me = await (await app.me(token)).json();
    assert.deepEqual(
      { ...me, progress: undefined },
      {
        username: 'Vanessa',
        best: null,
        bestSurvival: null,
        gamesPlayed: 0,
        history: [],
        progress: undefined,
      }
    );
    assert.deepEqual(me.progress.unlocked, []);
    assert.equal(me.progress.lifetime.roundsPlayed, 0);

    await app.post({ score: 400 }, token);
    me = await (await app.me(token)).json();
    assert.deepEqual(me.best, { score: 400, rank: 1 });
    assert.equal(me.gamesPlayed, 1);
    assert.equal(me.history[0].score, 400);
  }));

test('l\'account conserva lo storico di tutti i round, anche quelli peggiori del record', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    for (const score of [300, 100, 500, 200]) await app.post({ score }, token);
    const me = await (await app.me(token)).json();
    assert.equal(me.gamesPlayed, 4);
    assert.deepEqual(me.history.map((h) => h.score), [200, 500, 100, 300]); // dal più recente
    assert.deepEqual(me.best, { score: 500, rank: 1 });
    // la classifica globale resta una riga sola con il record
    assert.equal((await app.leaderboard()).filter((e) => e.username === 'Anna').length, 1);
  }));

test('il record personale resta anche se la classifica globale non lo contiene più', async () => {
  const store = createStore();
  const users = createUserStore();
  const app = await startApp(store, { users });
  try {
    const token = await app.signUp('Anna');
    await app.post({ score: 5 }, token);
    // simula una riga persa dalla classifica (es. fuori dalle prime 100)
    const empty = createStore();
    const app2 = await startApp(empty, { users, secret: 'segreto-di-test' });
    try {
      const me = await (await app2.me(token)).json();
      assert.deepEqual(me.best, { score: 5, rank: null });
    } finally {
      app2.close();
    }
  } finally {
    app.close();
  }
});

// ── Modalità sopravvivenza ─────────────────────────────────────────────────

test('la classifica sopravvivenza è separata da quella classica e parte vuota', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    assert.deepEqual(await app.leaderboard('survival'), []);

    await app.post({ score: 3000, mode: 'survival' }, token);
    await app.post({ score: 400 }, token); // senza mode = classica

    assert.deepEqual(await app.leaderboard('survival'), [{ username: 'Anna', score: 3000 }]);
    const classic = await app.leaderboard();
    assert.equal(classic.find((e) => e.username === 'Anna').score, 400);
    assert.equal((await app.leaderboard('classic')).length, classic.length);
  }));

test('il tetto dei punteggi dipende dalla modalità', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    assert.equal((await app.post({ score: 2500, mode: 'survival' }, token)).status, 200);
    assert.equal((await app.post({ score: 2500, mode: 'classic' }, token)).status, 400);
    assert.equal((await app.post({ score: MAX_SURVIVAL_SCORE + 1, mode: 'survival' }, token)).status, 400);
    assert.equal((await app.post({ score: MAX_SCORE + 1 }, token)).status, 400);
  }));

test('una modalità sconosciuta viene rifiutata con 400', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    assert.equal((await app.post({ score: 10, mode: 'hardcore' }, token)).status, 400);
    assert.equal((await app.post({ score: 10, mode: 7 }, token)).status, 400);
    assert.equal(await app.leaderboardStatus('hardcore'), 400);
  }));

test('/api/me tiene record e storico separati per modalità', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    await app.post({ score: 300 }, token);
    await app.post({ score: 1200, mode: 'survival' }, token);
    await app.post({ score: 800, mode: 'survival' }, token);

    const me = await (await app.me(token)).json();
    assert.equal(me.best.score, 300);
    assert.deepEqual(me.bestSurvival, { score: 1200, rank: 1 });
    assert.equal(me.gamesPlayed, 3);
    assert.deepEqual(me.history.map((h) => [h.score, h.mode]), [
      [800, 'survival'],
      [1200, 'survival'],
      [300, 'classic'],
    ]);
  }));

// ── Achievement dell'account ───────────────────────────────────────────────

const progress = (unlocked, lifetime = {}) => ({ unlocked, lifetime });
const put = (app, token, body) =>
  fetch(`${app.base}/api/progress`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });

test('PUT /api/progress richiede l\'accesso', () =>
  withApp(async (app) => {
    const res = await fetch(`${app.base}/api/progress`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(progress([])),
    });
    assert.equal(res.status, 401);
  }));

test('gli achievement sono dell\'account: salvati, riletti da /api/me e separati tra utenti', () =>
  withApp(async (app) => {
    const anna = await app.signUp('Anna');
    const bob = await app.signUp('Bob');

    const res = await put(app, anna, progress(['first_catch', 'streak_5'], { roundsPlayed: 2, bestScore: 400 }));
    assert.equal(res.status, 200);

    const annaMe = await (await app.me(anna)).json();
    assert.deepEqual(annaMe.progress.unlocked, ['first_catch', 'streak_5']);
    assert.equal(annaMe.progress.lifetime.roundsPlayed, 2);
    assert.equal(annaMe.progress.lifetime.bestScore, 400);

    const bobMe = await (await app.me(bob)).json();
    assert.deepEqual(bobMe.progress.unlocked, []); // Bob non vede quelli di Anna
  }));

test('il salvataggio unisce i progressi: un dispositivo con dati vecchi non li fa tornare indietro', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    await put(app, token, progress(['first_catch', 'elite'], { roundsPlayed: 5, bestScore: 600 }));
    const res = await put(app, token, progress(['streak_5'], { roundsPlayed: 1, bestScore: 100 }));
    const { progress: merged } = await res.json();
    assert.deepEqual(merged.unlocked.sort(), ['elite', 'first_catch', 'streak_5']);
    assert.equal(merged.lifetime.roundsPlayed, 5);
    assert.equal(merged.lifetime.bestScore, 600);
  }));

test('PUT /api/progress rifiuta dati non validi con 400', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    const invalid = [
      {},
      { unlocked: 'first_catch', lifetime: {} },
      { unlocked: [1], lifetime: {} },
      { unlocked: ['<script>'], lifetime: {} },
      { unlocked: Array.from({ length: 51 }, (_, i) => `a${i}`), lifetime: {} },
      { unlocked: [], lifetime: null },
      { unlocked: [], lifetime: { roundsPlayed: -1 } },
      { unlocked: [], lifetime: { roundsPlayed: 1.5 } },
      { unlocked: [], lifetime: { bestScore: 'alto' } },
      { unlocked: [], lifetime: { roundsPlayed: 2_000_000 } },
    ];
    for (const body of invalid) {
      const res = await put(app, token, body);
      assert.equal(res.status, 400, `doveva fallire: ${JSON.stringify(body)}`);
    }
    const me = await (await app.me(token)).json();
    assert.deepEqual(me.progress.unlocked, []);
  }));

// ── Punteggi ───────────────────────────────────────────────────────────────

test('POST /api/score senza token valido -> 401 e la classifica non cambia', () =>
  withApp(async (app) => {
    assert.equal((await app.post({ score: 100 })).status, 401);
    assert.equal((await app.post({ score: 100 }, 'abc.def')).status, 401);
    assert.equal((await app.leaderboard()).length, 2);
  }));

test('un token firmato con un\'altra chiave viene rifiutato', async () => {
  const store = createStore();
  const users = createUserStore();
  const a = await startApp(store, { users, secret: 'chiave-A' });
  const b = await startApp(store, { users, secret: 'chiave-B' });
  try {
    const token = await a.signUp('Anna');
    assert.equal((await b.post({ score: 100 }, token)).status, 401);
  } finally {
    a.close();
    b.close();
  }
});

test('POST /api/score salva il punteggio dell\'utente e riordina la classifica', () =>
  withApp(async (app) => {
    const token = await app.signUp('Vanessa');
    const res = await app.post({ score: 400 }, token);
    assert.equal(res.status, 200);
    const board = await app.leaderboard();
    assert.equal(board[0].username, 'Vanessa');
    assert.equal(board[0].score, 400);
  }));

test('il nome in classifica è quello dell\'account, non quello inviato nel body', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    await app.post({ username: 'CyberMaster', score: 999 }, token);
    const board = await app.leaderboard();
    assert.deepEqual(board[0], { username: 'Anna', score: 999 });
    assert.equal(board.find((e) => e.username === 'CyberMaster').score, 150); // intatto
  }));

test('POST /api/score rifiuta punteggi non validi con 400', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    const invalid = [{}, { score: '100' }, { score: -5 }, { score: 12.5 }, { score: MAX_SCORE + 1 }];
    for (const body of invalid) {
      const res = await app.post(body, token);
      assert.equal(res.status, 400, `doveva fallire: ${JSON.stringify(body)}`);
    }
    const malformed = await app.post(null, token, '{non json');
    assert.equal(malformed.status, 400);
    // nessun dato sporco è finito in classifica
    assert.equal((await app.leaderboard()).length, 2);
  }));

test('la classifica mostra al massimo 10 righe', () =>
  withApp(async (app) => {
    for (let i = 0; i < 15; i++) {
      const token = await app.signUp(`Player${i}`);
      await app.post({ score: 200 + i }, token);
    }
    const board = await app.leaderboard();
    assert.equal(board.length, 10);
    assert.equal(board[0].username, 'Player14');
    const scores = board.map((e) => e.score);
    assert.deepEqual(scores, [...scores].sort((a, b) => b - a));
  }));

test('un utente compare una sola volta e conserva il punteggio migliore', () =>
  withApp(async (app) => {
    const token = await app.signUp('Anna');
    await app.post({ score: 300 }, token);
    await app.post({ score: 100 }, token); // peggiore: ignorato
    await app.post({ score: 500 }, token); // migliore: aggiorna
    const board = (await app.leaderboard()).filter((e) => e.username === 'Anna');
    assert.equal(board.length, 1);
    assert.equal(board[0].score, 500);
  }));

test('la classifica sopravvive a un riavvio se DATA_FILE è impostato', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'what-a-phish-'));
  const file = path.join(dir, 'nested', 'leaderboard.json');
  try {
    createStore({ file }).submit('Persistente', 999);
    const reloaded = createStore({ file });
    assert.equal(reloaded.top(1)[0].username, 'Persistente');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('un file di classifica corrotto non blocca l\'avvio', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'what-a-phish-'));
  const file = path.join(dir, 'leaderboard.json');
  try {
    fs.writeFileSync(file, '{rotto');
    assert.equal(createStore({ file }).top(10).length, 2); // ricade sul seed
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
