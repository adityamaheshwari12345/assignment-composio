import { Pool, type PoolClient } from "pg";

declare global {
  var __oauthNavPool: Pool | undefined;
}

export class DatabaseNotConfiguredError extends Error {
  constructor() {
    super("DATABASE_URL is not configured");
  }
}

export function getPool(): Pool {
  if (!process.env.DATABASE_URL) throw new DatabaseNotConfiguredError();
  if (!globalThis.__oauthNavPool) {
    const ssl = process.env.DATABASE_SSL === "true";
    globalThis.__oauthNavPool = new Pool({
      // With DATABASE_SSL, TLS is configured below; drop any sslmode in the URL (pg would otherwise override it).
      connectionString: ssl ? stripSslMode(process.env.DATABASE_URL) : process.env.DATABASE_URL,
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
