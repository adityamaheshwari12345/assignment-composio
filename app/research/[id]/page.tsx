import { Suspense } from "react";
import { PageSkeleton } from "@/components/page-skeleton";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ResearchProgress } from "@/components/research-progress";
import { getRun } from "@/lib/db/runs";

export const metadata: Metadata = { title: "Live research" };

async function ResearchContent(props: PageProps<"/research/[id]">) {
  await connection();
  const { id } = await props.params;
  const run = await getRun(id).catch(() => null);
  if (!run) notFound();
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <ResearchProgress runId={id} />
    </div>
  );
}

export default function ResearchPage(props: PageProps<"/research/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading research run" />}>
      <ResearchContent {...props} />
    </Suspense>
  );
}
