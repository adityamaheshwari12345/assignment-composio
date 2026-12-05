import Link from "next/link";

export function SiteHeader() {
  return (
    <header className="border-b">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-5">
        <Link href="/" className="font-serif text-[19px] tracking-tight">
          OAuth Navigator
        </Link>
        <nav className="flex items-center gap-6 text-[13px] text-muted-foreground">
          <Link href="/apps" className="hover:text-foreground">Directory</Link>
          <Link href="/methodology" className="hover:text-foreground">Methodology</Link>
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t">
      <div className="mx-auto flex max-w-6xl flex-col gap-1 px-5 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between">
        <span>OAuth Navigator</span>
        <span>Guides are planning aids, not provider guarantees. Confirm with the cited sources.</span>
      </div>
    </footer>
  );
}
