/* Apply SQL migrations in supabase/migrations (idempotent SQL). Usage: npm run db:migrate */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { getPool } from "../lib/db";

async function main() {
  const dir = path.join(process.cwd(), "supabase/migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    await getPool().query(readFileSync(path.join(dir, f), "utf8"));
    console.log(`applied ${f}`);
  }
  await getPool().end();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
