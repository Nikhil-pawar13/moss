'use client';

import { useState, useEffect } from 'react';

export default function ShutDown({ onReturn }: { onReturn: () => void }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setVisible(true), 100);
    return () => clearTimeout(t);
  }, []);

  return (
    <div
      className={`fixed inset-0 bg-qz-bg z-[90] flex items-center justify-center cursor-pointer transition-opacity duration-1000 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
      onClick={onReturn}
    >
      <div className="text-center px-8">
        <p className="text-lg md:text-2xl text-bone/65 tracking-wider leading-relaxed font-mono">
          keep hope someone will find you
        </p>
        <p className="mt-8 text-moss-dim text-xs font-mono uppercase tracking-widest">
          click anywhere to reconnect
        </p>
      </div>
    </div>
  );
}
