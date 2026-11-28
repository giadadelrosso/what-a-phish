import { ChartIcon, FishMascot } from './CartoonIcons.jsx';

const SHOWN = 20;

const MODE_LABEL = {
  classic: 'Classica',
  survival: 'Sopravvivenza',
};

const formatDate = (iso) =>
  new Date(iso).toLocaleString('it-IT', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

export default function MyScores({ user, onLogin }) {
  if (!user) {
    return (
      <section className="panel panel--scores" aria-labelledby="mine-title">
        <div className="panel-header">
          <div className="panel-header__title">
            <span className="panel-header__icon" aria-hidden="true">
              <ChartIcon size={24} />
            </span>
            <h2 id="mine-title">I tuoi punteggi</h2>
          </div>
        </div>

        <div className="panel-empty panel-empty--cta">
          <div className="panel-empty__mascot" aria-hidden="true">
            <FishMascot size={54} />
          </div>
          <h3>Accedi per salvare i tuoi progressi</h3>
          <p className="muted">
            Con un account puoi tenere traccia di tutte le partite salvate, dei tuoi record e della posizione in classifica.
          </p>
          {onLogin && (
            <button type="button" className="btn btn-primary" onClick={onLogin}>
              Accedi o crea un account
            </button>
          )}
        </div>
      </section>
    );
  }

  const history = user.history ?? [];

  return (
    <section className="panel panel--scores" aria-labelledby="mine-title">
      <div className="panel-header">
        <div className="panel-header__title">
          <span className="panel-header__icon" aria-hidden="true">
            <ChartIcon size={24} />
          </span>
          <h2 id="mine-title">I tuoi punteggi</h2>
        </div>
        <span className="user-pill">@{user.username}</span>
      </div>

      <div className="scores-kpis">
        <div className="score-kpi score-kpi--classic">
          <span className="score-kpi__label">Record Classica</span>
          <strong className="score-kpi__val">
            {user.best ? `${user.best.score} pt` : '–'}
          </strong>
        </div>
        <div className="score-kpi score-kpi--survival">
          <span className="score-kpi__label">Record Sopravv.</span>
          <strong className="score-kpi__val">
            {user.bestSurvival ? `${user.bestSurvival.score} pt` : '–'}
          </strong>
        </div>
        <div className="score-kpi score-kpi--games">
          <span className="score-kpi__label">Round salvati</span>
          <strong className="score-kpi__val">{user.gamesPlayed ?? 0}</strong>
        </div>
      </div>

      {history.length === 0 ? (
        <div className="panel-empty">
          <p className="muted">Qui compariranno i round che salvi con questo account.</p>
        </div>
      ) : (
        <ul className="history-list">
          {history.slice(0, SHOWN).map((h, idx) => {
            const isSurvival = h.mode === 'survival';
            return (
              <li key={`${h.at}-${idx}`} className="history-row">
                <div className="history-row__info">
                  <span
                    className={`mode-pill ${
                      isSurvival ? 'mode-pill--survival' : 'mode-pill--classic'
                    }`}
                  >
                    {MODE_LABEL[h.mode] ?? MODE_LABEL.classic}
                  </span>
                  <span className="history-row__date">{formatDate(h.at)}</span>
                </div>
                <span className="lb-pts">{h.score} pt</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}