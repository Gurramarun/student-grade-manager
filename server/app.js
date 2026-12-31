import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import connectPgSimple from "connect-pg-simple";
import express from "express";
import { rateLimit } from "express-rate-limit";
import session from "express-session";
import helmet from "helmet";
import { SAMPLE_STUDENTS } from "../sample-students.js";
import { credentialsSchema, mapStudent, studentSchema } from "./validation.js";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));
const PgSessionStore = connectPgSimple(session);
const studentColumns = `
  student_id, name, email, mathematics, science, english, updated_at
`;
const registrationSchema = credentialsSchema.extend({
  legacyStudents: studentSchema.array().max(500).optional(),
});

function safeUser(row) {
  return { id: row.id, email: row.email };
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function requireAuth(req, res, next) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Sign in to continue." });
  }
  return next();
}

function sendValidationError(res, error) {
  return res.status(400).json({
    error: "Please correct the highlighted fields.",
    details: error.issues.map(({ path, message }) => ({ field: path.join("."), message })),
  });
}

function saveSession(req) {
  return new Promise((resolve, reject) => {
    req.session.save((error) => error ? reject(error) : resolve());
  });
}

function regenerateSession(req) {
  return new Promise((resolve, reject) => {
    req.session.regenerate((error) => error ? reject(error) : resolve());
  });
}

