import { memo, useCallback } from 'react';
import TinderCard from 'react-tinder-card';
import MessageText from './MessageText.jsx';

// Sinistra = phishing, destra = sicuro. Dopo un errore ogni gesto è bloccato finché non si preme "Continua".
const ONLY_HORIZONTAL = ['up', 'down'];
const NO_SWIPE = ['up', 'down', 'left', 'right'];

const SWIPE_DISTANCE_PX = 110;

function DeckCard({ message, locked, registerCard, onAnswer, onGone, onHint }) {
  const setRef = useCallback((api) => registerCard(message.id, api), [registerCard, message.id]);
  const handleSwipe = useCallback((direction) => onAnswer(message.id, direction), [onAnswer, message.id]);
  const handleGone = useCallback(() => onGone(message.id), [onGone, message.id]);
  const showHint = useCallback((direction) => onHint(direction), [onHint]);
  const clearHint = useCallback(() => onHint(null), [onHint]);

  const isSms = /sms|chat|whatsapp|msg/i.test(message.channel || '');

  return (
    <TinderCard
      ref={setRef}
      className="swipe-card"
      swipeRequirementType="position"
      swipeThreshold={SWIPE_DISTANCE_PX}
      preventSwipe={locked ? NO_SWIPE : ONLY_HORIZONTAL}
      onSwipe={handleSwipe}
      onCardLeftScreen={handleGone}
      onSwipeRequirementFulfilled={locked ? undefined : showHint}
      onSwipeRequirementUnfulfilled={locked ? undefined : clearHint}
    >
      <article className={`card-content ${isSms ? 'card-content--sms' : 'card-content--email'}`}>
        {isSms ? (
          <div className="phone-speaker" aria-hidden="true">
            <span />
          </div>
        ) : (
          <div className="envelope-flap" aria-hidden="true" />
        )}

        <header className="card-meta">
          <span className="channel">{message.channel}</span>
          <span className="sender">{message.sender}</span>
        </header>

        <div className="card-message-box">
          <MessageText text={message.text} />
        </div>
      </article>
    </TinderCard>
  );
}

export default memo(DeckCard);