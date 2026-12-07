import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame,
  gameReducer,
  isOver,
  pickRound,
  SURVIVAL_LIVES,
  REFILL_THRESHOLD,
} from './game.js';
import { ACHIEVEMENTS, applyRound, emptyLifetime, newlyUnlocked } from './achievements.js';
import { MESSAGES } from './data/messages.js';

const right = (m) => (m.isPhishing ? 'left' : 'right');
const wrong = (m) => (m.isPhishing ? 'right' : 'left');
const deck = () => pickRound(MESSAGES, MESSAGES.length);
const survivalGame = () => createGame(deck(), 1, 'survival');

// Risponde alla carta corrente; dopo un errore conferma il feedback
function answer(state, directionFor, { refill = deck(), elapsedMs = 10_000 } = {}) {
  const card = state.cards[state.answered];
  let s = gameReducer(state, { type: 'answer', id: card.id, direction: directionFor(card), elapsedMs, refill });
  if (s.awaitingAck) s = gameReducer(s, { type: 'ack' });
  return s;
}

test('sopravvivenza: parte con 3 vite, senza limite di carte', () => {
  const g = survivalGame();
  assert.equal(g.mode, 'survival');
  assert.equal(g.lives, SURVIVAL_LIVES);
  assert.equal(g.total, Infinity);
  assert.equal(isOver(g), false);
});

test('la modalità classica non ha vite e finisce con le carte', () => {
  let g = createGame(pickRound(MESSAGES));
  assert.equal(g.mode, 'classic');
  assert.equal(g.lives, null);
  while (!isOver(g)) g = answer(g, wrong);
  assert.equal(g.answered, g.total);
  assert.equal(g.lives, null);
});

test('ogni errore toglie una vita e azzera la serie; alla terza la partita finisce', () => {
  let g = survivalGame();
  g = answer(g, right);
  assert.equal(g.streak, 1);
  g = answer(g, wrong);
  assert.equal(g.lives, 2);
  assert.equal(g.streak, 0);
  g = answer(g, wrong);
  g = answer(g, wrong);
  assert.equal(g.lives, 0);
  assert.equal(isOver(g), true);
});

test('a partita finita le risposte vengono ignorate', () => {
  let g = survivalGame();
  while (!isOver(g)) g = answer(g, wrong);
  const card = g.cards[g.answered];
  const after = gameReducer(g, { type: 'answer', id: card.id, direction: right(card), elapsedMs: 0 });
  assert.equal(after, g);
});

test('le vite non si recuperano mai, nemmeno con lunghe serie di risposte corrette', () => {
  let g = survivalGame();
  g = answer(g, wrong); // 2 vite
  for (let i = 0; i < 30; i++) g = answer(g, right);
  assert.equal(g.streak, 30);
  assert.equal(g.lives, 2);
  g = answer(g, wrong);
  assert.equal(g.lives, 1);
  for (let i = 0; i < 12; i++) g = answer(g, right);
  assert.equal(g.lives, 1);
  assert.equal(g.last.lifeGained, undefined);
});

test('persa l\'ultima vita la partita è finita e non si riprende', () => {
  let g = survivalGame();
  for (let i = 0; i < SURVIVAL_LIVES; i++) g = answer(g, wrong);
  assert.equal(g.lives, 0);
  assert.equal(isOver(g), true);
  const card = g.cards[g.answered];
  assert.equal(gameReducer(g, { type: 'answer', id: card.id, direction: right(card), elapsedMs: 0 }), g);
  assert.equal(g.lives, 0);
});

test('il punteggio non ha tetto: la serie continua a dare il bonus massimo', () => {
  let g = survivalGame();
  for (let i = 0; i < 40; i++) g = answer(g, right);
  assert.equal(g.correct, 40);
  assert.equal(g.lives, 3); // le vite restano quelle iniziali
  assert.ok(g.score > 1000);
});

