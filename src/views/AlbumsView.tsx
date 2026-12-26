export function AlbumsView() {
  return (
    <section className="mx-auto flex max-w-4xl flex-col gap-6">
      <header className="border-b border-[var(--border-subtle)] pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">Albums</h1>
        <p className="mt-1 text-sm text-[var(--text-muted)]">
          Album grid placeholder — populated once Phase 2 library indexing lands.
        </p>
      </header>
      <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-surface)] p-10 text-center text-sm text-[var(--text-muted)]">
        No albums indexed yet.
      </div>
    </section>
  );
}
