import { useEffect } from 'react';
import { useLibraryStore } from '@/stores/libraryStore';
import { isTauriRuntime } from '@/lib/ipc';

export function LibraryView() {
  const roots = useLibraryStore((s) => s.roots);
  const searchQuery = useLibraryStore((s) => s.searchQuery);
  const isLoading = useLibraryStore((s) => s.isLoading);
  const error = useLibraryStore((s) => s.error);
  const setSearchQuery = useLibraryStore((s) => s.setSearchQuery);
  const loadRoots = useLibraryStore((s) => s.loadRoots);

  useEffect(() => {
    if (isTauriRuntime()) {
      void loadRoots();
    }
  }, [loadRoots]);

  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Library
          </h1>
          <p className="mt-1 text-sm text-[var(--text-muted)]">
            Local filesystem scanning (lofty / walkdir / notify) will be wired in Phase 2.
          </p>
        </div>
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search tracks (placeholder)"
          className="w-64 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)]"
        />
      </header>

      <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5">
        <div className="text-xs font-medium uppercase tracking-wider text-[var(--text-muted)]">
          Library Roots
        </div>
        {isLoading && <p className="mt-3 text-sm text-[var(--text-muted)]">Loading roots…</p>}
        {error && <p className="mt-3 text-sm text-[var(--accent-primary)]">{error}</p>}
        {!isLoading && !error && roots.length === 0 && (
          <p className="mt-3 text-sm text-[var(--text-muted)]">
            No library roots configured yet.
          </p>
        )}
        {roots.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {roots.map((root) => (
              <li
                key={root.id}
                className="flex items-center justify-between rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 font-[var(--font-mono)] text-xs"
              >
                <span className="truncate">{root.path}</span>
                <span className="text-[var(--text-muted)]">
                  {root.enabled ? 'enabled' : 'disabled'}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
