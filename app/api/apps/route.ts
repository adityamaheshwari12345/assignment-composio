import { listApps } from "@/lib/db/repo";
import { handleError, json } from "@/lib/api/http";

export async function GET() {
  try {
    return json({ apps: await listApps() });
  } catch (e) {
    return handleError(e);
  }
}
