'use client';

import MossMark from '@/components/MossMark';

export default function Screensaver({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      className="fixed inset-0 bg-qz-bg z-[80] cursor-pointer"
      onClick={onDismiss}
      onMouseMove={onDismiss}
      onKeyDown={onDismiss}
      onTouchStart={onDismiss}
      tabIndex={0}
    >
      <div className="screensaver-text stencil-title flex items-center gap-3 text-bone/80 text-4xl md:text-6xl font-display font-bold uppercase tracking-tight">
        <MossMark size={42} className="flex-shrink-0 drop-shadow-[0_0_14px_rgba(200,162,200,0.35)]" />
        <span>MOSS // QZ-07</span>
      </div>

      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="absolute w-1 h-1 bg-moss/30 rounded-full"
            style={{
              left: `${18 + i * 14}%`,
              top: `${30 + i * 10}%`,
              animation: `float-up ${10 + i * 3}s linear infinite`,
              animationDelay: `${i * 1.8}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}
