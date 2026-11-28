import { useEffect } from 'react';
import { MedalIcon } from './CartoonIcons.jsx';

export default function Toasts({ toasts, onDismiss, onOpen }) {
  useEffect(() => {
    if (!toasts.length) return undefined;
    const timers = toasts.map((t) => setTimeout(() => onDismiss(t.id), 5500));
    return () => timers.forEach(clearTimeout);
  }, [toasts, onDismiss]);

  if (!toasts.length) return null;

  return (
    <div className="ach-toast-container" role="status" aria-live="polite">
      {toasts.map((item) => {
        const title = item.title || item.name || 'Nuovo obiettivo';
        const desc = item.description || item.desc || '';

        return (
          <div
            key={item.id}
            className="ach-toast-card"
            onClick={() => {
              if (onOpen) onOpen();
              onDismiss(item.id);
            }}
          >
            <div className="ach-toast-card__badge" aria-hidden="true">
              {item.icon ? <span>{item.icon}</span> : <MedalIcon size={26} />}
            </div>

            <div className="ach-toast-card__text">
              <span className="ach-toast-card__eyebrow">Obiettivo sbloccato!</span>
              <div className="ach-toast-card__title">{title}</div>
              {desc && <p className="ach-toast-card__desc">{desc}</p>}
            </div>

            <button
              type="button"
              className="ach-toast-card__close"
              aria-label="Chiudi"
              onClick={(e) => {
                e.stopPropagation();
                onDismiss(item.id);
              }}
            >
              ✕
            </button>
          </div>
        );
      })}
    </div>
  );
}