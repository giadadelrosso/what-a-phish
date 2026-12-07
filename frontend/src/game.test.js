import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame,
  gameReducer,
  pickRound,
  pointsForStreak,
  maxRoundScore,
  ROUND_SIZE,
  FAST_ANSWER_MS,
} from './game.js';
import { MESSAGES } from './data/messages.js';

const correctDirection = (m) => (m.isPhishing ? 'left' : 'right');
const wrongDirection = (m) => (m.isPhishing ? 'right' : 'left');

function play(state, directionFor, elapsedMs = 10_000) {
  let s = state;
  while (s.answered < s.total) {
    const card = s.cards[s.answered];
    s = gameReducer(s, { type: 'answer', id: card.id, direction: directionFor(card), elapsedMs });
    if (s.awaitingAck) s = gameReducer(s, { type: 'ack' });
  }
  return s;
}

test('dataset: id univoci, almeno 5 phishing e 5 sicuri, tutti con indizi', () => {
  const ids = new Set(MESSAGES.map((m) => m.id));
  assert.equal(ids.size, MESSAGES.length);
  assert.ok(MESSAGES.filter((m) => m.isPhishing).length >= ROUND_SIZE / 2);
  assert.ok(MESSAGES.filter((m) => !m.isPhishing).length >= ROUND_SIZE / 2);
  for (const m of MESSAGES) {
    assert.ok(m.text && m.channel && m.sender && m.explanation, `campi mancanti in #${m.id}`);
    assert.ok(Array.isArray(m.clues) && m.clues.length >= 2, `indizi mancanti in #${m.id}`);
  }
});

test('dataset: almeno 200 messaggi, bilanciati e senza testi duplicati', () => {
  const phishing = MESSAGES.filter((m) => m.isPhishing).length;
  assert.ok(MESSAGES.length >= 200, `servono almeno 200 messaggi, ce ne sono ${MESSAGES.length}`);
  assert.ok(phishing >= 100 && MESSAGES.length - phishing >= 100, 'servono almeno 100 phishing e 100 sicuri');
  const texts = MESSAGES.map((m) => m.text);
  assert.equal(new Set(texts).size, texts.length, 'ci sono messaggi con lo stesso testo');
});

test('punti: 50 base, +10 per ogni risposta di fila, tetto a 100', () => {
  assert.deepEqual([1, 2, 3, 6, 7, 50].map(pointsForStreak), [50, 60, 70, 100, 100, 100]);
});

test('il massimo teorico di un round da 10 carte è 850 (il backend accetta fino a 1000)', () => {
  assert.equal(maxRoundScore(10), 850);
});

test('pickRound: round bilanciato, senza duplicati', () => {
  for (let i = 0; i < 20; i++) {
    const round = pickRound(MESSAGES);
    assert.equal(round.length, ROUND_SIZE);
    assert.equal(new Set(round.map((m) => m.id)).size, ROUND_SIZE);
    assert.equal(round.filter((m) => m.isPhishing).length, ROUND_SIZE / 2);
  }
});

test('swipe a sinistra = phishing: risposta giusta su un phishing dà punti', () => {
  const phishing = MESSAGES.find((m) => m.isPhishing);
  let s = createGame([phishing]);
  s = gameReducer(s, { type: 'answer', id: phishing.id, direction: 'left', elapsedMs: 1000 });
  assert.equal(s.score, 50);
  assert.equal(s.correct, 1);
  assert.equal(s.awaitingAck, false);
  assert.equal(s.last.correct, true);
  assert.equal(s.fastCorrect, 1);
});

test('phishing scambiato per sicuro: 0 punti, serie azzerata, serve conferma', () => {
  const [a, b] = [MESSAGES.find((m) => m.isPhishing), MESSAGES.filter((m) => m.isPhishing)[1]];
  let s = createGame([a, b]);
  s = gameReducer(s, { type: 'answer', id: a.id, direction: 'left' });
  s = gameReducer(s, { type: 'answer', id: b.id, direction: 'right' });
  assert.equal(s.score, 50);
  assert.equal(s.streak, 0);
  assert.equal(s.bestStreak, 1);
  assert.equal(s.falseNegatives, 1);
  assert.equal(s.awaitingAck, true);
  assert.equal(s.last.correct, false);
});

test('messaggio sicuro segnato come phishing conta come falso positivo', () => {
  const safe = MESSAGES.find((m) => !m.isPhishing);
  const s = gameReducer(createGame([safe]), { type: 'answer', id: safe.id, direction: 'left' });
  assert.equal(s.falsePositives, 1);
  assert.equal(s.falseNegatives, 0);
});

test('mentre si attende la conferma le risposte sono ignorate; ack sblocca', () => {
  const [a, b] = MESSAGES.filter((m) => m.isPhishing);
  let s = createGame([a, b]);
  s = gameReducer(s, { type: 'answer', id: a.id, direction: 'right' }); // errore
  const blocked = gameReducer(s, { type: 'answer', id: b.id, direction: 'left' });
  assert.equal(blocked, s);
  s = gameReducer(s, { type: 'ack' });
  assert.equal(s.awaitingAck, false);
  assert.equal(s.last, null);
  s = gameReducer(s, { type: 'answer', id: b.id, direction: 'left' });
  assert.equal(s.answered, 2);
});

test('una risposta su una carta che non è quella corrente viene ignorata', () => {
  const [a, b] = MESSAGES;
  const s = createGame([a, b]);
  assert.equal(gameReducer(s, { type: 'answer', id: b.id, direction: 'left' }), s);
  assert.equal(gameReducer(s, { type: 'answer', id: a.id, direction: 'up' }), s);
});

test('round perfetto = massimo teorico, nessun errore', () => {
  const s = play(createGame(pickRound(MESSAGES)), correctDirection);
  assert.equal(s.score, maxRoundScore());
  assert.equal(s.wrong, 0);
  assert.equal(s.bestStreak, ROUND_SIZE);
});

test('round tutto sbagliato = 0 punti', () => {
  const s = play(createGame(pickRound(MESSAGES)), wrongDirection);
  assert.equal(s.score, 0);
  assert.equal(s.wrong, ROUND_SIZE);
});

test('le risposte lente non contano come veloci', () => {
  const s = play(createGame(pickRound(MESSAGES)), correctDirection, FAST_ANSWER_MS + 1);
  assert.equal(s.fastCorrect, 0);
});

test('gone non duplica gli id; restart cambia roundId e azzera tutto', () => {
  let s = createGame(pickRound(MESSAGES));
  const id = s.cards[0].id;
  s = gameReducer(gameReducer(s, { type: 'gone', id }), { type: 'gone', id });
  assert.deepEqual(s.goneIds, [id]);
  s = play(s, correctDirection);
  const next = gameReducer(s, { type: 'restart', cards: pickRound(MESSAGES) });
  assert.equal(next.roundId, s.roundId + 1);
  assert.equal(next.score, 0);
  assert.equal(next.answered, 0);
});
