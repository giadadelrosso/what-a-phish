import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACHIEVEMENTS, applyRound, emptyLifetime, newlyUnlocked } from './achievements.js';
import { createGame, gameReducer, pickRound, ROUND_SIZE } from './game.js';
import { MESSAGES } from './data/messages.js';

const ids = (list) => list.map((a) => a.id);

function playRound(directionFor, elapsedMs = 10_000) {
  let s = createGame(pickRound(MESSAGES));
  while (s.answered < s.total) {
    const card = s.cards[s.answered];
    s = gameReducer(s, { type: 'answer', id: card.id, direction: directionFor(card), elapsedMs });
    if (s.awaitingAck) s = gameReducer(s, { type: 'ack' });
  }
  return s;
}
const perfect = (m) => (m.isPhishing ? 'left' : 'right');
const allWrong = (m) => (m.isPhishing ? 'right' : 'left');

test('achievement: id univoci e nessuno sbloccato a statistiche vuote', () => {
  assert.equal(new Set(ids(ACHIEVEMENTS)).size, ACHIEVEMENTS.length);
  assert.deepEqual(newlyUnlocked(emptyLifetime(), []), []);
});

test('un round perfetto veloce sblocca i badge di punteggio, serie e precisione', () => {
  const round = playRound(perfect, 1000);
  const stats = applyRound(emptyLifetime(), round, true);
  const unlocked = ids(newlyUnlocked(stats, []));
  for (const id of ['first_catch', 'streak_5', 'quick_eye', 'elite', 'perfect_round']) {
    assert.ok(unlocked.includes(id), `manca ${id}`);
  }
  assert.ok(!unlocked.includes('paranoid'));
  assert.ok(!unlocked.includes('veteran')); // serve più di un round
});

test('un round tutto sbagliato non dà "perfetto" ma conta i falsi positivi', () => {
  const round = playRound(allWrong);
  const stats = applyRound(emptyLifetime(), round, true);
  assert.equal(stats.perfectRounds, 0);
  assert.equal(stats.roundsPlayed, 1);
  assert.equal(stats.falsePositives, ROUND_SIZE / 2); // metà del round sono messaggi sicuri
  assert.ok(ids(newlyUnlocked(stats, [])).includes('paranoid'));
});

test('l\'anteprima durante il round non incrementa i round giocati', () => {
  const round = playRound(perfect);
  const preview = applyRound(emptyLifetime(), round, false);
  assert.equal(preview.roundsPlayed, 0);
  assert.equal(preview.perfectRounds, 0);
});

test('i badge già sbloccati non vengono riproposti', () => {
  const stats = { ...emptyLifetime(), totalCorrect: 3 };
  assert.deepEqual(ids(newlyUnlocked(stats, ['first_catch'])), []);
  assert.deepEqual(ids(newlyUnlocked(stats, [])), ['first_catch']);
});

test('veterano al quinto round, "in classifica" dopo il primo salvataggio', () => {
  let stats = emptyLifetime();
  for (let i = 0; i < 5; i++) stats = applyRound(stats, playRound(perfect), true);
  assert.ok(ids(newlyUnlocked(stats, [])).includes('veteran'));
  assert.ok(!ids(newlyUnlocked(stats, [])).includes('hall_of_fame'));
  stats = { ...stats, scoresSaved: 1 };
  assert.ok(ids(newlyUnlocked(stats, [])).includes('hall_of_fame'));
});
