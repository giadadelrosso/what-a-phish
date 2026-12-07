import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { MESSAGES } from './data/messages.js';
import {
  createGame,
  drawSurvivalBatch,
  gameReducer,
  isOver,
  needsRefill,
  pickRound,
  pickSurvivalDeck,
} from './game.js';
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
import {
  ChartIcon,
  CheckBadgeIcon,
  FishMascot,
  FlameIcon,
  MedalIcon,
  SirenIcon,
  TrophyIcon,
} from './components/CartoonIcons.jsx';
import './App.css';

const startingCards = (mode) =>
  mode === 'survival' ? pickSurvivalDeck(MESSAGES) : pickRound(MESSAGES);
const newGame = () => createGame(startingCards('classic'));
const emptyProgress = () => ({ unlocked: [], lifetime: emptyLifetime() });
const fromServer = (p) => ({
  unlocked: Array.isArray(p?.unlocked) ? p.unlocked : [],
  lifetime: { ...emptyLifetime(), ...p?.lifetime },
});

export default function App() {
  const [game, dispatch] = useReducer(gameReducer, undefined, newGame);
  const [progress, setProgress] = useState(emptyProgress);
  const [toasts, setToasts] = useState([]);
  const [unseenAchievements, setUnseenAchievements] = useState(0);
  const [board, setBoard] = useState({ status: 'loading', entries: [], mode: 'classic' });
  const [dragHint, setDragHint] = useState(null);
  const [user, setUser] = useState(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState(null); // null | 'board' | 'scores' | 'achievements'

  const progressRef = useRef(progress);
  const drawerTabRef = useRef(drawerTab);
  drawerTabRef.current = drawerTab;

  const ownerRef = useRef(null);
  const countedRound = useRef(null);
  const shownAt = useRef(performance.now());
  const cardRefs = useRef({});

  const survival = game.mode === 'survival';
  const gameRef = useRef(game);
  gameRef.current = game;

  const current = game.cards[game.answered];
  const finished = isOver(game);
  const locked = !current || finished || game.awaitingAck;
  const remaining = game.cards.filter((m) => !game.goneIds.includes(m.id));
  const deck = survival ? remaining.slice(0, 4) : remaining;
  const showSummary = finished && !game.awaitingAck && (survival || remaining.length === 0);

  // ── Apertura cassetto modale (azzera il badge se si aprono gli obiettivi)
  const openDrawer = useCallback((tab) => {
    setDrawerTab(tab);
    if (tab === 'achievements') {
      setUnseenAchievements(0);
    }
  }, []);

  const openLoginFromDrawer = useCallback(() => {
    setDrawerTab(null);
    setAuthOpen(true);
  }, []);

  // ── Callback delle carte ────────────────────────────────────────────────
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
      refill: needsRefill(gameRef.current)
        ? drawSurvivalBatch(MESSAGES, gameRef.current.cards)
        : undefined,
    });
  }, []);

  const handleGone = useCallback((id) => dispatch({ type: 'gone', id }), []);

  // ── Account e progressi ──────────────────────────────────────────────────
  const applyProgress = useCallback((next) => {
    progressRef.current = next;
    setProgress(next);
  }, []);

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
    ownerRef.current = null;
    setUnseenAchievements(0);
    applyProgress(emptyProgress());
  }, [applyProgress]);

  const commit = useCallback(
    (lifetime, stats) => {
      const prev = progressRef.current;
      const fresh = newlyUnlocked(stats, prev.unlocked);
      const next = {
        lifetime,
        unlocked: [...prev.unlocked, ...fresh.map((a) => a.id)],
      };
      applyProgress(next);
      if (ownerRef.current && (fresh.length || lifetime !== prev.lifetime)) {
        saveProgress(next).catch((err) => {
          if (isUnauthorized(err)) logout();
        });
      }
      if (fresh.length) {
        setToasts((t) => [...t, ...fresh]);
        if (drawerTabRef.current !== 'achievements') {
          setUnseenAchievements((n) => n + fresh.length);
        }
      }
    },
    [applyProgress, logout]
  );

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
      const saved = await saveProgress(progressRef.current);
      applyProgress(fromServer(saved.progress));
      ownerRef.current = username;
    } catch {
      /* ignora */
    }
    refreshUser({ loadProgress: ownerRef.current !== username });
  };

  const handleSave = async () => {
    try {
      await submitScore(game.score, game.mode);
    } catch (err) {
      if (isUnauthorized(err)) logout();
      throw err;
    }
    const prev = progressRef.current;
    const lifetime = { ...prev.lifetime, scoresSaved: prev.lifetime.scoresSaved + 1 };
    commit(lifetime, lifetime);
    await Promise.all([refreshBoard(game.mode), refreshUser()]);
  };

  // ── Input: pulsanti e tastiera ──────────────────────────────────────────
  useEffect(() => {
    shownAt.current = performance.now();
  }, [current?.id, game.awaitingAck]);

  const swipeCurrent = useCallback(
    (direction) => {
      if (locked) return;
      cardRefs.current[current.id]?.swipe(direction);
    },
    [locked, current]
  );

  useEffect(() => {
    const onKey = (e) => {
      if (e.repeat || e.target instanceof HTMLInputElement) return;
      if (e.key === 'Escape' && drawerTab) {
        setDrawerTab(null);
        return;
      }
      if (document.querySelector('dialog[open]') || drawerTab) return;
      if (e.key === 'ArrowLeft') swipeCurrent('left');
      if (e.key === 'ArrowRight') swipeCurrent('right');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [swipeCurrent, drawerTab]);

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

  const handleLogout = () => {
    logout();
    setToasts([]);
    startGame(game.mode);
  };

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
    <div className="game-stage">
      <header className="floating-hud">
        <div className="logo-sticker">
          <FishMascot size={52} />
          <div className="logo-sticker__text">
            <h1>What a Phish</h1>
            <p className="tagline">Phishing o sicuro?</p>
          </div>
        </div>

        <div className="mode-switch" role="group" aria-label="Modalità di gioco">
          <button type="button" aria-pressed={!survival} onClick={() => switchMode('classic')}>
            Classica
          </button>
          <button type="button" aria-pressed={survival} onClick={() => switchMode('survival')}>
            ❤️ Sopravvivenza
          </button>
        </div>

        <div className="hud-right">
          <dl className="stats">
            <div>
              <dt>Punti</dt>
              <dd>{game.score}</dd>
            </div>
            <div>
              <dt>Serie</dt>
              <dd>
                {game.streak > 0 ? (
                  <span className="streak-val">
                    <FlameIcon size={17} /> {game.streak}
                  </span>
                ) : (
                  '–'
                )}
              </dd>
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
                  <dt>Carta</dt>
                  <dd>
                    {Math.min(game.answered + 1, game.total)}/{game.total}
                  </dd>
                </>
              )}
            </div>
          </dl>

          <nav className="dock-tokens" aria-label="Menu rapido">
            <button
              type="button"
              className="coin-nav"
              title="Classifica"
              aria-label="Classifica"
              onClick={() => openDrawer('board')}
            >
              <TrophyIcon size={22} />
            </button>

            <button
              type="button"
              className="coin-nav"
              title="I miei punteggi"
              aria-label="I miei punteggi"
              onClick={() => openDrawer('scores')}
            >
              <ChartIcon size={22} />
            </button>

            <div className="ach-nav-anchor">
              <button
                type="button"
                className="coin-nav"
                title="Obiettivi"
                aria-label="Obiettivi"
                onClick={() => openDrawer('achievements')}
              >
                <MedalIcon size={22} />
                {unseenAchievements > 0 && (
                  <span className="coin-nav__badge">{unseenAchievements}</span>
                )}
              </button>

              <Toasts
                toasts={toasts}
                onDismiss={(id) => setToasts((t) => t.filter((a) => a.id !== id))}
                onOpen={() => openDrawer('achievements')}
              />
            </div>

            {user ? (
              <button type="button" className="user-chip" onClick={handleLogout} title="Esci">
                <strong>{user.username}</strong> · Esci
              </button>
            ) : (
              <button
                type="button"
                className="user-chip user-chip--login"
                onClick={() => setAuthOpen(true)}
              >
                Accedi
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="arena-center" aria-label="Partita">
        {showSummary ? (
          <div className="summary-wrap">
            <Summary
              game={game}
              user={user}
              onSave={handleSave}
              onLogin={() => setAuthOpen(true)}
              onRestart={restart}
            />
          </div>
        ) : (
          <>
            <div className="table-row">
              <div className="coin-action-wrap coin-action-wrap--left">
                <button
                  type="button"
                  className="coin-btn coin-btn--phish"
                  disabled={locked}
                  onClick={() => swipeCurrent('left')}
                  aria-label="Phishing"
                >
                  <SirenIcon size={32} />
                  <span>Phishing</span>
                </button>
                <kbd className="key-cap">←</kbd>
              </div>

              <div className={`deck${hintClass}`}>
                <div className="swipe-stamp swipe-stamp--left" aria-hidden="true">
                  PHISHING!
                </div>
                <div className="swipe-stamp swipe-stamp--right" aria-hidden="true">
                  SICURO!
                </div>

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

              <div className="coin-action-wrap coin-action-wrap--right">
                <button
                  type="button"
                  className="coin-btn coin-btn--safe"
                  disabled={locked}
                  onClick={() => swipeCurrent('right')}
                  aria-label="Sicuro"
                >
                  <CheckBadgeIcon size={32} />
                  <span>Sicuro</span>
                </button>
                <kbd className="key-cap">→</kbd>
              </div>
            </div>

            {survival && !game.last && (
              <p className="hint-survival">
                3 vite: ogni errore ne toglie una e non si recuperano.
              </p>
            )}

            {game.last && (
              <div
                className={`mascot-speech ${
                  game.last.correct ? 'mascot-speech--ok' : 'mascot-speech--wrong'
                }`}
              >
                <div className="mascot-speech__avatar">
                  <FishMascot size={62} mood={game.last.correct ? 'ok' : 'wrong'} />
                </div>
                <div className="mascot-speech__bubble">
                  <Feedback
                    last={game.last}
                    isLast={finished}
                    onContinue={() => dispatch({ type: 'ack' })}
                  />
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {drawerTab && (
        <div
          className="drawer-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDrawerTab(null);
          }}
        >
          <div className="drawer-panel">
            <div className="drawer-tabs">
              <button
                type="button"
                aria-pressed={drawerTab === 'board'}
                onClick={() => openDrawer('board')}
              >
                <TrophyIcon size={18} /> Classifica
              </button>
              <button
                type="button"
                aria-pressed={drawerTab === 'scores'}
                onClick={() => openDrawer('scores')}
              >
                <ChartIcon size={18} /> Punteggi
              </button>
              <button
                type="button"
                aria-pressed={drawerTab === 'achievements'}
                onClick={() => openDrawer('achievements')}
              >
                <MedalIcon size={18} /> Obiettivi
              </button>
              <button
                type="button"
                className="drawer-close"
                aria-label="Chiudi"
                onClick={() => setDrawerTab(null)}
              >
                ✕
              </button>
            </div>

            <div className="drawer-body">
              {drawerTab === 'board' && (
                <Leaderboard
                  mode={game.mode}
                  status={board.mode === game.mode ? board.status : 'loading'}
                  entries={board.mode === game.mode ? board.entries : []}
                  user={user}
                />
              )}
              {drawerTab === 'scores' && (
                <MyScores user={user} onLogin={openLoginFromDrawer} />
              )}
              {drawerTab === 'achievements' && (
                <AchievementsPanel
                  unlocked={progress.unlocked}
                  signedIn={Boolean(user)}
                  onLogin={openLoginFromDrawer}
                />
              )}
            </div>
          </div>
        </div>
      )}

      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} onAuth={handleAuth} />
    </div>
  );
}