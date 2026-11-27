'use client';

import { useEffect, useState } from 'react';
import MossMark from '@/components/MossMark';

export default function BootScreen({ onDone }: { onDone: () => void }) {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          clearInterval(interval);
          return 100;
        }
        return p + Math.random() * 8 + 2;
      });
    }, 80);
    const timeout = setTimeout(onDone, 3200);
    return () => {
      clearInterval(interval);
      clearTimeout(timeout);
    };
  }, [onDone]);

  return (
    <div
      className="fixed inset-0 bg-qz-bg z-[9999] flex flex-col items-center justify-center cursor-pointer px-6"
      onClick={onDone}
    >
      <div className="mb-8 text-left font-mono max-w-sm w-full">
        <p className="text-moss-dim text-xs mb-1">FEDRA TERMINAL BIOS v2.04 ... OK</p>
        <p className="text-moss-dim text-xs mb-1">scanning quarantine frequencies...</p>
        <p className="text-moss text-xs mb-1">carrier lock: MOSS // QZ-07 on 98.4 MHz</p>
        <p className="text-bone/80 text-xs mb-3">mounting auditorium receiver...</p>
      </div>

      <div className="mb-3 drop-shadow-[0_0_18px_rgba(200,162,200,0.38)]">
        <MossMark size={56} />
      </div>

      <h1 className="stencil-title text-5xl md:text-7xl tracking-tight text-bone font-bold font-display uppercase mb-6">
        MOSS
      </h1>

      <div className="w-64 md:w-80 h-2 bg-qz-surface rounded-xs overflow-hidden border border-moss-dim/60">
        <div
          className="h-full transition-all duration-100 bg-moss-bright"
          style={{ width: `${Math.min(progress, 100)}%` }}
        />
      </div>

      <p className="mt-4 text-moss text-xs font-mono">
        {progress < 100 ? 'initializing...' : 'signal locked'}
      </p>
      <p className="mt-6 text-moss-dim text-[10px] font-mono uppercase tracking-wider">
        click anywhere to skip
      </p>
    </div>
  );
}
