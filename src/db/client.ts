import "server-only";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { getPoolConfig } from "./config";
import * as schema from "./schema";

const globalDb = globalThis as typeof globalThis & { relayPool?: Pool };
let productionPool: Pool | undefined;

function createPool(): Pool {
  const pool = new Pool(getPoolConfig(process.env));
  // pg emits errors for idle clients during restarts/network failures. A listener
  // prevents an unhandled event from terminating the Node process; pg evicts them.
  pool.on("error", () => {
    console.error("Relay database pool lost an idle connection");
  });
  return pool;
}

export function getDb() {
  // Lazy initialization keeps database credentials/connections out of builds.
  const pool = process.env.NODE_ENV === "production"
    ? (productionPool ??= createPool())
    : (globalDb.relayPool ??= createPool());
  return drizzle(pool, { schema });
}
