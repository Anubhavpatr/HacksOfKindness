import { describe, expect, it } from "vitest";
import { Client } from "pg";
import { getConnectionConfig, getPoolConfig } from "../src/db/config";

const local = "postgresql://relay:local_secret@127.0.0.1:5432/relay";
const remote = "postgresql://postgres.project:remote_secret@pooler.example.com:5432/postgres";

describe("database configuration", () => {
  it("uses decoded database names consistently in pg and migration credentials", () => {
    const config = getConnectionConfig({ DATABASE_URL: "postgresql://relay:p%40ss@localhost/relay%2Fdemo" });
    const client = new Client(config);
    expect(client.database).toBe("relay/demo");
    expect(config).toMatchObject({ database: "relay/demo", user: "relay", password: "p@ss", port: 5432 });
  });

  it("sets an explicit default port for runtime and migrations", () => {
    expect(getConnectionConfig({ DATABASE_URL: "postgresql://relay:pass@localhost/relay" }))
      .toHaveProperty("port", 5432);
  });

  it("omits absent credentials instead of sending strings Kit rejects", () => {
    const config = getConnectionConfig({ DATABASE_URL: "postgresql://localhost/relay" });
    expect(config).toMatchObject({ host: "localhost", database: "relay" });
    expect(config).not.toHaveProperty("user");
    expect(config).not.toHaveProperty("password");
  });

  it("supports local development without TLS and bounds connection/query waits", () => {
    expect(getPoolConfig({ DATABASE_URL: local })).toMatchObject({
      host: "127.0.0.1", port: 5432, database: "relay", ssl: false, max: 5,
      connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000,
      statement_timeout: 5000, query_timeout: 6000,
    });
  });

  it.each([undefined, "", "not-a-url", "https://host/db", "postgresql://host", "postgresql://host/db#fragment"])(
    "rejects missing or malformed URLs without echoing credentials (%s)", (url) => {
      expect(() => getConnectionConfig({ DATABASE_URL: url })).toThrow(/DATABASE_URL/);
    },
  );

  it("does not include a malformed connection string in errors", () => {
    expect(() => getConnectionConfig({ DATABASE_URL: "https://user:secret@host/db" }))
      .toThrow(/^DATABASE_URL must be a valid PostgreSQL URL with a host and database$/);
  });

  it.each(["", "0", "-1", "1.5", "NaN", "Infinity", "5e1", "9007199254740992"])(
    "rejects invalid pool sizes (%s)", (max) => {
      expect(() => getPoolConfig({ DATABASE_URL: local, DB_POOL_MAX: max })).toThrow(/DB_POOL_MAX/);
    },
  );

  it("accepts a small explicitly configured pool", () => {
    expect(getPoolConfig({ DATABASE_URL: local, DB_POOL_MAX: "2" }).max).toBe(2);
  });

  it("enforces certificate verification for remote connections by default", () => {
    expect(getConnectionConfig({ DATABASE_URL: remote }).ssl).toEqual({ rejectUnauthorized: true });
  });

  it("normalizes verify-full into explicit TLS so URL options cannot override it", () => {
    const config = getConnectionConfig({ DATABASE_URL: `${remote}?sslmode=verify-full` });
    expect(config).not.toHaveProperty("connectionString");
    expect(config.ssl).toEqual({ rejectUnauthorized: true });
  });

  it.each(["disable", "no-verify", "require", "prefer", "verify-ca"])(
    "rejects remote TLS modes that do not explicitly verify identity (%s)", (mode) => {
      expect(() => getConnectionConfig({ DATABASE_URL: `${remote}?sslmode=${mode}` })).toThrow(/TLS/);
    },
  );

  it("allows explicit disabled TLS only on loopback", () => {
    expect(getConnectionConfig({ DATABASE_URL: `${local}?sslmode=disable` }).ssl).toBe(false);
  });

  it("normalizes custom CA newlines and keeps certificate verification enabled", () => {
    expect(getConnectionConfig({ DATABASE_URL: remote, DB_SSL_CA: "line1\\nline2" }).ssl)
      .toEqual({ ca: "line1\nline2", rejectUnauthorized: true });
  });

  it.each(["sslmode=verify-full", "sslrootcert=/tmp/ca", "sslcert=/tmp/cert", "sslkey=/tmp/key", "ssl=true"])(
    "rejects URL TLS settings when an explicit CA is supplied (%s)", (parameter) => {
      expect(() => getConnectionConfig({ DATABASE_URL: `${remote}?${parameter}`, DB_SSL_CA: "certificate" }))
        .toThrow(/DB_SSL_CA/);
    },
  );

  it.each(["ssl=false", "sslrootcert=/tmp/ca", "uselibpqcompat=true", "sslmode=verify-full&sslmode=disable"])(
    "rejects unsupported or ambiguous TLS overrides (%s)", (parameter) => {
      expect(() => getConnectionConfig({ DATABASE_URL: `${remote}?${parameter}` })).toThrow(/TLS/);
    },
  );

  it("selects a separate migration connection without changing the runtime connection", () => {
    const env = { DATABASE_URL: local, MIGRATION_DATABASE_URL: remote };
    expect(getConnectionConfig(env).host).toBe("127.0.0.1");
    expect(getConnectionConfig(env, true).host).toBe("pooler.example.com");
  });

  it("falls back to the application URL for migrations", () => {
    expect(getConnectionConfig({ DATABASE_URL: local }, true).host).toBe("127.0.0.1");
  });
});
