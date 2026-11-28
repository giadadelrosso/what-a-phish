import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { MESSAGES } from './data/messages.js';
import { createGame, gameReducer, isOver, pickRound } from './game.js';
import { applyRound, emptyLifetime, newlyUnlocked } from './achievements.js';
import { clearLegacyProgress } from './storage.js';
import {
  getLeaderboard,
  getMe,
  hasToken,
  isUnauthorized,
  saveProgress,
  setToken,
  submitScore,
} from './api.js';
import DeckCard from './components/DeckCard.jsx';
import Feedback from './components/Feedback.jsx';
import Summary from './components/Summary.jsx';
import Leaderboard from './components/Leaderboard.jsx';
import AuthDialog from './components/AuthDialog.jsx';
import MyScores from './components/MyScores.jsx';
import AchievementsPanel from './components/AchievementsPanel.jsx';
import Toasts from './components/Toasts.jsx';
import './App.css';

// Classica: 10 carte bilanciate. Sopravvivenza: tutto il mazzo, poi si rimescola quando sta per finire.
const startingCards = (mode) =>
  mode === 'survival' ? pickRound(MESSAGES, MESSAGES.length) : pickRound(MESSAGES);
const newGame = () => createGame(startingCards('classic'));
const emptyProgress = () => ({ unlocked: [], lifetime: emptyLifetime() });
// Dati ricevuti dal server -> forma usata dall'app (con tutti i contatori presenti)
const fromServer = (p) => ({
  unlocked: Array.isArray(p?.unlocked) ? p.unlocked : [],
  lifetime: { ...emptyLifetime(), ...p?.lifetime },
});

