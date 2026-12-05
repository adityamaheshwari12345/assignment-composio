import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import type { Metadata } from "next";
import { Directory } from "@/components/directory";
import { loadDirectory } from "@/lib/data";

export const metadata: Metadata = { title: "Application directory" };

async function AppsContent(props: PageProps<"/apps">) {
  const sp = await props.searchParams;
  const { apps, error, offline } = await loadDirectory();
  const initialDifficulty = typeof sp.difficulty === "string" ? sp.difficulty : "all";
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">Application directory</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        {apps.length} guide{apps.length === 1 ? "" : "s"} so far: {apps.filter((a) => a.generatedBy !== "ai_pipeline").length} researched by hand, {apps.filter((a) => a.generatedBy === "ai_pipeline").length} generated live by the research agent. Don&apos;t see your app? Search it on the homepage to research it.
      </p>
      {offline && (
        <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Offline mode: showing the {apps.length} bundled guides. New research and refreshes need the database and are unavailable.
        </p>
      )}
      {error && <p className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <Directory apps={apps} initialDifficulty={initialDifficulty} />
    </div>
  );
}

export default function AppsPage(props: PageProps<"/apps">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AppsContent {...props} />
    </Suspense>
  );
}
