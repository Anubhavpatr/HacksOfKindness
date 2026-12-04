import type { PoolConfig } from "pg";
import { z } from "zod";

type Environment = Record<string, string | undefined>;
type ConnectionConfig = {
  host: string;
  port: number;
  database: string;
  user?: string;
  password?: string;
  ssl: NonNullable<PoolConfig["ssl"]>;
};

const poolSize = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(z.number().int().positive());

// Shared by the server-only client and Drizzle CLI. Never import in client UI.
export function getConnectionConfig(
  env: Environment,
  migration = false,
): ConnectionConfig {
  const key = migration && env.MIGRATION_DATABASE_URL ? "MIGRATION_DATABASE_URL" : "DATABASE_URL";
  const value = env[key];
  let url: URL;
  try {
    if (!value) throw new Error();
    url = new URL(value);
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname ||
        url.pathname.length < 2 || url.hash || (url.port && Number(url.port) < 1)) {
      throw new Error();
    }
    // Validate encoding here so lower-level parsers cannot echo malformed input.
    decodeURIComponent(url.username);
    decodeURIComponent(url.password);
    decodeURIComponent(url.pathname);
  } catch {
    throw new Error(`${key} must be a valid PostgreSQL URL with a host and database`);
  }

  const ca = env.DB_SSL_CA;
  if (ca && [...url.searchParams.keys()].some((key) => key.startsWith("ssl"))) {
    throw new Error("Remove URL TLS parameters when using DB_SSL_CA");
  }
  // pg accepts query-string overrides for host, credentials, TLS and timeouts.
  // Allow only this documented option so runtime and migrations behave alike.
  if ([...url.searchParams.keys()].some((key) => key !== "sslmode") ||
      url.searchParams.getAll("sslmode").length > 1) {
    throw new Error("Unsupported database URL options; only TLS sslmode is supported");
  }
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  const mode = url.searchParams.get("sslmode");
  if (mode !== null && mode !== "verify-full" && !(local && mode === "disable")) {
    throw new Error("Database TLS requires sslmode=verify-full; disable is allowed only on loopback");
  }
  return {
    // Parse once: pg's URL parser uses different database decoding and ambient
    // port defaults from Kit. Identical scalar credentials avoid that mismatch.
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: Number(url.port || "5432"),
    database: decodeURIComponent(url.pathname.slice(1)),
    ...(url.username ? { user: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    ssl: ca
      ? { ca: ca.replace(/\\n/g, "\n"), rejectUnauthorized: true }
      : !local || mode === "verify-full"
        ? { rejectUnauthorized: true }
        : false,
  };
}

export function getPoolConfig(env: Environment): PoolConfig {
  const max = poolSize.safeParse(env.DB_POOL_MAX ?? "5");
  if (!max.success) throw new Error("DB_POOL_MAX must be a positive safe integer");

  return {
    ...getConnectionConfig(env),
    max: max.data,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 5_000,
    query_timeout: 6_000,
    application_name: "relay",
  };
}
