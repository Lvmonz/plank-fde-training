import Link from "next/link";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border bg-background text-sm text-muted-foreground">
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-3 px-4 py-6 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-foreground">WorkBot</span>
          <span aria-hidden="true">·</span>
          <span>© 2026 Enterprise AI workflow platform.</span>
        </div>

        <nav aria-label="Footer" className="flex flex-wrap items-center gap-4">
          <Link href="/" className="transition-colors hover:text-foreground">
            Home
          </Link>
          <Link
            href="/policies"
            className="transition-colors hover:text-foreground"
          >
            Policies
          </Link>
          <Link
            href="/admin/settings"
            className="transition-colors hover:text-foreground"
          >
            Settings
          </Link>
          <Link
            href="/api/health"
            target="_blank"
            rel="noopener noreferrer"
            prefetch={false}
            className="transition-colors hover:text-foreground"
          >
            Health
          </Link>
        </nav>
      </div>
    </footer>
  );
}
