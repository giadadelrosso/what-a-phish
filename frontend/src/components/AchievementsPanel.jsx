import { ACHIEVEMENTS } from '../achievements.js';
import { MedalIcon } from './CartoonIcons.jsx';

export default function AchievementsPanel({ unlocked = [], signedIn, onLogin }) {
  const total = ACHIEVEMENTS.length;
  const count = unlocked.length;
  const pct = Math.round((count / total) * 100);

  return (
    <section className="panel panel--achievements" aria-labelledby="ach-title">
      <div className="panel-header">
        <div className="panel-header__title">
          <span className="panel-header__icon" aria-hidden="true">
            <MedalIcon size={24} />
          </span>
          <h2 id="ach-title">Obiettivi</h2>
        </div>
        <span className="ach-counter-pill">
          {count}/{total}
        </span>
      </div>

      <div className="ach-progress" aria-label={`Completamento obiettivi: ${pct}%`}>
        <div className="ach-progress__bar">
          <div className="ach-progress__fill" style={{ width: `${pct}%` }} />
        </div>
        <span className="ach-progress__pct">{pct}%</span>
      </div>

      {!signedIn && (
        <div className="ach-guest-banner">
          <p>
            <strong>Modalità ospite:</strong> accedi per salvare gli obiettivi sbloccati nel tuo profilo.
          </p>
          {onLogin && (
            <button type="button" className="ach-guest-banner__btn" onClick={onLogin}>
              Accedi
            </button>
          )}
        </div>
      )}

      <ul className="ach-grid">
        {ACHIEVEMENTS.map((a) => {
          const on = unlocked.includes(a.id);
          return (
            <li key={a.id} className={`ach-card ${on ? 'ach-card--on' : 'ach-card--off'}`}>
              <div className="ach-card__top">
                <span className="ach-card__icon" aria-hidden="true">
                  {on ? a.icon : '🔒'}
                </span>
                <span className={`ach-card__status ${on ? 'is-unlocked' : 'is-locked'}`}>
                  {on ? 'Sbloccato ✓' : 'Bloccato'}
                </span>
              </div>
              <strong className="ach-card__title">{a.title}</strong>
              <p className="ach-card__desc">{a.description}</p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}