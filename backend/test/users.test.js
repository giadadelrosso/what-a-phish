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

test('le password sono salvate solo come hash e gli utenti sopravvivono a un riavvio', async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'nested', 'users.json');
  try {
    await createUserStore({ file }).create('Anna', 'password-sicura-1');
    const raw = fs.readFileSync(file, 'utf8');
    assert.equal(raw.includes('password-sicura-1'), false);
    assert.match(raw, /scrypt\$/);

    const reloaded = createUserStore({ file });
    assert.deepEqual(await reloaded.verify('anna', 'password-sicura-1'), { username: 'Anna' });
    assert.equal(await reloaded.verify('Anna', 'sbagliata-123'), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('recordScore salva storico, partite e record, e sopravvive a un riavvio', async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'users.json');
  try {
    const users = createUserStore({ file });
    await users.create('Anna', 'password-sicura-1');
    for (let i = 1; i <= 25; i++) users.recordScore('anna', i * 10);
    users.recordScore('Anna', 5);

    const stats = createUserStore({ file }).stats('Anna');
    assert.equal(stats.gamesPlayed, 26);
    assert.equal(stats.bestScore, 250);
    assert.equal(stats.history.length, 20); // solo gli ultimi 20
    assert.equal(stats.history[0].score, 5); // il più recente per primo
    assert.equal(users.recordScore('Nessuno', 10), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('recordScore separa i record per modalità e i vecchi round contano come classici', async () => {
  const users = createUserStore();
  await users.create('Anna', 'password-sicura-1');
  users.recordScore('Anna', 300);
  users.recordScore('Anna', 900, 'survival');
  users.recordScore('Anna', 100, 'survival');
  const stats = users.stats('Anna');
  assert.equal(stats.bestScore, 300);
  assert.equal(stats.bestSurvival, 900);
  assert.deepEqual(stats.history.map((h) => h.mode), ['survival', 'survival', 'classic']);

  const dir = tmpDir();
  const file = path.join(dir, 'users.json');
  try {
    fs.writeFileSync(
      file,
      JSON.stringify([{ username: 'Vecchio', passwordHash: 'x', history: [{ score: 50, at: 'ieri' }] }])
    );
    assert.equal(createUserStore({ file }).stats('Vecchio').history[0].mode, 'classic');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('un utente salvato prima dello storico viene letto con valori di default', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'users.json');
  try {
    fs.writeFileSync(file, JSON.stringify([{ username: 'Vecchio', passwordHash: 'x', createdAt: 'ieri' }]));
    assert.deepEqual(createUserStore({ file }).stats('vecchio'), {
      bestScore: 0,
      bestSurvival: 0,
      gamesPlayed: 0,
      history: [],
    });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('i progressi achievement sopravvivono a un riavvio e un utente vecchio parte da zero', async () => {
  const dir = tmpDir();
  const file = path.join(dir, 'users.json');
  try {
    fs.writeFileSync(file, JSON.stringify([{ username: 'Vecchio', passwordHash: 'x', createdAt: 'ieri' }]));
    const users = createUserStore({ file });
    assert.deepEqual(users.getProgress('vecchio').unlocked, []);
    assert.equal(users.getProgress('vecchio').lifetime.totalCorrect, 0);

    users.saveProgress('Vecchio', { unlocked: ['first_catch'], lifetime: { totalCorrect: 7 } });
    const reloaded = createUserStore({ file }).getProgress('Vecchio');
    assert.deepEqual(reloaded.unlocked, ['first_catch']);
    assert.equal(reloaded.lifetime.totalCorrect, 7);
    assert.equal(users.saveProgress('Nessuno', { unlocked: [], lifetime: {} }), null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('create restituisce null se lo username esiste già (anche con maiuscole diverse)', async () => {
  const users = createUserStore();
  assert.ok(await users.create('Anna', 'password-sicura-1'));
  assert.equal(await users.create('ANNA', 'altra-password-1'), null);
});

test('due registrazioni simultanee dello stesso nome: ne passa una sola', async () => {
  const users = createUserStore();
  const results = await Promise.all([
    users.create('Anna', 'password-sicura-1'),
    users.create('anna', 'password-sicura-2'),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
});

test('un file utenti corrotto non blocca l\'avvio', () => {
  const dir = tmpDir();
  const file = path.join(dir, 'users.json');
  try {
    fs.writeFileSync(file, '{rotto');
    assert.equal(createUserStore({ file }).has('Anna'), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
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
  const forged = Buffer.from(JSON.stringify({ sub: 'CyberMaster', exp: now + TOKEN_TTL_MS })).toString('base64url');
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
