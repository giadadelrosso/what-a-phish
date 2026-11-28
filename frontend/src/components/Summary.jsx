import { useState } from 'react';
import { errorMessage } from '../api.js';
import { FishMascot } from './CartoonIcons.jsx';

function titleFor(accuracy) {
  if (accuracy === 100) return 'Occhio infallibile! 🏆';
  if (accuracy >= 70) return 'Ottimo lavoro! 👏';
  if (accuracy >= 40) return 'Non male, ma attenzione 🤔';
  return 'Round difficile: riprova! 💪';
}

function survivalTitle(survived) {
  if (survived >= 30) return 'Inarrestabile! 🛡️';
  if (survived >= 15) return 'Sopravvissuto! ❤️‍🔥';
  if (survived >= 5) return 'Bella resistenza! 👏';
  return 'Game over! 💔';
}

export default function Summary({ game, user, onSave, onLogin, onRestart }) {
  const [status, setStatus] = useState('idle'); // idle | saving | saved
  const [error, setError] = useState('');

  const survival = game.mode === 'survival';
  const accuracy = Math.round((game.correct / game.answered) * 100);
  const busy = status === 'saving' || status === 'saved';
  const record = (survival ? user?.bestSurvival : user?.best)?.score;

  const isGood = survival ? game.correct >= 5 : accuracy >= 70;
  const isBad = survival ? game.correct < 5 : accuracy < 40;
  const mood = isGood ? 'ok' : isBad ? 'wrong' : 'normal';

  const save = async () => {
    if (busy) return;
    setStatus('saving');
    setError('');
    try {
      await onSave();
      setStatus('saved');
    } catch (err) {
      setStatus('idle');
      setError(errorMessage(err, 'Impossibile salvare il punteggio: riprova tra poco.'));
    }
  };

  return (
    <section className="summary" aria-labelledby="summary-title">
      <div className="summary-ribbon" aria-hidden="true">
        {survival ? 'FINE SOPRAVVIVENZA' : 'RIEPILOGO ROUND'}
      </div>

      <div className="summary-mascot" aria-hidden="true">
        <FishMascot size={64} mood={mood} />
      </div>

      <h2 id="summary-title">{survival ? survivalTitle(game.correct) : titleFor(accuracy)}</h2>

      <dl className="summary-stats">
        <div>
          <dt>Punteggio</dt>
          <dd>{game.score}</dd>
        </div>
        {survival ? (
          <div>
            <dt>Messaggi superati</dt>
            <dd>{game.correct}</dd>
          </div>
        ) : (
          <div>
            <dt>Precisione</dt>
            <dd>
              {accuracy}% <small>({game.correct}/{game.total})</small>
            </dd>
          </div>
        )}
        <div>
          <dt>Serie migliore</dt>
          <dd>🔥 {game.bestStreak}</dd>
        </div>
      </dl>

      {user ? (
        <div className="save-form">
          <button className="btn btn-primary" disabled={busy} onClick={save}>
            {status === 'saving'
              ? 'Salvo…'
              : status === 'saved'
                ? 'Salvato ✓'
                : `Salva in classifica come ${user.username}`}
          </button>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {status === 'saved' && (
            <p className="form-ok">
              {record > game.score
                ? `Il tuo record resta ${record} pt: in classifica conta il punteggio migliore.`
                : 'Punteggio inviato alla classifica!'}
            </p>
          )}
        </div>
      ) : (
        <div className="save-form">
          <p className="muted">
            Accedi per salvare questo punteggio nella classifica{' '}
            {survival ? 'della sopravvivenza' : 'globale'}.
          </p>
          <button className="btn btn-primary" onClick={onLogin}>
            Accedi o crea un account
          </button>
        </div>
      )}

      <button className="btn btn-restart" onClick={onRestart}>
        Gioca ancora
      </button>
    </section>
  );
}