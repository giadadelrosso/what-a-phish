import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  RECENT_GAP,
  createGame,
  drawSurvivalBatch,
  gameReducer,
  needsRefill,
  pickRound,
  pickSurvivalDeck,
  shuffle,
  ROUND_SIZE,
} from './game.js';
import { MESSAGES } from './data/messages.js';

// Generatore pseudo-casuale con seme: rende i test ripetibili
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const baseOf = (c) => c.baseId ?? c.id;
const smallPool = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, isPhishing: i % 2 === 0, text: `m${i}` }));

// Gioca una partita a sopravvivenza rispondendo sempre bene e restituisce gli id dei messaggi nell'ordine di uscita
function playSurvival(pool, answers, rng) {
  let g = createGame(pickSurvivalDeck(pool, rng), 1, 'survival');
  const shown = [];
  for (let i = 0; i < answers; i++) {
    const card = g.cards[g.answered];
    shown.push(baseOf(card));
    const refill = needsRefill(g) ? drawSurvivalBatch(pool, g.cards, rng) : undefined;
    g = gameReducer(g, {
      type: 'answer',
      id: card.id,
      direction: card.isPhishing ? 'left' : 'right',
      elapsedMs: 10_000,
      refill,
    });
  }
  return shown;
}

test('classica: nello stesso round nessuna carta compare due volte (mille round)', () => {
  for (let i = 0; i < 1000; i++) {
    const round = pickRound(MESSAGES, ROUND_SIZE, seeded(i));
    assert.equal(round.length, ROUND_SIZE);
    assert.equal(new Set(round.map((m) => m.id)).size, ROUND_SIZE);
    assert.equal(new Set(round.map((m) => m.text)).size, ROUND_SIZE);
  }
});

test('classica: anche con doppioni nel dataset non si pesca due volte la stessa carta', () => {
  const pool = [...smallPool(30), ...smallPool(30)]; // ogni id compare due volte
  for (let i = 0; i < 200; i++) {
    const round = pickRound(pool, ROUND_SIZE, seeded(i));
    assert.equal(new Set(round.map((m) => m.id)).size, round.length);
  }
});

test('classica: le carte e il loro ordine cambiano da un round all\'altro', () => {
  const rounds = Array.from({ length: 50 }, (_, i) => pickRound(MESSAGES, ROUND_SIZE, seeded(1000 + i)));
  const orders = new Set(rounds.map((r) => r.map((m) => m.id).join(',')));
  assert.equal(orders.size, 50, 'round tutti diversi');
  assert.ok(new Set(rounds.map((r) => r[0].id)).size > 20, 'la prima carta varia molto');
  const used = new Set(rounds.flat().map((m) => m.id));
  assert.ok(used.size > 150, `in 50 round devono uscire molti messaggi diversi, ne sono usciti ${used.size}`);
});

test('classica: con lo stesso seme lo stesso round, con semi diversi round diversi', () => {
  const a = pickRound(MESSAGES, ROUND_SIZE, seeded(7)).map((m) => m.id);
  const b = pickRound(MESSAGES, ROUND_SIZE, seeded(7)).map((m) => m.id);
  const c = pickRound(MESSAGES, ROUND_SIZE, seeded(8)).map((m) => m.id);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, c);
});

test('shuffle: ogni elemento può finire in ogni posizione (nessun ordine fisso)', () => {
  const items = [0, 1, 2, 3, 4];
  const counts = items.map(() => items.map(() => 0));
  const rng = seeded(42);
  for (let i = 0; i < 5000; i++) shuffle(items, rng).forEach((v, pos) => counts[v][pos]++);
  for (const row of counts) for (const n of row) assert.ok(n > 800 && n < 1200, `distribuzione non uniforme: ${n}`);
});

test('sopravvivenza: il primo mazzo contiene tutti i messaggi una volta, in ordine casuale', () => {
  const a = pickSurvivalDeck(MESSAGES, seeded(1)).map((m) => m.id);
  const b = pickSurvivalDeck(MESSAGES, seeded(2)).map((m) => m.id);
  assert.equal(a.length, MESSAGES.length);
  assert.equal(new Set(a).size, MESSAGES.length);
  assert.notDeepEqual(a, b);
  assert.notDeepEqual(a, MESSAGES.map((m) => m.id)); // non è l'ordine del dataset
});

test('sopravvivenza: una carta già uscita ricompare solo dopo che sono uscite tutte le altre', () => {
  const n = MESSAGES.length;
  const shown = playSurvival(MESSAGES, n * 3, seeded(5));
  for (let cycle = 0; cycle < 3; cycle++) {
    const block = shown.slice(cycle * n, (cycle + 1) * n);
    assert.equal(new Set(block).size, n, `il mazzo ${cycle + 1} non contiene ogni carta esattamente una volta`);
  }
});

test('sopravvivenza: al confine tra due mazzi la stessa carta non ricompare subito', () => {
  const n = MESSAGES.length;
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    const shown = playSurvival(MESSAGES, n * 2, seeded(seed));
    const tail = new Set(shown.slice(n - RECENT_GAP, n));
    const head = shown.slice(n, n + RECENT_GAP);
    assert.ok(head.every((id) => !tail.has(id)), `ripetizione ravvicinata con il seme ${seed}`);
  }
});

test('sopravvivenza: ogni mazzo successivo ha un ordine diverso', () => {
  const n = MESSAGES.length;
  const shown = playSurvival(MESSAGES, n * 2, seeded(9));
  assert.notDeepEqual(shown.slice(0, n), shown.slice(n, 2 * n));
});

test('sopravvivenza: funziona anche con pochi messaggi (nessuna ripetizione immediata)', () => {
  for (const size of [2, 3, 5, 12]) {
    const pool = smallPool(size);
    const shown = playSurvival(pool, size * 5, seeded(size));
    for (let cycle = 0; cycle < 5; cycle++) {
      assert.equal(new Set(shown.slice(cycle * size, (cycle + 1) * size)).size, size, `pool ${size}, mazzo ${cycle}`);
    }
    for (let i = 1; i < shown.length; i++) assert.notEqual(shown[i], shown[i - 1], `ripetizione immediata, pool ${size}`);
  }
});

test('sopravvivenza: il nuovo mazzo è una permutazione di tutti i messaggi', () => {
  const batch = drawSurvivalBatch(MESSAGES, pickSurvivalDeck(MESSAGES, seeded(3)), seeded(4));
  assert.equal(batch.length, MESSAGES.length);
  assert.deepEqual(batch.map((m) => m.id).sort((x, y) => x - y), MESSAGES.map((m) => m.id).sort((x, y) => x - y));
});
