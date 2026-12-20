const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createUserStore, validateCredentials } = require('../src/users');
const { createToken, readToken, loadSecret, createLimiter, TOKEN_TTL_MS } = require('../src/auth');

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'what-a-phish-'));
}

test('le password sono salvate solo come hash', async () => {
  const users = createUserStore();
  await users.create('Anna', 'password-sicura-1');
  assert.deepEqual(await users.verify('anna', 'password-sicura-1'), { username: 'Anna' });
  assert.equal(await users.verify('Anna', 'sbagliata-123'), null);
  assert.equal(await users.verify('Inesistente', 'password-sicura-1'), null);
});

test('recordScore salva storico, partite e record', async () => {
  const users = createUserStore();
  await users.create('Anna', 'password-sicura-1');
  for (let i = 1; i <= 25; i++) await users.recordScore('anna', i * 10);
  await users.recordScore('Anna', 5);

  const stats = await users.stats('Anna');
  assert.equal(stats.gamesPlayed, 26);
  assert.equal(stats.bestScore, 250);
  assert.equal(stats.history.length, 20); // solo gli ultimi 20
  assert.equal(stats.history[0].score, 5); // il più recente per primo
  assert.equal(await users.recordScore('Nessuno', 10), null);
});

test('recordScore separa i record per modalità e i vecchi round contano come classici', async () => {
  const users = createUserStore();
  await users.create('Anna', 'password-sicura-1');
  await users.recordScore('Anna', 300);
  await users.recordScore('Anna', 900, 'survival');
  await users.recordScore('Anna', 100, 'survival');
  const stats = await users.stats('Anna');
  assert.equal(stats.bestScore, 300);
  assert.equal(stats.bestSurvival, 900);
  assert.deepEqual(
    stats.history.map((h) => h.mode),
    ['survival', 'survival', 'classic']
  );
});

test('un utente senza storico parte con valori di default', async () => {
  const users = createUserStore();
  await users.create('Vecchio', 'password-sicura-1');
  assert.deepEqual(await users.stats('vecchio'), {
    bestScore: 0,
    bestSurvival: 0,
    gamesPlayed: 0,
    history: [],
  });
});

test('i progressi achievement si uniscono (max contatori, unione achievement)', async () => {
  const users = createUserStore();
  await users.create('Anna', 'password-sicura-1');
  const first = await users.saveProgress('Anna', {
    unlocked: ['first_win'],
    lifetime: {
      roundsPlayed: 2,
      totalAnswered: 10,
      totalCorrect: 8,
      falsePositives: 1,
      fastCorrect: 3,
      bestStreak: 4,
      perfectRounds: 1,
      bestScore: 100,
      scoresSaved: 1,
      bestSurvival: 0,
    },
  });
  assert.ok(first.unlocked.includes('first_win'));
  assert.equal(first.lifetime.roundsPlayed, 2);

  const second = await users.saveProgress('Anna', {
    unlocked: ['first_win', 'speed_demon'],
    lifetime: {
      roundsPlayed: 5,
      totalAnswered: 5,
      totalCorrect: 20,
      falsePositives: 0,
      fastCorrect: 1,
      bestStreak: 2,
      perfectRounds: 0,
      bestScore: 50,
      scoresSaved: 3,
      bestSurvival: 12,
    },
  });
  assert.deepEqual([...second.unlocked].sort(), ['first_win', 'speed_demon']);
  assert.equal(second.lifetime.roundsPlayed, 5);
  assert.equal(second.lifetime.totalCorrect, 20);
  assert.equal(second.lifetime.bestScore, 100);
  assert.equal(second.lifetime.bestSurvival, 12);
});

test('create restituisce null se lo username esiste già (anche con maiuscole diverse)', async () => {
  const users = createUserStore();
  assert.deepEqual(await users.create('Anna', 'password-sicura-1'), { username: 'Anna' });
  assert.equal(await users.create('anna', 'password-sicura-2'), null);
  assert.equal(await users.create('ANNA', 'password-sicura-3'), null);
});

test('due registrazioni simultanee dello stesso nome: ne passa una sola', async () => {
  const users = createUserStore();
  const results = await Promise.all([
    users.create('Anna', 'password-sicura-1'),
    users.create('anna', 'password-sicura-2'),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
});

test('validateCredentials', () => {
  assert.equal(validateCredentials('Anna_01', 'password-sicura-1'), null);
  assert.ok(validateCredentials('An', 'password-sicura-1'));
  assert.ok(validateCredentials('Anna!', 'password-sicura-1'));
  assert.ok(validateCredentials('Anna', '1234567'));
});

test('token: round-trip, manomissione, scadenza, chiave diversa', () => {
  const secret = 'segreto';
  const now = 1_000_000;
  const token = createToken('Anna', secret, now);
  assert.equal(readToken(token, secret, now + 1000), 'Anna');

  const [payload, signature] = token.split('.');
  const forged = Buffer.from(JSON.stringify({ sub: 'CyberMaster', exp: now + TOKEN_TTL_MS })).toString(
    'base64url'
  );
  assert.equal(readToken(`${forged}.${signature}`, secret, now), null); // payload cambiato
  assert.equal(readToken(`${payload}.${signature}x`, secret, now), null);
  assert.equal(readToken(token, 'altra-chiave', now), null);
  assert.equal(readToken(token, secret, now + TOKEN_TTL_MS + 1), null); // scaduto
  for (const junk of [undefined, '', 'abc', 'a.b.c', '.']) assert.equal(readToken(junk, secret, now), null);
});

test('la chiave di firma viene creata una volta e riletta dopo un riavvio', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'auth-secret');
  try {
    const first = loadSecret({ env: undefined, file });
    assert.ok(first.length >= 32);
    assert.equal(loadSecret({ env: undefined, file }), first);
    assert.equal(loadSecret({ env: 'da-ambiente', file }), 'da-ambiente'); // AUTH_SECRET ha la precedenza
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('il limitatore blocca oltre il massimo e si libera a finestra scaduta', () => {
  const allow = createLimiter({ max: 2, windowMs: 1000 });
  assert.equal(allow('ip', 0), true);
  assert.equal(allow('ip', 1), true);
  assert.equal(allow('ip', 2), false);
  assert.equal(allow('altro', 2), true);
  assert.equal(allow('ip', 1001), true);
});