export default function App() {
  const [game, dispatch] = useReducer(gameReducer, undefined, newGame);
  const [progress, setProgress] = useState(emptyProgress); // achievement: appartengono all'account
  const [toasts, setToasts] = useState([]);
  const [board, setBoard] = useState({ status: 'loading', entries: [], mode: 'classic' });
  const [dragHint, setDragHint] = useState(null); // 'left' | 'right' mentre si trascina oltre la soglia
  const [user, setUser] = useState(null); // { username, best } oppure null se non ha fatto l'accesso
  const [authOpen, setAuthOpen] = useState(false);

  const progressRef = useRef(progress); // ultima versione, leggibile dagli effect senza dipendenze
  const ownerRef = useRef(null); // account di cui i progressi sono già stati caricati: solo allora si salvano
  const countedRound = useRef(null);
  const shownAt = useRef(performance.now());
  const cardRefs = useRef({});

  const survival = game.mode === 'survival';
  const modeRef = useRef(game.mode); // letta da callback stabili (vedi handleAnswer)
  modeRef.current = game.mode;

  const current = game.cards[game.answered]; // undefined a round finito
  const finished = isOver(game);
  const locked = !current || finished || game.awaitingAck;
  // Le carte restano in pila finché non hanno finito l'animazione di uscita.
  // In sopravvivenza il mazzo è lungo: se ne mostrano solo le prime.
  const remaining = game.cards.filter((m) => !game.goneIds.includes(m.id));
  const deck = survival ? remaining.slice(0, 4) : remaining;
  const showSummary = finished && !game.awaitingAck && (survival || remaining.length === 0);

  // ── Callback delle carte (stabili: vedi nota in DeckCard) ────────────────
  const registerCard = useCallback((id, api) => {
    cardRefs.current[id] = api;
  }, []);

  const handleAnswer = useCallback((id, direction) => {
    setDragHint(null);
    dispatch({
      type: 'answer',
      id,
      direction,
      elapsedMs: performance.now() - shownAt.current,
      // in sopravvivenza serve un nuovo mazzo per quando le carte stanno per finire
      refill: modeRef.current === 'survival' ? startingCards('survival') : undefined,
    });
  }, []);

  const handleGone = useCallback((id) => dispatch({ type: 'gone', id }), []);

  // ── Account e progressi ──────────────────────────────────────────────────
  const applyProgress = useCallback((next) => {
    progressRef.current = next;
    setProgress(next);
  }, []);

  // Uscendo si azzerano anche gli achievement mostrati: appartengono all'account, non al browser
  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    ownerRef.current = null;
    applyProgress(emptyProgress());
  }, [applyProgress]);

  // ── Progressi e achievement ──────────────────────────────────────────────
  // Senza accesso gli achievement valgono solo per la sessione in corso e non si salvano da nessuna parte.
  const commit = useCallback(
    (lifetime, stats) => {
      const prev = progressRef.current;
      const fresh = newlyUnlocked(stats, prev.unlocked);
      const next = {
        lifetime,
        unlocked: [...prev.unlocked, ...fresh.map((a) => a.id)],
      };
      applyProgress(next);
      // Si invia solo quando qualcosa è cambiato (non a ogni risposta del round)
      if (ownerRef.current && (fresh.length || lifetime !== prev.lifetime)) {
        saveProgress(next).catch((err) => {
          if (isUnauthorized(err)) logout(); // altri errori: il prossimo salvataggio riprova
        });
      }
      if (fresh.length) setToasts((t) => [...t, ...fresh]);
    },
    [applyProgress, logout]
  );

  // Dopo ogni risposta: controlla gli achievement sul round in corso; a round finito
  // consolida le statistiche (una sola volta per round).
  useEffect(() => {
    if (game.answered === 0) return;
    const prev = progressRef.current;
    if (isOver(game)) {
      if (countedRound.current === game.roundId) return;
      countedRound.current = game.roundId;
      const lifetime = applyRound(prev.lifetime, game, true);
      commit(lifetime, lifetime);
    } else {
      commit(prev.lifetime, applyRound(prev.lifetime, game, false));
    }
  }, [game.answered, game.roundId]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Classifica globale ───────────────────────────────────────────────────
  // Ogni modalità ha la sua classifica; `mode` serve a ignorare risposte arrivate in ritardo
  const refreshBoard = useCallback(async (mode) => {
    try {
      setBoard({ status: 'ok', entries: await getLeaderboard(mode), mode });
    } catch {
      setBoard({ status: 'error', entries: [], mode });
    }
  }, []);

  useEffect(() => {
    refreshBoard(game.mode);
  }, [refreshBoard, game.mode]);

  // Dati dell'utente dal server. Token scaduto o non valido -> si esce.
  // Con `loadProgress` carica anche gli achievement dell'account (all'avvio e dopo l'accesso).
  const refreshUser = useCallback(
    async ({ loadProgress = false } = {}) => {
      try {
        const me = await getMe();
        setUser(me);
        if (loadProgress) {
          applyProgress(fromServer(me.progress));
          ownerRef.current = me.username;
        }
      } catch (err) {
        if (isUnauthorized(err)) logout();
      }
    },
    [applyProgress, logout]
  );

  // Al caricamento: elimina i vecchi dati locali e, se c'è un token salvato, ripristina la sessione
  useEffect(() => {
    clearLegacyProgress();
    if (hasToken()) refreshUser({ loadProgress: true });
  }, [refreshUser]);

  const handleAuth = async (session) => {
    const { username } = session.user;
    setToken(session.token);
    setUser({ username, best: null, gamesPlayed: 0, history: [] });
    setAuthOpen(false);
    try {
      // Gli achievement sbloccati giocando prima di accedere passano all'account (il server li unisce)
      const saved = await saveProgress(progressRef.current);
      applyProgress(fromServer(saved.progress));
      ownerRef.current = username;
    } catch {
      /* non salvati: li ricarica refreshUser se serve */
    }
    refreshUser({ loadProgress: ownerRef.current !== username });
  };

  const handleSave = async () => {
    try {
      await submitScore(game.score, game.mode); // se fallisce, Summary mostra l'errore
    } catch (err) {
      if (isUnauthorized(err)) logout(); // sessione scaduta: Summary torna a proporre l'accesso
      throw err;
    }
    const prev = progressRef.current;
    const lifetime = { ...prev.lifetime, scoresSaved: prev.lifetime.scoresSaved + 1 };
    commit(lifetime, lifetime);
    await Promise.all([refreshBoard(game.mode), refreshUser()]);
  };

  // ── Input: pulsanti e tastiera (il gesto è gestito da DeckCard) ──────────
  // Il tempo di risposta riparte quando la carta diventa di nuovo giocabile
  useEffect(() => {
    shownAt.current = performance.now();
  }, [current?.id, game.awaitingAck]);

  const swipeCurrent = useCallback(
    (direction) => {
      if (locked) return;
      // swipe() da ref ignora preventSwipe: il blocco va fatto qui
      cardRefs.current[current.id]?.swipe(direction);
    },
    [locked, current]
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      if (document.querySelector('dialog[open]')) return; // finestra di accesso aperta
      if (e.key === 'ArrowLeft') swipeCurrent('left');
      if (e.key === 'ArrowRight') swipeCurrent('right');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [swipeCurrent]);

  // Rete di sicurezza: se l'ultima animazione non termina (es. scheda in background)
  // il riepilogo non comparirebbe mai
  useEffect(() => {
    if (!finished) return undefined;
    const timer = setTimeout(
      () => game.cards.forEach((c) => dispatch({ type: 'gone', id: c.id })),
      3000
    );
    return () => clearTimeout(timer);
  }, [finished]); // eslint-disable-line react-hooks/exhaustive-deps

  const startGame = (mode) => {
    setDragHint(null);
    dispatch({ type: 'restart', mode, cards: startingCards(mode) });
  };

  const restart = () => startGame(game.mode);

  const switchMode = (mode) => {
    if (mode === game.mode) return;
    const inProgress = game.answered > 0 && !finished;
    if (inProgress && !window.confirm('Cambiando modalità la partita in corso va persa. Continuare?')) {
      return;
    }
    startGame(mode);
  };

  const hintClass = dragHint === 'left' || dragHint === 'right' ? ` hint-${dragHint}` : '';

  return (
    <div className="app">
      <header className="topbar">
        <div>
          <h1>🎣 What a Phish</h1>
          <p className="tagline">Phishing o messaggio sicuro? Scorri e scoprilo.</p>
        </div>
        <div className="topbar-side">
          <div className="account">
            {user ? (
              <>
                <span>
                  Ciao, <strong>{user.username}</strong>
                </span>
                <button className="btn btn-small" onClick={logout}>
                  Esci
                </button>
              </>
            ) : (
              <button className="btn btn-small btn-primary" onClick={() => setAuthOpen(true)}>
                Accedi
              </button>
            )}
          </div>
          <dl className="stats">
            <div>
              <dt>Punti</dt>
              <dd>{game.score}</dd>
            </div>
            <div>
              <dt>Serie</dt>
              <dd>{game.streak > 0 ? `🔥 ${game.streak}` : '–'}</dd>
            </div>
            <div>
              {survival ? (
                <>
                  <dt>Vite</dt>
                  <dd aria-label={`${game.lives} vite su ${game.maxLives}`}>
                    {'❤️'.repeat(Math.max(game.lives, 0))}
                    {'🖤'.repeat(game.maxLives - Math.max(game.lives, 0))}
                  </dd>
                </>
              ) : (
                <>
                  <dt>Messaggio</dt>
                  <dd>
                    {Math.min(game.answered + 1, game.total)}/{game.total}
                  </dd>
                </>
              )}
            </div>
          </dl>
        </div>
      </header>

      <main className="layout">
        <section className="play" aria-label="Partita">
          <div className="mode-switch" role="group" aria-label="Modalità di gioco">
            <button type="button" aria-pressed={!survival} onClick={() => switchMode('classic')}>
              Classica
            </button>
            <button type="button" aria-pressed={survival} onClick={() => switchMode('survival')}>
              ❤️ Sopravvivenza
            </button>
          </div>
          {showSummary ? (
            <Summary
              game={game}
              user={user}
              onSave={handleSave}
              onLogin={() => setAuthOpen(true)}
              onRestart={restart}
            />
          ) : (
            <>
              <div className={`deck${hintClass}`}>
                {/* l'ultimo elemento del DOM sta in cima alla pila: la carta corrente va per ultima */}
                {[...deck].reverse().map((msg) => (
                  <DeckCard
                    key={msg.id}
                    message={msg}
                    locked={locked}
                    registerCard={registerCard}
                    onAnswer={handleAnswer}
                    onGone={handleGone}
                    onHint={setDragHint}
                  />
                ))}
              </div>

              <div className="controls">
                <button
                  className="btn btn-phish"
                  disabled={locked}
                  onClick={() => swipeCurrent('left')}
                >
                  <span aria-hidden="true">←</span> Phishing
                </button>
                <button
                  className="btn btn-safe"
                  disabled={locked}
                  onClick={() => swipeCurrent('right')}
                >
                  Sicuro <span aria-hidden="true">→</span>
                </button>
              </div>
              <p className="hint">Trascina la carta, usa i pulsanti oppure le frecce ← →</p>
              {survival && (
                <p className="hint">
                  3 vite: ogni errore ne toglie una e non si recuperano. Alla terza hai finito.
                </p>
              )}

              {game.last && (
                <Feedback
                  last={game.last}
                  isLast={finished}
                  onContinue={() => dispatch({ type: 'ack' })}
                />
              )}
            </>
          )}
        </section>

        <aside className="side">
          <Leaderboard
            mode={game.mode}
            status={board.mode === game.mode ? board.status : 'loading'}
            entries={board.mode === game.mode ? board.entries : []}
            user={user}
          />
          <MyScores user={user} />
          <AchievementsPanel unlocked={progress.unlocked} signedIn={Boolean(user)} />
        </aside>
      </main>

      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} onAuth={handleAuth} />

      <Toasts
        toasts={toasts}
        onDismiss={(id) => setToasts((t) => t.filter((a) => a.id !== id))}
      />
    </div>
  );
}
