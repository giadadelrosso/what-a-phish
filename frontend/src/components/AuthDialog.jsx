import { useEffect, useRef, useState } from 'react';
import { errorMessage, login, register } from '../api.js';
import { FishMascot } from './CartoonIcons.jsx';

export default function AuthDialog({ open, onClose, onAuth }) {
  const dialogRef = useRef(null);
  const [mode, setMode] = useState('login'); // login | register
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isRegister = mode === 'register';

  // <dialog> nativo: gestisce da solo focus, tasto Esc e blocco del resto della pagina
  useEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog.open) {
      setError('');
      setPassword('');
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const switchMode = (next) => {
    setMode(next);
    setError('');
  };

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const session = await (isRegister ? register : login)(username.trim(), password);
      setPassword('');
      onAuth(session);
    } catch (err) {
      setError(errorMessage(err, 'Server non raggiungibile: riprova tra poco.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="auth-dialog"
      aria-labelledby="auth-title"
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && onClose()}
    >
      <form className="auth-body" onSubmit={submit}>
        <div className="auth-mascot" aria-hidden="true">
          <FishMascot size={56} />
        </div>

        <h2 id="auth-title">{isRegister ? 'Crea il tuo account' : 'Accedi'}</h2>
        <p className="muted">
          {isRegister
            ? 'Con un account il tuo punteggio migliore resta in classifica con il tuo nome.'
            : 'Accedi per salvare i tuoi punteggi nella classifica globale.'}
        </p>

        <div className="auth-switch" role="group" aria-label="Accesso o registrazione">
          <button
            type="button"
            aria-pressed={!isRegister}
            onClick={() => switchMode('login')}
          >
            Ho già un account
          </button>
          <button
            type="button"
            aria-pressed={isRegister}
            onClick={() => switchMode('register')}
          >
            Nuovo account
          </button>
        </div>

        <div className="auth-field">
          <label htmlFor="auth-username">Username</label>
          <input
            id="auth-username"
            value={username}
            maxLength={20}
            required
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            disabled={busy}
            onChange={(e) => setUsername(e.target.value)}
          />
          {isRegister && (
            <small className="muted">
              3-20 caratteri: lettere, numeri, punto, trattino, underscore.
            </small>
          )}
        </div>

        <div className="auth-field">
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            value={password}
            maxLength={128}
            minLength={isRegister ? 8 : undefined}
            required
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            disabled={busy}
            onChange={(e) => setPassword(e.target.value)}
          />
          {isRegister && <small className="muted">Almeno 8 caratteri.</small>}
        </div>

        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="auth-actions">
          <button type="button" className="btn" onClick={onClose}>
            Annulla
          </button>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={busy || !username.trim() || !password}
          >
            {busy ? 'Attendi…' : isRegister ? 'Crea account' : 'Accedi'}
          </button>
        </div>
      </form>
    </dialog>
  );
}