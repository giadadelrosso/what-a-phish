// Achievement: definiti come dati + una funzione `test` sulle statistiche cumulative.

export const emptyLifetime = () => ({
  roundsPlayed: 0,
  totalAnswered: 0,
  totalCorrect: 0,
  falsePositives: 0,
  fastCorrect: 0,
  bestStreak: 0,
  perfectRounds: 0,
  bestScore: 0,
  scoresSaved: 0,
  bestSurvival: 0, // messaggi superati nella miglior partita a sopravvivenza
});

export const ACHIEVEMENTS = [
  {
    id: 'first_catch',
    icon: '🎣',
    title: 'Primo colpo',
    description: 'Dai la tua prima risposta corretta.',
    test: (s) => s.totalCorrect >= 1,
  },
  {
    id: 'streak_5',
    icon: '🔥',
    title: 'In fiamme',
    description: '5 risposte corrette di fila.',
    test: (s) => s.bestStreak >= 5,
  },
  {
    id: 'quick_eye',
    icon: '👀',
    title: 'Occhio di falco',
    description: '3 risposte corrette in meno di 3 secondi.',
    test: (s) => s.fastCorrect >= 3,
  },
  {
    id: 'elite',
    icon: '💯',
    title: "Cacciatore d'élite",
    description: 'Raggiungi 500 punti in un solo round.',
    test: (s) => s.bestScore >= 500,
  },
  {
    id: 'perfect_round',
    icon: '🏆',
    title: 'Round perfetto',
    description: 'Completa un round senza errori.',
    test: (s) => s.perfectRounds >= 1,
  },
  {
    id: 'paranoid',
    icon: '🕵️',
    title: 'Troppo prudente',
    description: 'Segna 3 messaggi sicuri come phishing: diffidare di tutto non è la soluzione!',
    test: (s) => s.falsePositives >= 3,
  },
  {
    id: 'veteran',
    icon: '🎖️',
    title: 'Veterano',
    description: 'Completa 5 round.',
    test: (s) => s.roundsPlayed >= 5,
  },
  {
    id: 'survivor',
    icon: '❤️‍🔥',
    title: 'Sopravvissuto',
    description: 'Supera 15 messaggi in una partita a sopravvivenza.',
    test: (s) => (s.bestSurvival ?? 0) >= 15,
  },
  {
    id: 'unstoppable',
    icon: '🛡️',
    title: 'Inarrestabile',
    description: 'Supera 30 messaggi in una partita a sopravvivenza.',
    test: (s) => (s.bestSurvival ?? 0) >= 30,
  },
  {
    id: 'hall_of_fame',
    icon: '🌍',
    title: 'In classifica',
    description: 'Salva un punteggio nella classifica globale.',
    test: (s) => s.scoresSaved >= 1,
  },
];

/**
 * Somma alle statistiche cumulative quelle del round in corso.
 * `finished = false` serve solo per l'anteprima durante il round (non si salva);
 * `finished = true` va applicato una volta sola, a round concluso.
 */
export function applyRound(lifetime, round, finished = false) {
  // La sopravvivenza ha statistiche proprie: non conta come "round" né nel punteggio del round classico
  const survival = round.mode === 'survival';
  const perfect = !survival && finished && round.wrong === 0 && round.answered === round.total;
  return {
    ...lifetime,
    totalAnswered: lifetime.totalAnswered + round.answered,
    totalCorrect: lifetime.totalCorrect + round.correct,
    falsePositives: lifetime.falsePositives + round.falsePositives,
    fastCorrect: lifetime.fastCorrect + round.fastCorrect,
    bestStreak: Math.max(lifetime.bestStreak, round.bestStreak),
    bestScore: survival ? lifetime.bestScore : Math.max(lifetime.bestScore, round.score),
    bestSurvival: survival
      ? Math.max(lifetime.bestSurvival ?? 0, round.correct)
      : (lifetime.bestSurvival ?? 0),
    roundsPlayed: lifetime.roundsPlayed + (!survival && finished ? 1 : 0),
    perfectRounds: lifetime.perfectRounds + (perfect ? 1 : 0),
  };
}

/** Achievement che le statistiche soddisfano e che non sono ancora sbloccati. */
export function newlyUnlocked(stats, unlockedIds) {
  return ACHIEVEMENTS.filter((a) => !unlockedIds.includes(a.id) && a.test(stats));
}
