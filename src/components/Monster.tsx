'use client';

import { useState } from 'react';
import { useHorrorAudio } from '@/hooks/useHorrorAudio';

interface MonsterProps {
  visible: boolean;
  spotIndex: 0 | 1 | 2 | 3;
  onTriggerBreach: () => void;
}

const PERIMETER_SPOTS: Array<{
  id: string;
  style: React.CSSProperties;
  pan: number;
  hoverShift: string;
}> = [
  {
    id: 'bottom-left-icons',
    style: { left: '6px', bottom: '70px', transform: 'rotate(6deg)' },
    pan: -0.75,
    hoverShift: 'translate(10px, -6px) scale(1.08)',
  },
  {
    id: 'right-edge',
    style: { right: '-16px', top: '38%', transform: 'rotate(-14deg)' },
    pan: 0.78,
    hoverShift: 'translate(-14px, 0px) scale(1.08)',
  },
  {
    id: 'top-right-corner',
    style: { right: '18px', top: '34px', transform: 'rotate(172deg)' },
    pan: 0.65,
    hoverShift: 'translate(-6px, 10px) scale(1.08)',
  },
  {
    id: 'behind-feed',
    style: { right: '26px', bottom: '205px', transform: 'rotate(-7deg)' },
    pan: 0.55,
    hoverShift: 'translate(-8px, -8px) scale(1.08)',
  },
];

export default function Monster({ visible, spotIndex, onTriggerBreach }: MonsterProps) {
  const { playClickerBurst } = useHorrorAudio();
  const [hovered, setHovered] = useState(false);

  if (!visible) return null;

  const spot = PERIMETER_SPOTS[spotIndex] || PERIMETER_SPOTS[0];

  return (
    <div
      className="fixed z-25 select-none transition-all duration-300"
      style={{
        ...spot.style,
        opacity: hovered ? 0.85 : 0.48,
      }}
    >
      <button
        type="button"
        onMouseEnter={() => {
          setHovered(true);
          playClickerBurst(spot.pan);
        }}
        onMouseLeave={() => setHovered(false)}
        onClick={(e) => {
          e.stopPropagation();
          onTriggerBreach();
        }}
        aria-label="Unknown biological silhouette"
        className={`relative block cursor-pointer focus:outline-none transition-transform duration-150 ${
          hovered ? 'stalker-twitch' : 'stalker-breathe'
        }`}
        style={{
          width: 112,
          height: 132,
          transform: hovered ? spot.hoverShift : undefined,
        }}
      >
        {/* Cordyceps Stalker Silhouette (Charcoal / Bone / Faint Arterial) */}
        <svg
          viewBox="0 0 120 140"
          className="w-full h-full drop-shadow-[0_0_18px_rgba(0,0,0,0.95)]"
        >
          <defs>
            <filter id="cordyceps-turbulence" x="-10%" y="-10%" width="120%" height="120%">
              <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="2" result="noise" />
              <feDisplacementMap in="SourceGraphic" in2="noise" scale="2.2" />
            </filter>
            <linearGradient id="stalker-body" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#262825" />
              <stop offset="45%" stopColor="#121412" />
              <stop offset="100%" stopColor="#070807" />
            </linearGradient>
            <linearGradient id="fungal-plate" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#d6d2c4" stopOpacity="0.48" />
              <stop offset="55%" stopColor="#3c3a34" stopOpacity="0.85" />
              <stop offset="100%" stopColor="#121312" />
            </linearGradient>
          </defs>

          <g filter="url(#cordyceps-turbulence)">
            {/* Hunched gaunt shoulders / neck */}
            <path
              d="M 18 140 C 20 112 30 96 44 92 L 76 92 C 92 98 102 115 104 140 Z"
              fill="url(#stalker-body)"
            />
            <path
              d="M 46 96 L 44 74 L 76 74 L 74 96 Z"
              fill="#0c0e0c"
            />

            {/* Fractured petal-like cordyceps plates erupting from skull */}
            <path
              d="M 52 52 C 30 34 12 18 16 4 C 28 12 46 26 58 42 Z"
              fill="url(#fungal-plate)"
              stroke="#8c1d1d"
              strokeWidth="0.6"
              strokeOpacity="0.55"
            />
            <path
              d="M 62 46 C 58 24 64 6 76 2 C 78 18 72 34 68 48 Z"
              fill="url(#fungal-plate)"
              stroke="#d6d2c4"
              strokeWidth="0.5"
              strokeOpacity="0.35"
            />
            <path
              d="M 68 52 C 88 38 106 24 108 10 C 94 14 78 28 66 44 Z"
              fill="url(#fungal-plate)"
              stroke="#8c1d1d"
              strokeWidth="0.6"
              strokeOpacity="0.5"
            />
            <path
              d="M 44 62 C 24 54 10 44 8 32 C 20 34 34 44 48 54 Z"
              fill="#1a1c19"
              stroke="#d6d2c4"
              strokeWidth="0.5"
              strokeOpacity="0.28"
            />
            <path
              d="M 76 62 C 96 54 110 46 112 34 C 100 36 86 44 74 54 Z"
              fill="#1a1c19"
              stroke="#d6d2c4"
              strokeWidth="0.5"
              strokeOpacity="0.28"
            />

            {/* Gaunt asymmetric cranium */}
            <path
              d="M 38 72 C 34 54 42 40 60 38 C 78 40 86 54 82 72 C 78 86 70 94 60 95 C 50 94 42 86 38 72 Z"
              fill="url(#stalker-body)"
              stroke="#d6d2c4"
              strokeWidth="0.5"
              strokeOpacity="0.2"
            />

            {/* Split fungal ridge down brow */}
            <path
              d="M 57 38 C 54 50 64 58 58 72"
              stroke="#8c1d1d"
              strokeWidth="1.4"
              strokeOpacity="0.7"
              fill="none"
            />

            {/* Hollow dark eye sockets with faint bone rim */}
            <ellipse cx="48" cy="64" rx="5.5" ry="6.5" fill="#040504" stroke="#d6d2c4" strokeWidth="0.4" strokeOpacity="0.25" />
            <ellipse cx="71" cy="62" rx="4.5" ry="5.5" fill="#040504" stroke="#d6d2c4" strokeWidth="0.4" strokeOpacity="0.2" />

            {/* Subtle pinprick glint deep inside one socket */}
            <circle cx="48" cy="64" r="1.1" fill="#d6d2c4" fillOpacity={hovered ? '0.85' : '0.4'} />

            {/* Slack jagged jaw shadow */}
            <path
              d="M 48 80 Q 60 76 72 81 Q 70 92 60 93 Q 50 92 48 80 Z"
              fill="#030403"
            />
            <path
              d="M 52 81 L 53 86 M 57 80 L 58 87 M 63 80 L 63 86 M 67 81 L 66 85"
              stroke="#d6d2c4"
              strokeWidth="0.8"
              strokeOpacity="0.35"
            />
          </g>
        </svg>
      </button>
    </div>
  );
}
