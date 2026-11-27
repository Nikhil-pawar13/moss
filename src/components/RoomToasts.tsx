'use client';

import React from 'react';
import { useRoom } from '@/context/RoomContext';
import { usePlayer } from '@/context/PlayerContext';

export default function RoomToasts() {
  const { inRoom, roomToasts, tapToSyncPending } = useRoom();
  const { unlockAudio, playbackToast } = usePlayer();

  if (!inRoom && !playbackToast) return null;

  return (
    <div
      className="fixed bottom-16 left-1/2 -translate-x-1/2 z-40 pointer-events-none flex flex-col items-center gap-1.5 max-w-[92vw]"
      aria-live="polite"
    >
      {inRoom && tapToSyncPending && (
        <button
          type="button"
          onClick={() => unlockAudio()}
          className="pointer-events-auto border border-amber-400/75 bg-slate-950/90 px-3 py-1 text-[10px] font-mono tracking-wider text-amber-300 shadow-lg hover:bg-amber-500/20 transition-colors cursor-pointer"
        >
          AUDIO LOCKED BY BROWSER // TAP TO SYNC ROOM PLAYBACK
        </button>
      )}

      {playbackToast && (
        <div className="border border-moss/60 bg-slate-950/90 px-3 py-1 text-[10px] font-mono tracking-wider text-moss-bright shadow-md">
          {playbackToast}
        </div>
      )}

      {inRoom &&
        roomToasts.map((toast) => (
          <div
            key={toast.id}
            className="border border-moss/55 bg-slate-950/88 px-3 py-1 text-[10px] font-mono tracking-wider text-bone shadow-md backdrop-blur-xs"
          >
            {toast.text}
          </div>
        ))}
    </div>
  );
}
