export function FishMascot({ size = 56, mood = 'normal' }) {
  const isWrong = mood === 'wrong';
  const isOk = mood === 'ok';

  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      {/* Coda */}
      <path
        d="M14 32L4 21V43L14 32Z"
        fill="#FF9F1C"
        stroke="#1E1B18"
        strokeWidth="3.5"
        strokeLinejoin="round"
      />
      {/* Corpo */}
      <ellipse
        cx="35"
        cy="33"
        rx="21"
        ry="16"
        fill={isWrong ? '#FF8787' : isOk ? '#8CE99A' : '#FFB703'}
        stroke="#1E1B18"
        strokeWidth="3.5"
      />
      {/* Pinna superiore */}
      <path
        d="M27 17C29 11 37 11 39 17"
        fill="#FF9F1C"
        stroke="#1E1B18"
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      {/* Cappello pirata / hacker */}
      <path
        d="M23 18C26 10 42 10 45 18H23Z"
        fill="#2B2D42"
        stroke="#1E1B18"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <circle cx="34" cy="14.5" r="2" fill="#FFFFFF" />

      {/* Occhio */}
      <circle cx="44" cy="29" r="5.5" fill="#FFFFFF" stroke="#1E1B18" strokeWidth="3" />
      {isWrong ? (
        <path
          d="M42 27L46 31M46 27L42 31"
          stroke="#1E1B18"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      ) : (
        <circle cx="45.5" cy="29" r="2.2" fill="#1E1B18" />
      )}

      {/* Bocca */}
      {isOk ? (
        <path
          d="M47 36C49 39 53 39 54 36"
          stroke="#1E1B18"
          strokeWidth="2.8"
          strokeLinecap="round"
        />
      ) : (
        <circle cx="51" cy="37" r="3" fill="#FF5A4F" stroke="#1E1B18" strokeWidth="2.5" />
      )}

      {/* Punto esclamativo */}
      <rect
        x="56"
        y="10"
        width="5"
        height="12"
        rx="2.5"
        fill="#FF5A4F"
        stroke="#1E1B18"
        strokeWidth="2.5"
      />
      <circle cx="58.5" cy="27" r="2.5" fill="#FF5A4F" stroke="#1E1B18" strokeWidth="2.5" />
    </svg>
  );
}

export function SirenIcon({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M6 17V12C6 8.68629 8.68629 6 12 6C15.3137 6 18 8.68629 18 12V17H6Z"
        fill="#FFFFFF"
        stroke="#1E1B18"
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
      <rect
        x="4"
        y="17"
        width="16"
        height="4"
        rx="2"
        fill="#FFD43B"
        stroke="#1E1B18"
        strokeWidth="2.5"
      />
      <path
        d="M12 2V3.5M4.5 5.5L6 7M19.5 5.5L18 7"
        stroke="#1E1B18"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function CheckBadgeIcon({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M5 12.5L9.5 17L19 7.5"
        stroke="#1E1B18"
        strokeWidth="4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function TrophyIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M7 4H17V10C17 12.7614 14.7614 15 12 15C9.23858 15 7 12.7614 7 10V4Z"
        fill="#FFD43B"
        stroke="#1E1B18"
        strokeWidth="2.4"
      />
      <path
        d="M7 6H4C4 9 5.5 10.5 7 10.5M17 6H20C20 9 18.5 10.5 17 10.5"
        stroke="#1E1B18"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M12 15V19M8 19H16"
        stroke="#1E1B18"
        strokeWidth="2.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function MedalIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M8 3L11 9M16 3L13 9" stroke="#1E1B18" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="12" cy="14" r="6" fill="#74C0FC" stroke="#1E1B18" strokeWidth="2.4" />
      <path
        d="M12 11.2L12.9 13L14.8 13.3L13.4 14.6L13.7 16.5L12 15.6L10.3 16.5L10.6 14.6L9.2 13.3L11.1 13L12 11.2Z"
        fill="#FFD43B"
        stroke="#1E1B18"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ChartIcon({ size = 22 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="12" width="4" height="8" rx="1.5" fill="#FF9F1C" stroke="#1E1B18" strokeWidth="2.2" />
      <rect x="10" y="7" width="4" height="13" rx="1.5" fill="#58CC02" stroke="#1E1B18" strokeWidth="2.2" />
      <rect x="16" y="4" width="4" height="16" rx="1.5" fill="#FFD43B" stroke="#1E1B18" strokeWidth="2.2" />
    </svg>
  );
}

export function FlameIcon({ size = 17 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 3C12 3 18 8.5 18 14C18 17.5 15.3 20.5 12 20.5C8.7 20.5 6 17.5 6 14C6 11.5 7.5 9.2 9 8C9 10 10.2 11 11 11C10.5 8 12 3 12 3Z"
        fill="#FF7A00"
        stroke="#1E1B18"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}