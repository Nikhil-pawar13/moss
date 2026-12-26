import { useEffect, useState, type FormEvent } from 'react';
import { useSettingsStore } from '@/stores/settingsStore';

export function SettingsView() {
  const appInfo = useSettingsStore((s) => s.appInfo);
  const settings = useSettingsStore((s) => s.settings);
  const ipcAvailable = useSettingsStore((s) => s.ipcAvailable);
  const isLoading = useSettingsStore((s) => s.isLoading);
  const isSaving = useSettingsStore((s) => s.isSaving);
  const error = useSettingsStore((s) => s.error);
  const lastSavedKey = useSettingsStore((s) => s.lastSavedKey);
  const hydrate = useSettingsStore((s) => s.hydrate);
  const updateSetting = useSettingsStore((s) => s.updateSetting);

  const [settingKey, setSettingKey] = useState('startup_view');
  const [settingValue, setSettingValue] = useState('home');

  useEffect(() => {
    void hydrate();
  }, [hydrate]);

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
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Settings
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            End-to-end verification for Tauri IPC (`get_app_info`, `get_settings`, `set_setting`).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void hydrate()}
          disabled={isLoading || !ipcAvailable}
          className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-elevated)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLoading ? 'Refreshing…' : 'Refresh'}
        </button>
      </header>

      {!ipcAvailable && (
        <div className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] p-4 text-sm text-[var(--text-muted)]">
          Running outside the Tauri desktop runtime. Launch via <code className="font-[var(--font-mono)] text-[var(--text-primary)]">cargo tauri dev</code> to test live Rust ↔ SQLite IPC.
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--accent-secondary)] bg-[var(--accent-soft)] p-4 text-sm text-[var(--text-primary)]"
        >
          {error}
        </div>
      )}

      {/* App Info from Rust backend */}
      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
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
      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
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
            className="min-w-[180px] flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 font-[var(--font-mono)] text-xs text-[var(--text-primary)]"
          />
          <input
            type="text"
            value={settingValue}
            onChange={(e) => setSettingValue(e.target.value)}
            placeholder="Value"
            aria-label="Setting value"
            className="min-w-[180px] flex-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 font-[var(--font-mono)] text-xs text-[var(--text-primary)]"
          />
          <button
            type="submit"
            disabled={isSaving || !ipcAvailable || !settingKey.trim()}
            className="rounded-md bg-[var(--accent-primary)] px-4 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-secondary)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isSaving ? 'Saving…' : 'Save Setting'}
          </button>
        </form>

        {lastSavedKey && (
          <p className="mt-2 text-xs text-[var(--text-muted)]">
            Saved <code className="font-[var(--font-mono)] text-[var(--text-primary)]">{lastSavedKey}</code> to SQLite.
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
    </section>
  );
}
