import React, { useId } from 'react';

interface MossMarkProps {
  size?: number;
  className?: string;
  decorative?: boolean;
}

export default function MossMark({
  size = 24,
  className = '',
  decorative = true,
}: MossMarkProps) {
  const uid = useId().replace(/:/g, '');
  const bgId = `mossMarkBg-${uid}`;
  const strokeId = `mossMarkStroke-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 64 64"
      width={size}
      height={size}
      fill="none"
      aria-hidden={decorative ? true : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'MOSS mauve logo'}
      className={className}
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="6" x2="58" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E1520" />
          <stop offset="100%" stopColor="#0B090C" />
        </linearGradient>
        <linearGradient
          id={strokeId}
          x1="10"
          y1="10"
          x2="54"
          y2="54"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="#E8D0E6" />
          <stop offset="50%" stopColor="#C8A2C8" />
          <stop offset="100%" stopColor="#8B5E83" />
        </linearGradient>
      </defs>

      <rect
        x="3"
        y="3"
        width="58"
        height="58"
        rx="14"
        fill={`url(#${bgId})`}
        stroke="#B784A7"
        strokeWidth="2.8"
      />
      <path
        d="M12 17V12H17M47 12H52V17M12 47V52H17M47 52H52V47"
        stroke="#8B5E83"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
      <path
        d="M16.5 46V21.5L32 35.5L47.5 21.5V46"
        stroke={`url(#${strokeId})`}
        strokeWidth="5.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="32" cy="18.5" r="4.1" fill="#E8D0E6" />
      <circle
        cx="32"
        cy="18.5"
        r="7"
        stroke="#C8A2C8"
        strokeWidth="1.6"
        strokeOpacity="0.6"
      />
    </svg>
  );
}
