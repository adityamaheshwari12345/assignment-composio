import { connection } from "next/server";
import { dataSource } from "@/lib/db";
import { listApps, recentGuides, type AppListItem } from "@/lib/db/repo";
import { recentRuns } from "@/lib/db/runs";

/** Server-side loaders used by pages. Always dynamic (request-time DB reads). */
export async function loadDirectory(): Promise<{ apps: AppListItem[]; error: string | null; offline: boolean }> {
  await connection();
  try {
    const [apps, source] = await Promise.all([listApps(), dataSource()]);
    return { apps, error: null, offline: source === "bundled" };
  } catch (e) {
    console.error(e);
    return { apps: [], error: "The guide database is unavailable right now.", offline: false };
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
