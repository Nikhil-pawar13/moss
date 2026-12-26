import { useEffect, useState, type FormEvent } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import { FolderIcon, RefreshIcon, TrashIcon, VisualizerIcon } from '@/components/icons/PixelIcons';
import { clearPlayHistory } from '@/lib/ipc';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import type { VisualizerMode } from '@/types/music';

const VISUALIZER_MODES: readonly VisualizerMode[] = ['bars', 'wave', 'matrix'];

export function SettingsView() {
  const appInfo = useSettingsStore((s) => s.appInfo);
  const settings = useSettingsStore((s) => s.settings);
  const visualizerEnabled = useSettingsStore((s) => s.visualizerEnabled);
  const visualizerMode = useSettingsStore((s) => s.visualizerMode);
  const setVisualizerEnabled = useSettingsStore((s) => s.setVisualizerEnabled);
  const setVisualizerMode = useSettingsStore((s) => s.setVisualizerMode);
  const ipcAvailable = useSettingsStore((s) => s.ipcAvailable);
  const isLoading = useSettingsStore((s) => s.isLoading);
  const isSaving = useSettingsStore((s) => s.isSaving);
  const error = useSettingsStore((s) => s.error);
  const lastSavedKey = useSettingsStore((s) => s.lastSavedKey);
  const hydrate = useSettingsStore((s) => s.hydrate);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  const roots = useLibraryStore((s) => s.roots);
  const isScanning = useLibraryStore((s) => s.isScanning);
  const scanProgress = useLibraryStore((s) => s.scanProgress);
  const lastScanSummary = useLibraryStore((s) => s.lastScanSummary);
  const libraryError = useLibraryStore((s) => s.error);
  const loadRoots = useLibraryStore((s) => s.loadRoots);
  const addRoot = useLibraryStore((s) => s.addRoot);
  const removeRoot = useLibraryStore((s) => s.removeRoot);
  const triggerScan = useLibraryStore((s) => s.triggerScan);

  const [settingKey, setSettingKey] = useState('startup_view');
  const [settingValue, setSettingValue] = useState('home');
  const [confirmClearHistory, setConfirmClearHistory] = useState(false);
  const [historyClearedCount, setHistoryClearedCount] = useState<number | null>(null);

  async function handleClearHistory() {
    if (!ipcAvailable) return;
    const deleted = await clearPlayHistory();
    setHistoryClearedCount(deleted);
    setConfirmClearHistory(false);
  }

  useEffect(() => {
    void hydrate();
    void loadRoots();
  }, [hydrate, loadRoots]);

  async function handleAddFolder() {
    if (!ipcAvailable) return;
    const selected = await open({
      directory: true,
      multiple: false,
      title: 'Select Music Folder',
    });
    if (typeof selected === 'string' && selected.trim()) {
      await addRoot(selected);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const ok = await updateSetting(settingKey, settingValue);
    if (ok) {
      setSettingValue('');
    }
  }

  const settingEntries = Object.entries(settings);

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="flex items-end justify-between border-b border-[var(--border-subtle)] pb-5">
        <div>
          <div className="mb-1 font-pixel text-[9px] uppercase text-[var(--accent-primary)]">
            SYSTEM // CONFIG
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
            Settings
          </h1>
          <p className="mt-1 font-mono-tech text-xs text-[var(--text-secondary)]">
            Library roots, visualizer defaults, XDG paths, and SQLite settings
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            void hydrate();
            void loadRoots();
          }}
          disabled={isLoading || !ipcAvailable}
          className="flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono-tech text-[11px] uppercase text-[var(--text-primary)] transition-colors hover:border-[var(--border-strong)] hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <RefreshIcon size={12} />
          <span>{isLoading ? 'Refreshing' : 'Refresh'}</span>
        </button>
      </header>

      {!ipcAvailable && (
        <div className="rounded-none border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--text-muted)]">
          Running outside the Tauri desktop runtime. Launch via{' '}
          <code className="font-[var(--font-mono)] text-[var(--text-primary)]">
            npm run tauri dev
          </code>{' '}
          to test live Rust ↔ SQLite IPC.
        </div>
      )}

      {(error || libraryError) && (
        <div
          role="alert"
          className="rounded-none border border-[var(--accent-secondary)] bg-[var(--accent-soft)] p-4 text-sm text-[var(--text-primary)]"
        >
          {error ?? libraryError}
        </div>
      )}

      {/* Music Library Folders */}
      <div className="rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
              Music Library Folders
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Watched automatically for MP3, WAV, and FLAC changes (1.5s debounce).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void triggerScan()}
              disabled={!ipcAvailable || isScanning || roots.length === 0}
              className="rounded-none border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isScanning ? 'Scanning…' : 'Rescan Library'}
            </button>
            <button
              type="button"
              onClick={() => void handleAddFolder()}
              disabled={!ipcAvailable}
              className="flex items-center gap-1.5 bg-[var(--accent-primary)] px-3.5 py-1.5 font-mono-tech text-[11px] font-medium uppercase text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <FolderIcon size={12} />
              <span>Add Music Folder</span>
            </button>
          </div>
        </div>

        {isScanning && (
          <div className="mt-4 rounded border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3 py-2 text-xs text-[var(--text-primary)]">
            {scanProgress
              ? `Scanning ${scanProgress.scanned} / ${scanProgress.total} · +${scanProgress.added} added · ${scanProgress.updated} updated · ${scanProgress.removed} removed · ${scanProgress.skipped} skipped`
              : 'Starting incremental scan…'}
          </div>
        )}

        {!isScanning && lastScanSummary && (
          <div className="mt-4 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-[var(--font-mono)] text-xs text-[var(--text-muted)]">
            Last scan: +{lastScanSummary.added} added · {lastScanSummary.updated} updated ·{' '}
            {lastScanSummary.removed} removed · {lastScanSummary.skipped} skipped (
            {lastScanSummary.durationMs}ms)
          </div>
        )}

        <div className="mt-4">
          {roots.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No library folders added yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {roots.map((root) => (
                <li
                  key={root.id}
                  className="flex items-center justify-between gap-3 rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-[var(--font-mono)] text-xs text-[var(--text-primary)]">
                      {root.path}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)]">
                      {root.trackCount} track{root.trackCount === 1 ? '' : 's'}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void removeRoot(root.id)}
                    className="rounded border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-muted)] transition-colors hover:border-[var(--accent-secondary)] hover:text-[var(--text-primary)]"
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* App Info from Rust backend */}
      <div className="rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
          Runtime &amp; XDG Paths
        </h2>
        {appInfo ? (
          <dl className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
            <div>
              <dt className="text-[var(--text-muted)]">App</dt>
              <dd className="mt-0.5 font-[var(--font-mono)] text-[var(--text-primary)]">
                {appInfo.name} v{appInfo.version} ({appInfo.platform})
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Schema Version</dt>
              <dd className="mt-0.5 font-[var(--font-mono)] text-[var(--text-primary)]">
                v{appInfo.schemaVersion} · Formats: {appInfo.supportedFormats.join(', ')}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--text-muted)]">Database Path</dt>
              <dd className="mt-0.5 break-all font-[var(--font-mono)] text-[var(--text-primary)]">
                {appInfo.dbPath}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Data Dir</dt>
              <dd className="mt-0.5 break-all font-[var(--font-mono)] text-[var(--text-primary)]">
                {appInfo.dataDir}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--text-muted)]">Cache Dir</dt>
              <dd className="mt-0.5 break-all font-[var(--font-mono)] text-[var(--text-primary)]">
                {appInfo.cacheDir}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--text-muted)]">Config Dir</dt>
              <dd className="mt-0.5 break-all font-[var(--font-mono)] text-[var(--text-primary)]">
                {appInfo.configDir}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="mt-3 text-sm text-[var(--text-muted)]">
            {isLoading ? 'Loading backend info…' : 'Backend info unavailable.'}
          </p>
        )}
      </div>

      {/* Persisted SQLite settings */}
      <div className="rounded-none border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <h2 className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
          SQLite Settings (`set_setting` / `get_settings`)
        </h2>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 flex flex-wrap gap-3">
          <input
            type="text"
            value={settingKey}
            onChange={(e) => setSettingKey(e.target.value)}
            placeholder="Key"
            aria-label="Setting key"
            className="min-w-[180px] flex-1 rounded-none border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 font-[var(--font-mono)] text-xs text-[var(--text-primary)]"
          />
          <input
            type="text"
            value={settingValue}
            onChange={(e) => setSettingValue(e.target.value)}
            placeholder="Value"
            aria-label="Setting value"
            className="min-w-[180px] flex-1 rounded-none border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 font-[var(--font-mono)] text-xs text-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={isSaving || !ipcAvailable || !settingKey.trim()}
            className="rounded-none bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? 'Saving…' : 'Save Setting'}
          </button>
        </form>

        {lastSavedKey && (
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Saved{' '}
            <code className="font-[var(--font-mono)] text-[var(--text-primary)]">
              {lastSavedKey}
            </code>{' '}
            to SQLite.
          </p>
        )}

        <div className="mt-5 border-t border-[var(--border-subtle)] pt-4">
          {settingEntries.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)]">No settings stored yet.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {settingEntries.map(([key, value]) => (
                <li
                  key={key}
                  className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-[var(--font-mono)] text-xs"
                >
                  <span className="text-[var(--text-muted)]">{key}</span>
                  <span className="text-[var(--text-primary)]">{value}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Visualizer Preferences */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <VisualizerIcon size={15} className="text-[var(--accent-primary)]" />
            <div>
              <h2 className="font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
                Audio Visualizer Defaults
              </h2>
              <p className="mt-1 text-xs text-[var(--text-muted)]">
                FFT runs only inside Now Playing when enabled, playing, and window is visible.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void setVisualizerEnabled(!visualizerEnabled)}
              aria-pressed={visualizerEnabled}
              className={`border px-3 py-1.5 font-pixel text-[9px] uppercase transition-colors ${
                visualizerEnabled
                  ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] text-[var(--text-primary)]'
                  : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
              }`}
            >
              {visualizerEnabled ? 'ENABLED' : 'OFF'}
            </button>

            <div className="flex border border-[var(--border-subtle)] bg-[var(--bg-base)]">
              {VISUALIZER_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => void setVisualizerMode(m)}
                  className={`px-2.5 py-1.5 font-pixel text-[9px] uppercase transition-colors ${
                    visualizerMode === m
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Maintenance: Listening History */}
      <div className="border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
              Listening History Maintenance
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              Clears Recently Played and Most Played records from SQLite.
            </p>
          </div>
          {confirmClearHistory ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleClearHistory()}
                className="bg-[var(--accent-secondary)] px-3 py-1.5 font-mono-tech text-[11px] font-medium uppercase text-[var(--text-primary)]"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearHistory(false)}
                className="border border-[var(--border-subtle)] px-3 py-1.5 font-mono-tech text-[11px] uppercase text-[var(--text-muted)]"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearHistory(true)}
              disabled={!ipcAvailable}
              className="flex items-center gap-1.5 border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 font-mono-tech text-[11px] uppercase text-[var(--text-primary)] hover:border-[var(--accent-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <TrashIcon size={12} />
              <span>Clear Listening History</span>
            </button>
          )}
        </div>
        {historyClearedCount !== null && (
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Cleared {historyClearedCount} history record{historyClearedCount === 1 ? '' : 's'}.
          </p>
        )}
      </div>
    </section>
  );
}
