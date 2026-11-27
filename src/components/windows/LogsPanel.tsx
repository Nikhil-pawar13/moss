'use client';

import { useEffect, useState } from 'react';
import { usePlayer } from '@/context/PlayerContext';
import { useEnvironment } from '@/context/EnvironmentContext';
import { playTuningStatic } from '@/hooks/useAmbientAudio';

type LogsTab = 'archive' | 'notes';

interface FieldNote {
  id: string;
  timestamp: string;
  trackLabel: string;
  body: string;
}

const NOTES_STORAGE_KEY = 'moss_field_notes';

interface LogsContentProps {
  onCorruptDecrypt?: () => void;
}

export function LogsContent({ onCorruptDecrypt }: LogsContentProps) {
  const { currentTrack, signalShield } = usePlayer();
  const { secretLogUnlocked } = useEnvironment();
  const [subTab, setSubTab] = useState<LogsTab>('archive');
  const [decryptedIds, setDecryptedIds] = useState<Record<string, boolean>>({});
  const [waterText, setWaterText] = useState('');

  // Field Notes state
  const [notes, setNotes] = useState<FieldNote[]>([]);
  const [draft, setDraft] = useState('');
  const [notesLoaded, setNotesLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch('/water.txt')
      .then((res) => res.text())
      .then((text) => {
        if (active) setWaterText(text);
      })
      .catch(() => {
        if (active) setWaterText('archive file unreadable...');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(NOTES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setNotes(parsed);
      }
    } catch {
      // ignore storage errors
    } finally {
      setNotesLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!notesLoaded) return;
    try {
      localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
    } catch {
      // ignore storage errors
    }
  }, [notes, notesLoaded]);

  const handleDecrypt = (id: string, isCorrupted = false) => {
    if (decryptedIds[id]) return;
    playTuningStatic();
    setDecryptedIds((prev) => ({ ...prev, [id]: true }));
    if (isCorrupted && !signalShield) {
      onCorruptDecrypt?.();
    }
  };

  const handleAddNote = (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;

    const now = new Date();
    const ist = new Date(
      now.getTime() + 5.5 * 60 * 60 * 1000 + now.getTimezoneOffset() * 60 * 1000
    );
    const stamp = `${String(ist.getHours()).padStart(2, '0')}:${String(
      ist.getMinutes()
    ).padStart(2, '0')} IST`;

    const entry: FieldNote = {
      id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timestamp: stamp,
      trackLabel: currentTrack ? currentTrack.title : 'OFFLINE',
      body: trimmed,
    };

    setNotes((prev) => [entry, ...prev]);
    setDraft('');
  };

  const handleDeleteNote = (id: string) => {
    setNotes((prev) => prev.filter((n) => n.id !== id));
  };

  return (
    <div className="flex flex-col font-mono text-xs">
      {/* Sub-tab bar */}
      <div className="px-2.5 py-2 border-b border-moss-dim/40 bg-qz-bg/70 flex items-center gap-1.5">
        <button
          onClick={() => setSubTab('archive')}
          className={`flex-1 py-1 px-2 text-[11px] uppercase tracking-wider rounded-xs border transition-colors ${
            subTab === 'archive'
              ? 'bg-moss/20 border-moss text-moss-bright font-semibold'
              : 'bg-qz-bg/50 border-moss-dim/45 text-bone/65 hover:text-bone hover:border-moss/60'
          }`}
        >
          ARCHIVE
        </button>
        <button
          onClick={() => setSubTab('notes')}
          className={`flex-1 py-1 px-2 text-[11px] uppercase tracking-wider rounded-xs border transition-colors ${
            subTab === 'notes'
              ? 'bg-moss/20 border-moss text-moss-bright font-semibold'
              : 'bg-qz-bg/50 border-moss-dim/45 text-bone/65 hover:text-bone hover:border-moss/60'
          }`}
        >
          FIELD NOTES ({notes.length})
        </button>
      </div>

      {subTab === 'archive' ? (
        <div className="p-3.5 flex flex-col gap-3 text-bone/85 leading-relaxed">
          {/* Classified Wall Entry (Unlocked via Flashlight Sweep) */}
          {secretLogUnlocked && (
            <div className="p-2.5 bg-moss/10 border border-moss-bright/65 rounded-xs space-y-2 shadow-[0_0_16px_rgba(143,174,121,0.12)]">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] text-moss-bright font-semibold">
                  [ ENTRY // WALL-04 ]
                </p>
                <span className="px-1.5 py-0.5 bg-moss/20 border border-moss/50 rounded-xs text-[8px] text-moss-bright tracking-wider uppercase">
                  RECOVERED VIA OPTICAL SWEEP
                </span>
              </div>
              <p className="text-[11px] text-bone/85">
                Scratched beneath peeling paint behind the stage bulkhead: &ldquo;108.0 MHz is not an automated relay. They sealed the upper balcony in &apos;04 while the reel was still spinning.&rdquo;
              </p>
              {decryptedIds['wall-04'] ? (
                <p className="p-2 bg-qz-bg/85 border border-moss/50 rounded-xs text-[11px] text-moss-bright">
                  DECRYPTED: Quarantine Command stopped polling QZ-07 after Week 9. If you hear rhythmic clicks between tracks on Damaged Cassette mode, kill the auxiliary lamp and cut carrier power immediately.
                </p>
              ) : (
                <button
                  onClick={() => handleDecrypt('wall-04')}
                  className="w-full py-1.5 px-2 bg-qz-elevated hover:bg-moss-dim/25 border border-moss/60 text-left text-[11px] text-rust tracking-wider rounded-xs transition-colors flex items-center justify-between"
                >
                  <span>ARCHIVE KEY #04 // ██████████</span>
                  <span className="text-moss-bright">[DECRYPT]</span>
                </button>
              )}
            </div>
          )}

          {/* Entry 01 */}
          <div className="p-2.5 bg-qz-bg/65 border border-moss-dim/40 rounded-xs space-y-2">
            <p className="text-[11px] text-moss-bright font-semibold">
              [ AUDITORIUM LOG // ENTRY 04-2004 ]
            </p>
            <p className="text-[11px]">
              The auditorium ceiling caved in years ago. Sunlight and moss filter through the jagged concrete rafters.
            </p>
            <p className="text-[11px]">
              Ferns climb the brick walls where concert posters used to hang. A broken Sony CRT flickers on the stage edge, humming on residual generator power.
            </p>
            <p className="text-[11px] text-rust font-semibold">
              Someone left the cassette rolling. The music never stopped.
            </p>
          </div>

          {/* Entry 02: Redacted FEDRA Signal */}
          <div className="p-2.5 bg-qz-bg/65 border border-moss-dim/40 rounded-xs space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-moss-bright font-semibold">
                [ QZ-07 PATROL // SECTOR B ]
              </p>
              <span className="text-[9px] text-moss-dim">OCT 14, 2004</span>
            </div>
            <p className="text-[11px]">
              West stairwell flooded past knee depth. Generator relay keeps kicking back online whenever the rain picks up.
            </p>
            {decryptedIds['sector-b'] ? (
              <p className="p-2 bg-moss/10 border border-moss/40 rounded-xs text-[11px] text-moss-bright">
                DECRYPTED: Two runners trapped behind Stage Door 3. Do NOT cut power to the PA amp — the hum keeps them away from the booth hatch.
              </p>
            ) : (
              <button
                onClick={() => handleDecrypt('sector-b')}
                className="w-full py-1.5 px-2 bg-qz-elevated hover:bg-moss-dim/25 border border-moss-dim/60 hover:border-moss text-left text-[11px] text-rust tracking-wider rounded-xs transition-colors flex items-center justify-between"
              >
                <span>████████████ // ENCRYPTED</span>
                <span className="text-moss-bright">[DECRYPT]</span>
              </button>
            )}
          </div>

          {/* Entry 03: Recovered water.txt */}
          <div className="p-2.5 bg-qz-bg/65 border border-moss-dim/40 rounded-xs space-y-1.5">
            <p className="text-[11px] text-moss-bright font-semibold">
              [ RECOVERED DISK // WATER.TXT ]
            </p>
            <pre className="text-[11px] text-bone/75 whitespace-pre-wrap font-mono leading-relaxed">
              {waterText || 'checking archive disk...'}
            </pre>
          </div>

          {/* Entry 04: Final Corrupted Transmission */}
          <div className="p-2.5 bg-qz-bg/75 border border-blood/45 rounded-xs space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-[11px] text-rust font-semibold">
                [ ENTRY 09 // CORRUPTED CARRIER ]
              </p>
              <span className="text-[9px] text-blood">ERR_CRC</span>
            </div>
            {decryptedIds['corrupt-09'] ? (
              <p className="p-2 bg-blood/15 border border-blood/50 rounded-xs text-[11px] text-bone">
                DECRYPTED: You are not tuning a radio. The transmitter is inside the auditorium ventilation shaft. Something is mimicking the click track.
              </p>
            ) : (
              <button
                onClick={() => handleDecrypt('corrupt-09', true)}
                className="w-full py-1.5 px-2 bg-blood/15 hover:bg-blood/30 border border-blood/60 text-left text-[11px] text-bone tracking-wider rounded-xs transition-colors flex items-center justify-between"
              >
                <span>SIGNAL ANOMALY // 0x7F3A</span>
                <span className="text-rust font-semibold">[DECRYPT]</span>
              </button>
            )}
          </div>

          {!secretLogUnlocked && (
            <div className="p-2 bg-qz-bg/50 border border-dashed border-moss-dim/55 rounded-xs text-[10px] text-moss-dim tracking-wider text-center">
              [1 HIDDEN TRANSMISSION DETECTED IN SECTOR — SWEEP WALLS WITH FLASHLIGHT (F)]
            </div>
          )}
        </div>
      ) : (
        <div className="p-3.5 flex flex-col gap-3">
          {/* New note composer */}
          <form onSubmit={handleAddNote} className="flex flex-col gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleAddNote();
                }
              }}
              rows={3}
              placeholder="Log field observation, frequencies, or timestamped thoughts..."
              className="w-full p-2.5 bg-qz-bg border border-moss-dim/55 focus:border-moss rounded-xs text-xs text-bone placeholder:text-moss-dim focus:outline-none resize-none"
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-moss-dim truncate">
                TAPE: {currentTrack?.title || 'NONE'}
              </span>
              <button
                type="submit"
                disabled={!draft.trim()}
                className="px-3 py-1 bg-moss/20 hover:bg-moss/30 disabled:opacity-40 border border-moss/60 text-moss-bright text-[11px] uppercase tracking-wider rounded-xs transition-colors flex-shrink-0"
              >
                [+ LOG ENTRY]
              </button>
            </div>
          </form>

          {/* Saved Notes List */}
          <div className="flex flex-col gap-2 pt-2 border-t border-moss-dim/35">
            {notes.length === 0 ? (
              <p className="text-center text-[11px] text-bone/45 py-4">
                No field notes recorded yet.
              </p>
            ) : (
              notes.map((note) => (
                <div
                  key={note.id}
                  className="p-2.5 bg-qz-bg/70 border border-moss-dim/40 rounded-xs flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px] text-moss-dim">
                    <span className="truncate">
                      {note.timestamp} // {note.trackLabel}
                    </span>
                    <button
                      onClick={() => handleDeleteNote(note.id)}
                      className="text-[11px] text-bone/65 hover:text-rust transition-colors px-1"
                      title="Delete note"
                    >
                      [DEL]
                    </button>
                  </div>
                  <p className="text-[11px] text-bone/85 whitespace-pre-wrap break-words">
                    {note.body}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
