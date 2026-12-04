import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <h1 className="text-2xl font-semibold">Not found</h1>
      <p className="mt-2 text-muted-foreground">That guide or research run doesn&apos;t exist. Guides are permanent once published, so check the link.</p>
      <Link href="/" className="mt-6 inline-block text-primary hover:underline">Search for an app →</Link>
    </div>
  );
}
