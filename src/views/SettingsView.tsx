import { useEffect, useState, type FormEvent } from 'react';
import { open } from '@tauri-apps/plugin-dialog';
import {
  CheckIcon,
  FolderIcon,
  RefreshIcon,
  SettingsIcon,
  TrashIcon,
  VisualizerIcon,
} from '@/components/icons/PixelIcons';
import { CartridgePanel } from '@/components/layout/CartridgePanel';
import { clearPlayHistory } from '@/lib/ipc';
import { THEME_PRESET_LIST } from '@/lib/themes';
import { useLibraryStore } from '@/stores/libraryStore';
import { useSettingsStore } from '@/stores/settingsStore';
import type { StageMode } from '@/types/music';

interface SettingsViewProps {
  onClose: () => void;
}

const STAGE_MODES: readonly StageMode[] = ['ruins', 'bars', 'wave', 'matrix', 'still'];

export function SettingsView({ onClose }: SettingsViewProps) {
  const appInfo = useSettingsStore((s) => s.appInfo);
  const settings = useSettingsStore((s) => s.settings);
  const themeAccent = useSettingsStore((s) => s.themeAccent);
  const setThemeAccent = useSettingsStore((s) => s.setThemeAccent);
  const stageMode = useSettingsStore((s) => s.stageMode);
  const setStageMode = useSettingsStore((s) => s.setStageMode);
  const visualizerParticles = useSettingsStore((s) => s.visualizerParticles);
  const setVisualizerParticles = useSettingsStore((s) => s.setVisualizerParticles);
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

  async function handleClearHistory() {
    if (!ipcAvailable) return;
    const deleted = await clearPlayHistory();
    setHistoryClearedCount(deleted);
    setConfirmClearHistory(false);
  }

  const settingEntries = Object.entries(settings);
  const closeToTrayEnabled = settings.close_to_tray === 'true';
  const notificationsEnabled = settings.notifications_enabled === 'true';
  const mprisBusName = appInfo?.mprisBusName ?? 'org.mpris.MediaPlayer2.moss';
  const mprisActive = appInfo?.mprisActive ?? false;

  return (
    <CartridgePanel
      title="SETTINGS"
      subtitle={appInfo ? `v${appInfo.version} · schema v${appInfo.schemaVersion}` : 'config'}
      Icon={SettingsIcon}
      onClose={onClose}
      headerActions={
        <button
          type="button"
          onClick={() => {
            void hydrate();
            void loadRoots();
          }}
          disabled={isLoading || !ipcAvailable}
          className="pixel-btn h-7 px-2.5 font-mono-tech text-[10px] uppercase"
        >
          <RefreshIcon size={11} />
          <span>{isLoading ? 'Syncing' : 'Refresh'}</span>
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        {!ipcAvailable && (
          <div className="pixel-frame bg-[var(--bg-base)] p-3 font-mono-tech text-xs text-[var(--text-secondary)]">
            Running outside Tauri desktop runtime. Launch via <code>npm run tauri dev</code> for
            live Rust ↔ SQLite IPC.
          </div>
        )}

        {(error || libraryError) && (
          <div
            role="alert"
            className="border-2 border-[var(--accent-secondary)] bg-[var(--accent-soft)] p-3 font-mono-tech text-xs text-[var(--text-primary)]"
          >
            {error ?? libraryError}
          </div>
        )}

        {/* Music Library Folders */}
        <div className="pixel-frame bg-[var(--bg-base)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
                MUSIC LIBRARY FOLDERS
              </h2>
              <p className="mt-1 font-mono-tech text-[11px] text-[var(--text-muted)]">
                Watched automatically for MP3, WAV, FLAC (1.5s debounce).
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void triggerScan()}
                disabled={!ipcAvailable || isScanning || roots.length === 0}
                className="pixel-btn h-8 px-3 font-mono-tech text-[10px] uppercase"
              >
                {isScanning ? 'Scanning…' : 'Rescan'}
              </button>
              <button
                type="button"
                onClick={() => void handleAddFolder()}
                disabled={!ipcAvailable}
                className="pixel-btn pixel-btn-accent h-8 px-3 font-mono-tech text-[10px] uppercase"
              >
                <FolderIcon size={12} />
                <span>Add Music Folder</span>
              </button>
            </div>
          </div>

          {isScanning && (
            <div className="mt-3 border-2 border-[var(--accent-primary)] bg-[var(--accent-soft)] px-3 py-2 font-mono-tech text-[11px] text-[var(--text-primary)]">
              {scanProgress
                ? `SCAN ${scanProgress.scanned}/${scanProgress.total} · +${scanProgress.added} · ~${scanProgress.updated} · -${scanProgress.removed} · !${scanProgress.skipped}`
                : 'Starting incremental scan…'}
            </div>
          )}

          {!isScanning && lastScanSummary && (
            <div className="mt-3 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 font-mono-tech text-[10px] text-[var(--text-muted)]">
              Last scan: +{lastScanSummary.added} · ~{lastScanSummary.updated} · -
              {lastScanSummary.removed} · !{lastScanSummary.skipped} ({lastScanSummary.durationMs}
              ms)
            </div>
          )}

          <div className="mt-3">
            {roots.length === 0 ? (
              <p className="font-mono-tech text-xs text-[var(--text-muted)]">
                No library folders added yet.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
                {roots.map((root) => (
                  <li
                    key={root.id}
                    className="flex items-center justify-between gap-3 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-mono-tech text-xs text-[var(--text-primary)]">
                        {root.path}
                      </div>
                      <div className="font-mono-tech text-[10px] text-[var(--text-muted)]">
                        {root.trackCount} track{root.trackCount === 1 ? '' : 's'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void removeRoot(root.id)}
                      className="pixel-btn h-7 px-2.5 font-mono-tech text-[10px] uppercase hover:border-[var(--accent-secondary)] hover:text-[var(--accent-primary)]"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Theme / Accent Color Presets */}
        <div className="pixel-frame bg-[var(--bg-base)] p-4">
          <div>
            <h2 className="font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
              THEME // COLOR
            </h2>
            <p className="mt-1 font-mono-tech text-[11px] text-[var(--text-muted)]">
              Applies instantly across UI accents and all 320×180 visualizer modes.
            </p>
          </div>
          <div
            role="radiogroup"
            aria-label="Theme color preset"
            className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3"
          >
            {THEME_PRESET_LIST.map((preset) => {
              const isActive = themeAccent === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  data-testid={`theme-card-${preset.id}`}
                  aria-checked={isActive}
                  onClick={() => void setThemeAccent(preset.id)}
                  className={`pixel-btn w-full justify-between px-3.5 py-3 text-left ${
                    isActive ? 'pixel-btn-active' : ''
                  }`}
                >
                  <span className="flex items-center gap-3">
                    {/* Crisp 2-tone pixel color block preview */}
                    <span
                      aria-hidden="true"
                      className="flex h-6 w-8 shrink-0 overflow-hidden border-2 border-[#2A2A33] bg-[#0A0A0C]"
                    >
                      <span className="h-full flex-1" style={{ backgroundColor: preset.primary }} />
                      <span className="h-full flex-1" style={{ backgroundColor: preset.secondary }} />
                    </span>
                    <span className="text-xs font-medium text-[var(--text-primary)]">
                      {preset.label}
                    </span>
                  </span>
                  {isActive && (
                    <span className="flex items-center gap-1 font-pixel text-[8px] uppercase text-[var(--accent-primary)]">
                      <CheckIcon size={11} />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Stage Visual Mode & Visualizer Particles */}
        <div className="pixel-frame bg-[var(--bg-base)] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <VisualizerIcon size={15} className="text-[var(--accent-primary)]" />
              <div>
                <h2 className="font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
                  VISUALIZER &amp; STAGE
                </h2>
                <p className="mt-1 font-mono-tech text-[11px] text-[var(--text-muted)]">
                  FFT halts automatically when paused, hidden, on a panel, or in STILL mode.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {STAGE_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => void setStageMode(m)}
                  aria-pressed={stageMode === m}
                  className={`pixel-btn h-7 px-2.5 font-pixel text-[8px] uppercase ${
                    stageMode === m ? 'pixel-btn-active text-[var(--accent-primary)]' : ''
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-3 border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Falling Pixel Particles
                </div>
                <p className="mt-0.5 font-mono-tech text-[10px] text-[var(--text-muted)]">
                  Show subtle reactive pixel snow/motes across RUINS, BARS, and MATRIX modes.
                </p>
              </div>
              <button
                type="button"
                data-testid="toggle-visualizer-particles"
                aria-pressed={visualizerParticles}
                onClick={() => void setVisualizerParticles(!visualizerParticles)}
                className={`pixel-btn h-7 min-w-[58px] px-3 font-pixel text-[8px] uppercase ${
                  visualizerParticles ? 'pixel-btn-active text-[var(--accent-primary)]' : ''
                }`}
              >
                {visualizerParticles ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>
        </div>

        {/* Desktop Integration (MPRIS2, Tray, Notifications) */}
        <div className="pixel-frame bg-[var(--bg-base)] p-4">
          <h2 className="font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
            DESKTOP INTEGRATION
          </h2>
          <div className="mt-3 flex flex-col divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
            <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Close to System Tray
                </div>
                <p className="mt-0.5 font-mono-tech text-[10px] text-[var(--text-muted)]">
                  Keep Moss running in the system tray when closing the main window.
                </p>
              </div>
              <button
                type="button"
                data-testid="toggle-close-to-tray"
                aria-pressed={closeToTrayEnabled}
                disabled={isSaving || !ipcAvailable}
                onClick={() =>
                  void updateSetting('close_to_tray', closeToTrayEnabled ? 'false' : 'true')
                }
                className={`pixel-btn h-7 min-w-[58px] px-3 font-pixel text-[8px] uppercase ${
                  closeToTrayEnabled ? 'pixel-btn-active text-[var(--accent-primary)]' : ''
                }`}
              >
                {closeToTrayEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5">
              <div>
                <div className="text-xs font-medium text-[var(--text-primary)]">
                  Desktop Track Notifications
                </div>
                <p className="mt-0.5 font-mono-tech text-[10px] text-[var(--text-muted)]">
                  Show notification on track change when Moss is unfocused.
                </p>
              </div>
              <button
                type="button"
                data-testid="toggle-notifications"
                aria-pressed={notificationsEnabled}
                disabled={isSaving || !ipcAvailable}
                onClick={() =>
                  void updateSetting(
                    'notifications_enabled',
                    notificationsEnabled ? 'false' : 'true',
                  )
                }
                className={`pixel-btn h-7 min-w-[58px] px-3 font-pixel text-[8px] uppercase ${
                  notificationsEnabled ? 'pixel-btn-active text-[var(--accent-primary)]' : ''
                }`}
              >
                {notificationsEnabled ? 'ON' : 'OFF'}
              </button>
            </div>

            <div
              data-testid="mpris-status-row"
              className="flex flex-wrap items-center justify-between gap-3 px-3 py-2.5 font-mono-tech text-[11px]"
            >
              <span className="text-[var(--text-muted)]">MPRIS2 D-BUS</span>
              <span
                className={
                  mprisActive ? 'text-[var(--accent-primary)]' : 'text-[var(--text-secondary)]'
                }
              >
                {mprisBusName} — {mprisActive ? 'Active' : 'Unavailable'}
              </span>
            </div>
          </div>
        </div>

        {/* Runtime & XDG Paths */}
        <div className="pixel-frame bg-[var(--bg-base)] p-4">
          <h2 className="font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
            RUNTIME &amp; XDG PATHS
          </h2>
          {appInfo ? (
            <dl className="mt-3 grid grid-cols-1 gap-2.5 font-mono-tech text-[11px] sm:grid-cols-2">
              <div>
                <dt className="text-[var(--text-muted)]">APP</dt>
                <dd className="text-[var(--text-primary)]">
                  {appInfo.name} v{appInfo.version} ({appInfo.platform})
                </dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">SCHEMA / FORMATS</dt>
                <dd className="text-[var(--text-primary)]">
                  v{appInfo.schemaVersion} · {appInfo.supportedFormats.join(', ')}
                </dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="text-[var(--text-muted)]">DB PATH</dt>
                <dd className="break-all text-[var(--text-primary)]">{appInfo.dbPath}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">CACHE DIR</dt>
                <dd className="break-all text-[var(--text-primary)]">{appInfo.cacheDir}</dd>
              </div>
              <div>
                <dt className="text-[var(--text-muted)]">CONFIG DIR</dt>
                <dd className="break-all text-[var(--text-primary)]">{appInfo.configDir}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 font-mono-tech text-xs text-[var(--text-muted)]">
              Backend info unavailable.
            </p>
          )}
        </div>

        {/* Persisted SQLite settings */}
        <div className="pixel-frame bg-[var(--bg-base)] p-4">
          <h2 className="font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
            SQLITE SETTINGS
          </h2>
          <form onSubmit={(e) => void handleSubmit(e)} className="mt-3 flex flex-wrap gap-2">
            <input
              type="text"
              value={settingKey}
              onChange={(e) => setSettingKey(e.target.value)}
              placeholder="Key"
              aria-label="Setting key"
              className="pixel-input h-8 min-w-[160px] flex-1 px-2.5 font-mono-tech text-xs"
            />
            <input
              type="text"
              value={settingValue}
              onChange={(e) => setSettingValue(e.target.value)}
              placeholder="Value"
              aria-label="Setting value"
              className="pixel-input h-8 min-w-[160px] flex-1 px-2.5 font-mono-tech text-xs"
            />
            <button
              type="submit"
              disabled={isSaving || !ipcAvailable || !settingKey.trim()}
              className="pixel-btn pixel-btn-accent h-8 px-4 font-mono-tech text-[10px] uppercase"
            >
              {isSaving ? 'Saving…' : 'Save'}
            </button>
          </form>

          {lastSavedKey && (
            <p className="mt-2 font-mono-tech text-[10px] text-[var(--text-muted)]">
              Saved <code>{lastSavedKey}</code> to SQLite.
            </p>
          )}

          <div className="pixel-rule-h my-3" />

          {settingEntries.length === 0 ? (
            <p className="font-mono-tech text-xs text-[var(--text-muted)]">
              No settings stored yet.
            </p>
          ) : (
            <ul className="divide-y divide-[var(--border-subtle)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
              {settingEntries.map(([key, value]) => (
                <li
                  key={key}
                  className="flex items-center justify-between px-3 py-1.5 font-mono-tech text-xs"
                >
                  <span className="text-[var(--text-muted)]">{key}</span>
                  <span className="text-[var(--text-primary)]">{value}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Listening History Maintenance */}
        <div className="pixel-frame flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-base)] p-4">
          <div>
            <h2 className="font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
              LISTENING HISTORY
            </h2>
            <p className="mt-1 font-mono-tech text-[11px] text-[var(--text-muted)]">
              Clears Recently Played and Most Played records from SQLite.
            </p>
          </div>
          {confirmClearHistory ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleClearHistory()}
                className="pixel-btn h-8 border-[var(--accent-secondary)] bg-[var(--accent-secondary)] px-3 font-mono-tech text-[10px] uppercase text-[var(--text-primary)]"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearHistory(false)}
                className="pixel-btn h-8 px-3 font-mono-tech text-[10px] uppercase"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearHistory(true)}
              disabled={!ipcAvailable}
              className="pixel-btn h-8 px-3 font-mono-tech text-[10px] uppercase hover:border-[var(--accent-secondary)] hover:text-[var(--accent-primary)]"
            >
              <TrashIcon size={12} />
              <span>Clear Listening History</span>
            </button>
          )}
          {historyClearedCount !== null && (
            <p className="w-full font-mono-tech text-[10px] text-[var(--text-muted)]">
              Cleared {historyClearedCount} history record{historyClearedCount === 1 ? '' : 's'}.
            </p>
          )}
        </div>
      </div>
    </CartridgePanel>
  );
}