test('quando le carte stanno per finire se ne aggiungono altre, con id univoci e senza ripetere subito', () => {
  let g = survivalGame();
  const initial = g.cards.length;
  for (let i = 0; i < initial - REFILL_THRESHOLD + 1; i++) g = answer(g, right);
  assert.ok(g.cards.length > initial);
  const ids = g.cards.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length);
  for (let i = 1; i < g.cards.length; i++) {
    const base = (c) => c.baseId ?? c.id;
    assert.notEqual(base(g.cards[i]), base(g.cards[i - 1]), `ripetuta di fila alla posizione ${i}`);
  }
  // la carta corrente è sempre rispondibile
  assert.ok(g.cards[g.answered]);
});

test('senza refill (o in modalità classica) le carte non crescono', () => {
  let g = survivalGame();
  const initial = g.cards.length;
  const card = g.cards[0];
  g = gameReducer(g, { type: 'answer', id: card.id, direction: right(card), elapsedMs: 0 });
  assert.equal(g.cards.length, initial);
});

test('restart può cambiare modalità e riparte pulito', () => {
  let g = survivalGame();
  g = answer(g, wrong);
  const classic = gameReducer(g, { type: 'restart', mode: 'classic', cards: pickRound(MESSAGES) });
  assert.equal(classic.mode, 'classic');
  assert.equal(classic.lives, null);
  assert.equal(classic.roundId, g.roundId + 1);
  const back = gameReducer(classic, { type: 'restart', cards: deck(), mode: 'survival' });
  assert.equal(back.lives, SURVIVAL_LIVES);
  // senza `mode` si resta nella modalità corrente
  assert.equal(gameReducer(back, { type: 'restart', cards: deck() }).mode, 'survival');
});

test('achievement: la sopravvivenza ha statistiche proprie e non altera quelle del round classico', () => {
  let g = survivalGame();
  for (let i = 0; i < 15; i++) g = answer(g, right);
  const preview = applyRound(emptyLifetime(), g, false);
  assert.equal(preview.bestSurvival, 15);
  assert.equal(preview.bestScore, 0); // il punteggio di sopravvivenza non vale per "Cacciatore d'élite"
  assert.ok(newlyUnlocked(preview, []).some((a) => a.id === 'survivor'));
  assert.ok(!newlyUnlocked(preview, []).some((a) => a.id === 'elite'));

  while (!isOver(g)) g = answer(g, wrong);
  const done = applyRound(emptyLifetime(), g, true);
  assert.equal(done.roundsPlayed, 0); // non è un round classico
  assert.equal(done.perfectRounds, 0);
  assert.equal(done.bestSurvival, 15);
});

test('achievement di sopravvivenza: soglie 15 e 30, id univoci, statistiche vecchie senza il campo', () => {
  const unlockedAt = (n) => newlyUnlocked({ ...emptyLifetime(), bestSurvival: n }, []).map((a) => a.id);
  assert.ok(!unlockedAt(14).includes('survivor'));
  assert.ok(unlockedAt(15).includes('survivor'));
  assert.ok(!unlockedAt(29).includes('unstoppable'));
  assert.ok(unlockedAt(30).includes('unstoppable'));
  const { bestSurvival, ...old } = emptyLifetime();
  assert.doesNotThrow(() => newlyUnlocked(old, []));
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
});

test('restart (usato all\'uscita dall\'account) azzera punti, serie, messaggi e ultimo feedback', () => {
  for (const mode of ['classic', 'survival']) {
    let g = createGame(mode === 'survival' ? deck() : pickRound(MESSAGES), 1, mode);
    g = answer(g, right);
    g = answer(g, right);
    g = answer(g, wrong); // lascia un feedback da leggere
    assert.ok(g.score > 0 && g.answered === 3);
    g = gameReducer({ ...g, awaitingAck: true }, {
      type: 'restart',
      mode,
      cards: mode === 'survival' ? deck() : pickRound(MESSAGES),
    });
    assert.equal(g.score, 0);
    assert.equal(g.streak, 0);
    assert.equal(g.answered, 0);
    assert.equal(g.last, null);
    assert.equal(g.awaitingAck, false);
    assert.deepEqual(g.goneIds, []);
    assert.equal(g.lives, mode === 'survival' ? SURVIVAL_LIVES : null);
  }
});
