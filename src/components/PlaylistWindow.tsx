'use client';

import React, { useRef, useState } from 'react';
import { usePlayer, type TapeFilter } from '@/context/PlayerContext';
import { useRoom } from '@/context/RoomContext';

const FILTERS: Array<{ id: TapeFilter; label: string }> = [
  { id: 'all', label: 'ALL' },
  { id: 'local', label: 'MY TAPES' },
  { id: 'demo', label: 'QZ DEMO' },
];

const FOLDER_INPUT_ATTRS = {
  webkitdirectory: '',
  directory: '',
} as React.InputHTMLAttributes<HTMLInputElement>;

export function PlaylistContent() {
  const {
    tracks,
    filteredTracks,
    tapeFilter,
    setTapeFilter,
    currentTrack,
    isPlaying,
    isImporting,
    importStatus,
    isControlsLocked,
    playTrack,
    importAudioFiles,
    removeSavedTrack,
    removeRoomTrack,
  } = usePlayer();
  const {
    inRoom,
    isGuestLocked,
    isUploadingRoomTrack,
    uploadProgressPct,
    uploadStatusText,
    uploadRoomAudioFiles,
  } = useRoom();

  const lockedForGuest = isControlsLocked || isGuestLocked;
  const uploadBusy = isImporting || isUploadingRoomTrack;

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const localCount = tracks.filter((t) => !t.isBuiltIn).length;
  const demoCount = tracks.filter((t) => t.isBuiltIn).length;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0 && !lockedForGuest) {
      if (inRoom) {
        await uploadRoomAudioFiles(files);
      } else {
        await importAudioFiles(files);
      }
    }
    e.target.value = '';
  };

  const handleDropHighlightEnd = () => {
    setDragOver(false);
  };

  return (
    <div className="flex flex-col font-mono">
      {/* Upload CTA + Multi-file / Folder + Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => {
          setDragOver(false);
        }}
        onDrop={handleDropHighlightEnd}
        className={`p-2.5 border-b border-moss-dim/40 transition-colors ${
          dragOver ? 'bg-moss/20 border-moss' : 'bg-qz-bg/65'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.wav,.ogg,.flac,.m4a,.opus,.aac,audio/*"
          multiple
          className="hidden"
          onChange={handleFileChange}
        />

        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={handleFileChange}
          {...FOLDER_INPUT_ATTRS}
        />

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={uploadBusy || lockedForGuest}
            title={lockedForGuest ? 'HOST LOCKED' : undefined}
            onClick={() => fileInputRef.current?.click()}
            className="py-2 px-2 bg-moss/15 hover:bg-moss/25 border border-dashed border-moss/65 hover:border-moss-bright text-moss-bright text-[11px] font-semibold tracking-wider uppercase rounded-xs transition-colors flex items-center justify-center disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span>
              {isUploadingRoomTrack
                ? 'UPLOADING...'
                : isImporting
                  ? 'SPLICING...'
                  : inRoom
                    ? '[+ SHARE FILES]'
                    : '[+ ADD FILES]'}
            </span>
          </button>

          <button
            type="button"
            disabled={uploadBusy || lockedForGuest}
            title={lockedForGuest ? 'HOST LOCKED' : undefined}
            onClick={() => folderInputRef.current?.click()}
            className="py-2 px-2 bg-qz-elevated/80 hover:bg-moss/20 border border-dashed border-moss-dim/70 hover:border-moss-bright text-bone/85 hover:text-moss-bright text-[11px] font-semibold tracking-wider uppercase rounded-xs transition-colors flex items-center justify-center disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <span>{inRoom ? '[+ SHARE FOLDER]' : '[+ ADD FOLDER]'}</span>
          </button>
        </div>

        <p className="mt-1.5 text-[10px] text-moss-dim text-center uppercase tracking-wider">
          {lockedForGuest
            ? 'HOST LOCKED // GUEST UPLOADS DISABLED'
            : dragOver
              ? inRoom
                ? 'RELEASE TO UPLOAD TO ROOM TAPE'
                : 'RELEASE TO SPLICE INTO ARCHIVE'
              : inRoom
                ? 'MP3 • FLAC • OPUS • WAV • OGG • M4A // MAX 45 MB SHARED'
                : 'MP3 • FLAC • OPUS • WAV • OGG • M4A // OR DROP FOLDER'}
        </p>

        {isUploadingRoomTrack && (
          <div className="mt-1.5 px-2 py-1.5 bg-qz-elevated border border-amber-400/50 rounded-xs space-y-1">
            <div className="flex items-center justify-between text-[10px] text-amber-300">
              <span className="truncate">{uploadStatusText || 'UPLOADING TO ROOM TAPE...'}</span>
              <span className="tabular-nums ml-2">{uploadProgressPct}%</span>
            </div>
            <div className="h-1 w-full bg-black/50 overflow-hidden rounded-xs">
              <div
                className="h-full bg-amber-400 transition-all duration-150"
                style={{ width: `${Math.max(4, uploadProgressPct)}%` }}
              />
            </div>
          </div>
        )}

        {importStatus && !isUploadingRoomTrack && (
          <p className="mt-1.5 px-2 py-1 bg-qz-elevated border border-moss/40 rounded-xs text-[10px] text-moss-bright text-center truncate">
            {importStatus}
          </p>
        )}
      </div>

      {/* Filter tabs */}
      <div className="px-2 py-1.5 border-b border-moss-dim/40 bg-qz-bg/50 flex items-center gap-1">
        {FILTERS.map((f) => {
          const active = tapeFilter === f.id;
          const count =
            f.id === 'all' ? tracks.length : f.id === 'local' ? localCount : demoCount;
          return (
            <button
              key={f.id}
              onClick={() => setTapeFilter(f.id)}
              className={`flex-1 py-1 px-1.5 text-[11px] uppercase tracking-wider rounded-xs border transition-colors whitespace-nowrap ${
                active
                  ? 'bg-moss/20 border-moss text-moss-bright font-semibold'
                  : 'bg-qz-bg/40 border-moss-dim/40 text-bone/65 hover:text-bone hover:border-moss/60'
              }`}
            >
              {f.label} ({count})
            </button>
          );
        })}
      </div>

      {/* Track List */}
      <div className="overflow-y-auto moss-scrollbar p-1.5 space-y-0.5 max-h-[calc(100vh-290px)] md:max-h-[calc(100vh-250px)]">
        {filteredTracks.length === 0 ? (
          <div className="p-6 text-center text-xs text-bone/50 leading-relaxed">
            No local tapes spliced yet.
            <br />
            <span className="text-moss/80">
              Use [+ ADD FILES], [+ ADD FOLDER], or drop audio anywhere.
            </span>
          </div>
        ) : (
          filteredTracks.map((track, displayIdx) => {
            const globalIdx = tracks.findIndex((t) => t.id === track.id);
            const isCurrent = currentTrack?.id === track.id;

            return (
              <div
                key={track.id}
                onClick={() => {
                  if (lockedForGuest) return;
                  if (globalIdx !== -1) playTrack(globalIdx);
                }}
                role="button"
                tabIndex={lockedForGuest ? -1 : 0}
                title={lockedForGuest ? 'HOST LOCKED' : undefined}
                onKeyDown={(e) => {
                  if (lockedForGuest) return;
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    if (globalIdx !== -1) playTrack(globalIdx);
                  }
                }}
                className={`group w-full flex items-center gap-2 px-2 py-1.5 text-left rounded-xs transition-colors ${
                  lockedForGuest ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'
                } ${
                  isCurrent
                    ? 'bg-moss/15 border-l-2 border-moss-bright text-moss-bright'
                    : lockedForGuest
                      ? 'border-l-2 border-transparent text-bone/75'
                      : 'hover:bg-qz-elevated/80 border-l-2 border-transparent text-bone/80'
                }`}
              >
                <span
                  className={`text-[10px] w-4 text-right tabular-nums flex-shrink-0 ${
                    isCurrent ? 'text-moss-bright font-semibold' : 'text-moss-dim'
                  }`}
                >
                  {String(displayIdx + 1).padStart(2, '0')}
                </span>

                {/* Cover Art Thumbnail when embedded */}
                {track.coverUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={track.coverUrl}
                    alt={track.album || track.title}
                    className="w-7 h-7 rounded-xs object-cover border border-moss-dim/55 flex-shrink-0"
                  />
                )}

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <p
                      className={`text-xs truncate ${
                        isCurrent ? 'text-moss-bright font-medium' : 'text-bone'
                      }`}
                    >
                      {track.title}
                    </p>
                    {track.isRoomTrack && (
                      <span className="px-1 py-px text-[8px] rounded-xs border border-amber-400/50 bg-amber-500/10 text-amber-300 flex-shrink-0">
                        SHARED // {track.uploadedBy || 'RUNNER'}
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-bone/55 truncate">
                    {track.artist}
                    {track.album ? ` · ${track.album}` : ''}
                  </p>
                </div>

                {/* Live Mini-Bars on Active Track */}
                {isCurrent && (
                  <span
                    className={`flex items-end gap-0.5 h-4 flex-shrink-0 ${
                      isPlaying ? '' : 'eq-paused'
                    }`}
                    aria-hidden="true"
                  >
                    <span className="eq-bar eq-bar-1" />
                    <span className="eq-bar eq-bar-2" />
                    <span className="eq-bar eq-bar-3" />
                  </span>
                )}

                {/* Format / Source Badge */}
                <span
                  className={`px-1 py-0.5 text-[8px] rounded-xs border flex-shrink-0 ${
                    track.sourceKind === 'synth'
                      ? 'border-moss-dim/50 bg-qz-bg text-moss'
                      : track.sourceKind === 'archive'
                      ? 'border-moss/60 bg-moss/10 text-moss-bright'
                      : 'border-rust/50 bg-rust/10 text-rust'
                  }`}
                >
                  {track.formatBadge}
                </span>

                {/* Duration */}
                <span className="text-[10px] text-moss-dim tabular-nums flex-shrink-0">
                  {track.duration}
                </span>

                {/* Delete button for user-uploaded or shared room tracks */}
                {!track.isBuiltIn && (
                  <button
                    type="button"
                    disabled={lockedForGuest}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (lockedForGuest) return;
                      if (track.isRoomTrack) {
                        removeRoomTrack(track.id);
                      } else {
                        removeSavedTrack(track.id);
                      }
                    }}
                    className="px-1.5 py-0.5 text-xs leading-none text-bone/65 hover:text-rust hover:bg-blood/20 rounded-xs transition-colors flex-shrink-0 disabled:opacity-35 disabled:cursor-not-allowed"
                    title={lockedForGuest ? 'HOST LOCKED' : 'Delete saved tape'}
                    aria-label={`Delete ${track.title}`}
                  >
                    ×
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export default PlaylistContent;
