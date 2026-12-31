import { createApp } from "./app.js";
import { pool } from "./db.js";

const port = Number(process.env.PORT || 3000);
const sessionSecret = process.env.SESSION_SECRET;
const production = process.env.NODE_ENV === "production";

if (typeof sessionSecret !== "string" || sessionSecret.length < 32) {
  throw new Error("Set SESSION_SECRET to a random value of at least 32 characters.");
}

const trustProxyHops = Number(process.env.TRUST_PROXY_HOPS || 1);
const app = createApp({ pool, sessionSecret, production, trustProxyHops });
const server = app.listen(port, () => {
  console.info(`Student Grade Manager listening on port ${port}.`);
});

async function shutdown(signal) {
  console.info(`${signal} received; shutting down.`);
  server.close(async (error) => {
    if (error) {
      console.error("HTTP server shutdown failed.", error);
      process.exitCode = 1;
    }
    await pool.end();
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
