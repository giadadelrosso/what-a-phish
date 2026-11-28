// Mostra il testo del messaggio evidenziando gli URL come farebbe un'app di messaggistica
// (non sono cliccabili: è una simulazione).
export default function MessageText({ text }) {
  const parts = text.split(/(https?:\/\/\S+)/g); // le posizioni dispari sono gli URL
  return (
    <p className="message-text">
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          <span key={i} className="url" title="Link simulato (non cliccabile)">
            <span className="url__icon" aria-hidden="true">
              🔗
            </span>
            {part}
          </span>
        ) : (
          part
        )
      )}
    </p>
  );
}