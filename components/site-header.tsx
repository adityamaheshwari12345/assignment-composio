import Link from "next/link";
import { Compass } from "lucide-react";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-background/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-6 px-4">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <span className="flex size-7 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Compass className="size-4" />
          </span>
          OAuth Navigator
        </Link>
        <nav className="flex items-center gap-4 text-sm text-muted-foreground">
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
      <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-6 text-xs text-muted-foreground sm:flex-row sm:justify-between">
        <span>OAuth Navigator — from integration to production-ready OAuth. MVP: 4 researched guides + live AI research.</span>
        <span>Guides are planning aids, not provider guarantees. Always confirm with the cited official sources.</span>
      </div>
    </footer>
  );
}
