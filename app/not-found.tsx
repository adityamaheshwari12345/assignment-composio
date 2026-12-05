import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-5 py-28">
      <p className="eyebrow">404</p>
      <h1 className="mt-3 text-4xl">Not found</h1>
      <p className="mt-3 text-muted-foreground">That guide or research run doesn&apos;t exist. Published guides keep their links, so check the address.</p>
      <Link href="/" className="link mt-8 inline-block text-sm">Search for an app</Link>
    </div>
  );
}
