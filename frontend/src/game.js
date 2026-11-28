// Logica di gioco pura (niente React): facile da testare con `npm test`.

export const ROUND_SIZE = 10;
export const POINTS_PER_CORRECT = 50;
export const STREAK_BONUS = 10; // +10 per ogni risposta corretta consecutiva...
export const MAX_STREAK_BONUS_STEPS = 5; // ...fino a +50
export const FAST_ANSWER_MS = 3000;

// Modalità sopravvivenza: si gioca finché ci sono vite, senza un numero fisso di carte
export const SURVIVAL_LIVES = 3;
export const REFILL_THRESHOLD = 5; // sotto queste carte rimaste se ne aggiungono altre

/** Punti per una risposta corretta, dato il valore della serie DOPO la risposta (1, 2, 3...). */
export function pointsForStreak(streak) {
  const steps = Math.min(Math.max(streak - 1, 0), MAX_STREAK_BONUS_STEPS);
  return POINTS_PER_CORRECT + steps * STREAK_BONUS;
}

/** Massimo teorico di un round (10 carte -> 850). Il backend rifiuta punteggi > 1000. */
export function maxRoundScore(size = ROUND_SIZE) {
  let total = 0;
  for (let streak = 1; streak <= size; streak++) total += pointsForStreak(streak);
  return total;
}

export function shuffle(items, rng = Math.random) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Pesca un round bilanciato (metà phishing, metà sicuri) in ordine casuale. */
export function pickRound(pool, size = ROUND_SIZE, rng = Math.random) {
  const phishingCount = Math.ceil(size / 2);
  const phishing = shuffle(pool.filter((m) => m.isPhishing), rng).slice(0, phishingCount);
  const safe = shuffle(pool.filter((m) => !m.isPhishing), rng).slice(0, size - phishingCount);
  return shuffle([...phishing, ...safe], rng);
}

/** Un round classico finisce con le carte, una partita a sopravvivenza quando si esauriscono le vite. */
export function isOver(state) {
  return state.mode === 'survival' ? state.lives <= 0 : state.answered >= state.total;
}

/**
 * Altre carte per la sopravvivenza: copie con id nuovo (`baseId` è l'id del messaggio originale).
 * Se la prima uguale all'ultima carta in gioco, la si sposta in fondo per non ripetere subito lo stesso messaggio.
 */
function refillCards(existing, refill) {
  const last = existing[existing.length - 1];
  const lastBase = last?.baseId ?? last?.id;
  const batch =
    refill.length > 1 && refill[0].id === lastBase ? [...refill.slice(1), refill[0]] : refill;
  return batch.map((m, i) => ({ ...m, baseId: m.id, id: `${m.id}~${existing.length + i}` }));
}

export function createGame(cards, roundId = 1, mode = 'classic') {
  const survival = mode === 'survival';
  return {
    roundId,
    mode, // 'classic' | 'survival'
    cards, // in ordine di gioco: cards[answered] è la carta corrente
    total: survival ? Infinity : cards.length,
    lives: survival ? SURVIVAL_LIVES : null,
    maxLives: survival ? SURVIVAL_LIVES : null,
    answered: 0,
    goneIds: [], // carte la cui animazione di uscita è terminata
    score: 0,
    streak: 0,
    bestStreak: 0,
    correct: 0,
    wrong: 0,
    falsePositives: 0, // messaggio sicuro scambiato per phishing
    falseNegatives: 0, // phishing scambiato per messaggio sicuro
    fastCorrect: 0,
    awaitingAck: false, // dopo un errore si deve leggere il feedback prima di proseguire
    last: null,
  };
}

/**
 * Convenzione di swipe: sinistra = phishing, destra = sicuro.
 * Azioni: answer { id, direction, elapsedMs, refill? } | ack | gone { id } | restart { cards, mode? }
 * In sopravvivenza `refill` è un nuovo mazzo di messaggi, usato solo quando le carte stanno per finire.
 */
export function gameReducer(state, action) {
  switch (action.type) {
    case 'answer': {
      const message = state.cards[state.answered];
      if (!message || message.id !== action.id || state.awaitingAck || isOver(state)) return state;
      if (action.direction !== 'left' && action.direction !== 'right') return state;

      const guessedPhishing = action.direction === 'left';
      const correct = guessedPhishing === message.isPhishing;
      const streak = correct ? state.streak + 1 : 0;
      const points = correct ? pointsForStreak(streak) : 0;

      const survival = state.mode === 'survival';
      const lifeLost = survival && !correct; // le vite non si recuperano in nessun caso
      const answered = state.answered + 1;
      const cards =
        survival && action.refill && state.cards.length - answered < REFILL_THRESHOLD
          ? [...state.cards, ...refillCards(state.cards, action.refill)]
          : state.cards;

      return {
        ...state,
        cards,
        lives: survival ? state.lives - (lifeLost ? 1 : 0) : state.lives,
        answered,
        score: state.score + points,
        streak,
        bestStreak: Math.max(state.bestStreak, streak),
        correct: state.correct + (correct ? 1 : 0),
        wrong: state.wrong + (correct ? 0 : 1),
        falsePositives: state.falsePositives + (!correct && !message.isPhishing ? 1 : 0),
        falseNegatives: state.falseNegatives + (!correct && message.isPhishing ? 1 : 0),
        fastCorrect: state.fastCorrect + (correct && action.elapsedMs < FAST_ANSWER_MS ? 1 : 0),
        awaitingAck: !correct,
        last: { message, correct, points },
      };
    }
    case 'ack':
      return { ...state, awaitingAck: false, last: null };
    case 'gone':
      return state.goneIds.includes(action.id)
        ? state
        : { ...state, goneIds: [...state.goneIds, action.id] };
    case 'restart':
      return createGame(action.cards, state.roundId + 1, action.mode ?? state.mode);
    default:
      return state;
  }
}
