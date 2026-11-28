import { CheckBadgeIcon, SirenIcon } from './CartoonIcons.jsx';

export default function Feedback({ last, isLast, onContinue }) {
  const { message, correct, points } = last;
  const verdict = message.isPhishing ? 'Era phishing.' : 'Era un messaggio sicuro.';

  return (
    <section
      className={`feedback ${correct ? 'feedback--success' : 'feedback--error'}`}
      role={correct ? 'status' : 'alert'}
    >
      <div className="feedback-header">
        <div className="feedback-header__title">
          <span className="feedback-header__icon" aria-hidden="true">
            {correct ? <CheckBadgeIcon size={22} /> : <SirenIcon size={22} />}
          </span>
          <h2>{correct ? 'Corretto!' : 'Sbagliato!'}</h2>
        </div>

        <span className={`feedback-pts ${correct ? 'is-plus' : 'is-zero'}`}>
          {correct ? `+${points} pt` : '0 pt'}
        </span>
      </div>

      <p className="feedback-verdict">
        <span
          className={`feedback-verdict__tag ${
            message.isPhishing ? 'is-phish' : 'is-safe'
          }`}
        >
          {verdict}
        </span>{' '}
        {message.explanation}
      </p>

      {!correct && (
        <div className="feedback-clues">
          <h3>
            {message.isPhishing ? '🔍 Gli indizi sospetti:' : '🛡️ Perché era sicuro:'}
          </h3>
          <ul>
            {message.clues.map((clue) => (
              <li key={clue}>{clue}</li>
            ))}
          </ul>
          <button
            type="button"
            className="btn feedback-continue"
            onClick={onContinue}
            autoFocus
          >
            {isLast ? 'Vedi il risultato →' : 'Continua →'}
          </button>
        </div>
      )}
    </section>
  );
}