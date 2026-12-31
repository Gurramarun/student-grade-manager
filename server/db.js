import { readFileSync } from "node:fs";
import pg from "pg";

const { Pool } = pg;

const hasDiscreteSettings = ["DB_HOST", "DB_USER", "DB_PASSWORD", "DB_NAME"]
  .every((name) => process.env[name]);
if (!process.env.DATABASE_URL && !hasDiscreteSettings) {
  throw new Error("Set DATABASE_URL, or DB_HOST, DB_USER, DB_PASSWORD, and DB_NAME.");
}
if (process.env.NODE_ENV === "production" && process.env.DB_SSL !== "true") {
  throw new Error("DB_SSL=true is required in production.");
}

function databaseSslOptions() {
  if (process.env.DB_SSL !== "true") return undefined;
  const caPath = process.env.DB_SSL_CA_PATH;
  if (!caPath) {
    throw new Error("DB_SSL_CA_PATH is required when DB_SSL=true.");
  }
  return {
    rejectUnauthorized: true,
    ca: readFileSync(caPath, "utf8"),
  };
}

const connectionSettings = process.env.DATABASE_URL
  ? { connectionString: process.env.DATABASE_URL }
  : {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  };

export const pool = new Pool({
  ...connectionSettings,
  ssl: databaseSslOptions(),
  max: Number(process.env.DB_POOL_MAX || 10),
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
});

pool.on("error", (error) => {
  console.error("Unexpected idle database client error.", error);
});
