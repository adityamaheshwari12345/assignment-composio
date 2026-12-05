import { Pool, type PoolClient } from "pg";

declare global {
  var __oauthNavPool: Pool | undefined;
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not configured");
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
