export function RedcoreMark({ className }: { className?: string }): React.ReactElement {
  return (
    <svg
      className={className}
      viewBox="0 0 1024 1024"
      role="img"
      aria-label="REDCORE"
      focusable="false"
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="1024" height="1024" rx="224" fill="#08090d" />
      <rect
        x="42"
        y="42"
        width="940"
        height="940"
        rx="192"
        fill="none"
        stroke="#ff2d4f"
        strokeOpacity="0.18"
        strokeWidth="2"
      />
      <path
        d="M 108 190 V 108 H 190"
        fill="none"
        stroke="#ff2d4f"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M 916 834 V 916 H 834"
        fill="none"
        stroke="#ff2d4f"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle cx="786" cy="310" r="12" fill="#ff2d4f" />
      <text
        x="512"
        y="660"
        textAnchor="middle"
        fontFamily="ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif"
        fontSize="388"
        fontWeight="900"
        letterSpacing="-26"
        fill="#f7f7f9"
      >
        RC
      </text>
      <rect x="362" y="724" width="300" height="7" rx="3.5" fill="#ff2d4f" />
    </svg>
  );
}
