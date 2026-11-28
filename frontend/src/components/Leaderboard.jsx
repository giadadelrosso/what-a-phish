import { TrophyIcon } from './CartoonIcons.jsx';

const MEDALS = ['🥇', '🥈', '🥉'];

export default function Leaderboard({ mode = 'classic', status, entries, user }) {
  const me = user?.username?.toLowerCase();
  const survival = mode === 'survival';
  const best = survival ? user?.bestSurvival : user?.best;

  return (
    <section className="panel panel--leaderboard" aria-labelledby="lb-title">
      <div className="panel-header">
        <div className="panel-header__title">
          <span className="panel-header__icon" aria-hidden="true">
            <TrophyIcon size={24} />
          </span>
          <h2 id="lb-title">{survival ? 'Classifica sopravvivenza' : 'Classifica globale'}</h2>
        </div>
        <span className={`mode-pill ${survival ? 'mode-pill--survival' : 'mode-pill--classic'}`}>
          {survival ? '❤️ Sopravvivenza' : 'Classica'}
        </span>
      </div>

      {status === 'loading' && (
        <div className="panel-empty">
          <p className="muted">Caricamento classifica…</p>
        </div>
      )}

      {status === 'error' && (
        <div className="panel-empty panel-empty--error">
          <p className="muted">Classifica non raggiungibile al momento.</p>
        </div>
      )}

      {entries.length > 0 && (
        <ol className="lb-list">
          {entries.map((entry, i) => {
            const isMe = entry.username.toLowerCase() === me;
            const podiumClass = i < 3 ? ` lb-row--top${i + 1}` : '';
            const meClass = isMe ? ' lb-row--me' : '';

            return (
              <li key={entry.username} className={`lb-row${podiumClass}${meClass}`}>
                <span className={`lb-rank ${i < 3 ? 'lb-rank--medal' : ''}`}>
                  {MEDALS[i] ?? `#${i + 1}`}
                </span>

                <span className="lb-name">
                  {entry.username}
                  {isMe && <span className="lb-you-badge">TU</span>}
                </span>

                <span className="lb-pts">{entry.score} pt</span>
              </li>
            );
          })}
        </ol>
      )}

      {status === 'ok' && entries.length === 0 && (
        <div className="panel-empty">
          <p className="muted">Nessun punteggio ancora: sii il primo a entrare in classifica!</p>
        </div>
      )}

      {user && (
        <div className="lb-record-box">
          {best ? (
            <>
              <span className="lb-record-box__label">Il tuo record</span>
              <strong className="lb-record-box__value">
                {best.score} pt {best.rank ? `· ${best.rank}° posto` : ''}
              </strong>
            </>
          ) : (
            <span className="lb-record-box__empty">
              Non sei ancora in classifica: salva un punteggio a fine partita.
            </span>
          )}
        </div>
      )}
    </section>
  );
}