export function PlaylistsView() {
  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="border-b border-[var(--border-subtle)] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          Playlists
        </h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          SQLite tables `playlists` and `playlist_items` are provisioned in v1 schema.
        </p>
      </header>
      <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-muted)]">
        No playlists created yet.
      </div>
    </section>
  );
}
