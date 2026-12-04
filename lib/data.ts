import { connection } from "next/server";
import { listApps, recentGuides, type AppListItem } from "@/lib/db/repo";
import { recentRuns } from "@/lib/db/runs";

/** Server-side loaders used by pages. Always dynamic (request-time DB reads). */
export async function loadDirectory(): Promise<{ apps: AppListItem[]; error: string | null }> {
  await connection();
  try {
    return { apps: await listApps(), error: null };
  } catch (e) {
    console.error(e);
    return { apps: [], error: "The guide database is unavailable right now." };
  }
}

export async function loadRecent() {
  try {
    const [guides, runs] = await Promise.all([recentGuides(6), recentRuns(5)]);
    return { guides, runs };
  } catch {
    return { guides: [], runs: [] };
  }
}
