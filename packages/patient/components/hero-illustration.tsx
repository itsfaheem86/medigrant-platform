// A drawn clinic scene in SVG, used where a photo would go. No external images are loaded.
export function HeroIllustration({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 520 420" className={className} role="img" aria-label="Illustration of a clinic building with doctors">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c7f9ec" />
          <stop offset="1" stopColor="#e0e7ff" />
        </linearGradient>
        <linearGradient id="wall" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#14b8a6" />
          <stop offset="1" stopColor="#0d9488" />
        </linearGradient>
      </defs>
      <rect width="520" height="420" rx="32" fill="url(#sky)" />
      <circle cx="430" cy="90" r="46" fill="#fde68a" />
      <path d="M0 330 Q130 290 260 330 T520 330 V420 H0Z" fill="#a7f3d0" />
      {/* Building */}
      <rect x="110" y="120" width="300" height="210" rx="10" fill="url(#wall)" />
      <rect x="150" y="150" width="60" height="60" rx="6" fill="#ecfeff" />
      <rect x="230" y="150" width="60" height="60" rx="6" fill="#ecfeff" />
      <rect x="310" y="150" width="60" height="60" rx="6" fill="#ecfeff" />
      <rect x="230" y="240" width="60" height="90" rx="6" fill="#134e4a" />
      <rect x="150" y="240" width="60" height="60" rx="6" fill="#ecfeff" />
      <rect x="310" y="240" width="60" height="60" rx="6" fill="#ecfeff" />
      {/* Cross sign */}
      <rect x="236" y="70" width="48" height="16" rx="4" fill="#f43f5e" />
      <rect x="252" y="54" width="16" height="48" rx="4" fill="#f43f5e" />
      {/* Figures */}
      <g>
        <circle cx="70" cy="290" r="18" fill="#fb7185" />
        <rect x="52" y="310" width="36" height="70" rx="14" fill="#f43f5e" />
        <circle cx="455" cy="300" r="18" fill="#818cf8" />
        <rect x="437" y="320" width="36" height="70" rx="14" fill="#6366f1" />
      </g>
      {/* Heart badge */}
      <g transform="translate(395 40)">
        <circle r="28" fill="#ffffff" />
        <path d="M0 10 C-18 -4 -12 -18 0 -8 C12 -18 18 -4 0 10Z" fill="#f43f5e" />
      </g>
    </svg>
  );
}
