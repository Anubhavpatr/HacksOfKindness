import { config } from "dotenv";
import { defineConfig } from "drizzle-kit";
import { getConnectionConfig } from "./src/db/config";

config({ path: ".env.local", quiet: true });
const connection = getConnectionConfig(process.env, true);

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  // Installed Drizzle Kit's URL credential form does not support separate ssl.
  dbCredentials: connection,
  schemaFilter: ["relay"],
  strict: true,
  verbose: true,
});
