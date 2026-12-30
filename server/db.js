import { readFileSync } from "node:fs";
import pg from "pg";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error("DATABASE_URL must be configured before starting the application.");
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

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: databaseSslOptions(),
  max: Number(process.env.DB_POOL_MAX || 10),
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
});

pool.on("error", (error) => {
  console.error("Unexpected idle database client error.", error);
});
