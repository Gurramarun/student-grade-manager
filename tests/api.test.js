import assert from "node:assert/strict";
import test from "node:test";
import session from "express-session";
import request from "supertest";
import pg from "pg";
import { createApp } from "../server/app.js";

const databaseUrl = process.env.TEST_DATABASE_URL;

const healthApp = createApp({
  pool: { query: async () => ({ rows: [], rowCount: 0 }) },
  sessionStore: new session.MemoryStore(),
  sessionSecret: "a-test-only-session-secret-that-is-long-enough",
});

test("health checks, static files, and authentication boundaries are available", async () => {
  assert.equal((await request(healthApp).get("/api/healthz")).status, 200);
  assert.equal((await request(healthApp).get("/api/readyz")).body.status, "ready");
  assert.match((await request(healthApp).get("/")).text, /Student grade manager/);
  assert.equal((await request(healthApp).get("/api/students")).status, 401);
  assert.equal((await request(healthApp).get("/server\/app.js")).status, 404);
  assert.equal((await request(healthApp).post("/api/auth/register").send({ email: "bad", password: "short" })).status, 400);
  const malformedJson = await request(healthApp)
    .post("/api/auth/register")
    .set("Content-Type", "application/json")
    .send("{");
  assert.equal(malformedJson.status, 400);
});

if (databaseUrl) {
  const { Pool } = pg;
  const pool = new Pool({ connectionString: databaseUrl });
  const app = createApp({
    pool,
    sessionStore: new session.MemoryStore(),
    sessionSecret: "a-test-only-session-secret-that-is-long-enough",
  });

  test("accounts own isolated student rosters and CRUD validates records", async () => {
    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const first = request.agent(app);
    const second = request.agent(app);
    const password = "correct-horse-battery-staple";
    const firstEmail = `teacher-${suffix}@example.test`;
    const secondEmail = `teacher-two-${suffix}@example.test`;

    try {
      const registration = await first.post("/api/auth/register").send({ email: firstEmail, password });
      assert.equal(registration.status, 201);

      const initialRoster = await first.get("/api/students");
      assert.equal(initialRoster.status, 200);
      assert.equal(initialRoster.body.students.length, 70);

      const student = {
        id: "UNIQUE-1",
        name: "Taylor Sample",
        email: "taylor@example.test",
        mathematics: 90,
        science: 80,
        english: 70,
      };
      assert.equal((await first.post("/api/students").send(student)).status, 201);
      assert.equal((await first.post("/api/students").send(student)).status, 409);

      const invalid = await first.post("/api/students").send({ ...student, mathematics: 101 });
      assert.equal(invalid.status, 400);

      const updated = await first.put("/api/students/UNIQUE-1").send({ ...student, id: "UNIQUE-2" });
      assert.equal(updated.status, 200);
      assert.equal(updated.body.student.id, "UNIQUE-2");

      assert.equal((await second.get("/api/students")).status, 401);
      assert.equal((await second.post("/api/auth/register").send({
        email: secondEmail,
        password,
        legacyStudents: [],
      })).status, 201);
      assert.deepEqual((await second.get("/api/students")).body.students, []);

      assert.equal((await first.delete("/api/students/UNIQUE-2")).status, 204);
      const cleared = await first.delete("/api/students");
      assert.equal(cleared.status, 200);
      assert.equal(cleared.body.deleted, 70);
    } finally {
      await pool.query("DELETE FROM users WHERE email = ANY($1::text[])", [[firstEmail, secondEmail]]);
      await pool.end();
    }
  });
} else {
  test("database API integration tests require TEST_DATABASE_URL", { skip: true }, () => {});
}
