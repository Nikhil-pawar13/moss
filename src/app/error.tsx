'use client';

import { useEffect } from 'react';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('App Error caught:', error);
  }, [error]);

  return (
    <div className="fixed inset-0 bg-qz-bg flex flex-col items-center justify-center p-6 text-center font-mono text-bone select-none z-[9999]">
      <div className="p-6 border border-moss-dim/60 rounded-sm bg-qz-surface/95 max-w-md shadow-2xl backdrop-blur-md">
        <p className="text-rust font-bold mb-2 tracking-widest">[ TRANSMISSION RECOVERING ]</p>
        <p className="text-xs text-bone/75 mb-4 leading-relaxed">
          Signal interrupted by atmospheric interference. Restoring the broadcast...
        </p>
        <button
          onClick={() => reset()}
          className="px-5 py-2.5 bg-qz-elevated hover:bg-moss-dim/30 border border-moss/60 text-moss-bright text-xs font-bold rounded-xs transition-colors"
        >
          RECONNECT RECEIVER
        </button>
      </div>
    </div>
  );
}
