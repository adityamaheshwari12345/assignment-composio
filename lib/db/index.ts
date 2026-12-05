import { Pool, type PoolClient } from "pg";

declare global {
  var __oauthNavPool: Pool | undefined;
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL (or POSTGRES_URL) is not configured");
  }
}

/** DATABASE_URL wins; otherwise use the Supabase integration's pooled POSTGRES_URL (always TLS). */
function resolveConnection(): { url: string; ssl: boolean } | null {
  if (process.env.DATABASE_URL) return { url: process.env.DATABASE_URL, ssl: process.env.DATABASE_SSL === "true" };
  if (process.env.POSTGRES_URL) return { url: process.env.POSTGRES_URL, ssl: true };
  return null;
}

export function getPool(): Pool {
  const conn = resolveConnection();
  if (!conn) throw new DatabaseNotConfiguredError();
  if (!globalThis.__oauthNavPool) {
    const { ssl } = conn;
    globalThis.__oauthNavPool = new Pool({
      // With TLS, ssl is configured below; drop any sslmode in the URL (pg would otherwise override it).
      connectionString: ssl ? stripSslMode(conn.url) : conn.url,
      ssl: ssl ? { rejectUnauthorized: false } : undefined,
      max: 5,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000, // fail fast so offline mode kicks in instead of hanging
    });
  }
  return globalThis.__oauthNavPool;
}

export function stripSslMode(url: string) {
  try {
    const u = new URL(url);
    u.searchParams.delete("sslmode");
    return u.toString();
  } catch {
    return url;
  }
}

export async function query<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const res = await getPool().query(text, params);
  return res.rows as T[];
}

export async function withTransaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  try {
    await client.query("begin");
    const out = await fn(client);
    await client.query("commit");
    return out;
  } catch (e) {
    await client.query("rollback");
    throw e;
  } finally {
    client.release();
  }
}

const UNAVAILABLE_CODES = new Set(["ECONNREFUSED", "ENOTFOUND", "ETIMEDOUT", "EAI_AGAIN", "ECONNRESET", "EHOSTUNREACH", "ENETUNREACH", "3D000", "28P01", "28000", "57P01", "57P03", "53300"]);

/** True when the error means "no usable database" (not configured, unreachable, auth/db missing) rather than a query bug. */
export function isDatabaseUnavailable(e: unknown): boolean {
  if (e instanceof DatabaseNotConfiguredError) return true;
  const err = e as { code?: string; message?: string; errors?: unknown[] };
  if (err?.code && UNAVAILABLE_CODES.has(err.code)) return true;
  if (Array.isArray(err?.errors) && err.errors.some(isDatabaseUnavailable)) return true; // AggregateError (IPv4 + IPv6)
  return /Connection terminated|timeout expired|connect ECONNREFUSED/i.test(err?.message ?? "");
}

/** Read from the database; if it is unavailable, serve the bundled read-only guides instead. */
export async function withFallback<T>(fromDb: () => Promise<T>, fromBundle: () => T): Promise<T> {
  try {
    return await fromDb();
  } catch (e) {
    if (!isDatabaseUnavailable(e)) throw e;
    if (!warned) {
      warned = true;
      console.warn(`[offline mode] database unavailable (${(e as Error).message}); serving bundled guides`);
    }
    return fromBundle();
  }
}
let warned = false;

/** Whether reads are currently served from the database or the bundled guides. */
export async function dataSource(): Promise<"database" | "bundled"> {
  return withFallback(async () => (await query("select 1"), "database" as const), () => "bundled" as const);
}