export function createApp({
  pool,
  sessionStore,
  sessionSecret,
  production = false,
  trustProxyHops = 1,
} = {}) {
  if (!pool) throw new TypeError("A PostgreSQL pool is required.");
  if (typeof sessionSecret !== "string" || sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET must contain at least 32 characters.");
  }

  const app = express();
  if (production) app.set("trust proxy", trustProxyHops);
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "128kb", strict: true }));
  app.use(session({
    name: "sgm.sid",
    secret: sessionSecret,
    store: sessionStore || new PgSessionStore({
      pool,
      tableName: "user_sessions",
      createTableIfMissing: false,
    }),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      secure: production,
      sameSite: "lax",
      maxAge: 8 * 60 * 60 * 1000,
    },
  }));

  app.get("/api/healthz", (_req, res) => res.json({ status: "ok" }));
  app.get("/api/readyz", asyncRoute(async (_req, res) => {
    await pool.query("SELECT 1");
    res.json({ status: "ready" });
  }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many sign-in attempts. Try again later." },
  });

  app.post("/api/auth/register", authLimiter, asyncRoute(async (req, res) => {
    const parsed = registrationSchema.safeParse(req.body);
    if (!parsed.success) return sendValidationError(res, parsed.error);
    const email = parsed.data.email.toLowerCase();
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const client = await pool.connect();

    try {
      await client.query("BEGIN");
      const result = await client.query(
        "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id, email",
        [email, passwordHash],
      );
      const user = result.rows[0];
      await client.query(`
        INSERT INTO students (
          owner_id, student_id, name, email, mathematics, science, english
        )
        SELECT $1::uuid, student.id, student.name, student.email,
          student.mathematics, student.science, student.english
        FROM jsonb_to_recordset($2::jsonb) AS student(
          id text, name text, email text,
          mathematics numeric, science numeric, english numeric
        )
      `, [user.id, JSON.stringify(parsed.data.legacyStudents ?? SAMPLE_STUDENTS)]);
      await client.query("COMMIT");
      await regenerateSession(req);
      req.session.userId = user.id;
      await saveSession(req);
      return res.status(201).json({ user: safeUser(user) });
    } catch (error) {
      await client.query("ROLLBACK");
      if (error.code === "23505") {
        return res.status(409).json({ error: "An account with that email already exists." });
      }
      throw error;
    } finally {
      client.release();
    }
  }));

  app.post("/api/auth/login", authLimiter, asyncRoute(async (req, res) => {
    const parsed = credentialsSchema.safeParse(req.body);
    if (!parsed.success) return sendValidationError(res, parsed.error);
    const result = await pool.query(
      "SELECT id, email, password_hash FROM users WHERE email = $1",
      [parsed.data.email.toLowerCase()],
    );
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(parsed.data.password, user.password_hash))) {
      return res.status(401).json({ error: "Email or password is incorrect." });
    }
    await regenerateSession(req);
    req.session.userId = user.id;
    await saveSession(req);
    return res.json({ user: safeUser(user) });
  }));

  app.post("/api/auth/logout", asyncRoute(async (req, res) => {
    if (!req.session.userId) return res.sendStatus(204);
    await new Promise((resolve, reject) => {
      req.session.destroy((error) => error ? reject(error) : resolve());
    });
    res.clearCookie("sgm.sid", { httpOnly: true, sameSite: "lax", secure: production });
    return res.sendStatus(204);
  }));

  app.get("/api/auth/me", requireAuth, asyncRoute(async (req, res) => {
    const result = await pool.query("SELECT id, email FROM users WHERE id = $1", [req.session.userId]);
    if (result.rowCount === 0) {
      req.session.destroy(() => {});
      return res.status(401).json({ error: "Your session has expired. Sign in again." });
    }
    return res.json({ user: safeUser(result.rows[0]) });
  }));

  app.get("/api/students", requireAuth, asyncRoute(async (req, res) => {
    const result = await pool.query(
      `SELECT ${studentColumns} FROM students WHERE owner_id = $1 ORDER BY name`,
      [req.session.userId],
    );
    return res.json({ students: result.rows.map(mapStudent) });
  }));

  app.post("/api/students", requireAuth, asyncRoute(async (req, res) => {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) return sendValidationError(res, parsed.error);
    try {
      const result = await pool.query(`
        INSERT INTO students (
          owner_id, student_id, name, email, mathematics, science, english
        ) VALUES ($1, $2, $3, $4, $5, $6, $7)
        RETURNING ${studentColumns}
      `, [
        req.session.userId,
        parsed.data.id,
        parsed.data.name,
        parsed.data.email,
        parsed.data.mathematics,
        parsed.data.science,
        parsed.data.english,
      ]);
      return res.status(201).json({ student: mapStudent(result.rows[0]) });
    } catch (error) {
      if (error.code === "23505") {
        return res.status(409).json({ error: "This student ID is already in use." });
      }
      throw error;
    }
  }));

  app.put("/api/students/:id", requireAuth, asyncRoute(async (req, res) => {
    const parsed = studentSchema.safeParse(req.body);
    if (!parsed.success) return sendValidationError(res, parsed.error);
    try {
      const result = await pool.query(`
        UPDATE students SET
          student_id = $3, name = $4, email = $5, mathematics = $6,
          science = $7, english = $8, updated_at = NOW()
        WHERE owner_id = $1 AND LOWER(student_id) = LOWER($2)
        RETURNING ${studentColumns}
      `, [
        req.session.userId,
        req.params.id,
        parsed.data.id,
        parsed.data.name,
        parsed.data.email,
        parsed.data.mathematics,
        parsed.data.science,
        parsed.data.english,
      ]);
      if (result.rowCount === 0) return res.status(404).json({ error: "Student not found." });
      return res.json({ student: mapStudent(result.rows[0]) });
    } catch (error) {
      if (error.code === "23505") {
        return res.status(409).json({ error: "This student ID is already in use." });
      }
      throw error;
    }
  }));

  app.delete("/api/students/:id", requireAuth, asyncRoute(async (req, res) => {
    const result = await pool.query(
      "DELETE FROM students WHERE owner_id = $1 AND LOWER(student_id) = LOWER($2)",
      [req.session.userId, req.params.id],
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Student not found." });
    return res.sendStatus(204);
  }));

  app.delete("/api/students", requireAuth, asyncRoute(async (req, res) => {
    const result = await pool.query("DELETE FROM students WHERE owner_id = $1", [req.session.userId]);
    return res.json({ deleted: result.rowCount });
  }));

  const staticFiles = new Map([
    ["/", "index.html"],
    ["/index.html", "index.html"],
    ["/style.css", "style.css"],
    ["/script.js", "script.js"],
    ["/sample-students.csv", "sample-students.csv"],
  ]);
  app.get([...staticFiles.keys()], (req, res, next) => {
    const file = staticFiles.get(req.path);
    if (!file) return next();
    res.sendFile(path.join(projectRoot, file), (error) => error && next(error));
  });

  app.use((req, res) => res.status(404).json({ error: "Not found." }));
  app.use((error, _req, res, _next) => {
    if (res.headersSent) return;
    if (error.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body is too large." });
    }
    if (error.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Request body must be valid JSON." });
    }
    console.error("Request failed.", error);
    return res.status(500).json({ error: "An unexpected server error occurred." });
  });

  return app;
}
