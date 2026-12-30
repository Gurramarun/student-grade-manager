import test from "node:test";
import assert from "node:assert/strict";
import { calculateResults, credentialsSchema, studentSchema } from "../server/validation.js";

test("grade and pass rules match the gradebook thresholds", () => {
  assert.deepEqual(calculateResults({ mathematics: 90, science: 90, english: 90 }), {
    total: 270,
    average: 90,
    grade: "A+",
    status: "Pass",
  });
  assert.equal(calculateResults({ mathematics: 100, science: 100, english: 69 }).grade, "A");
  assert.equal(calculateResults({ mathematics: 39, science: 100, english: 100 }).status, "Fail");
});

test("API validation rejects invalid emails, marks, and short passwords", () => {
  assert.equal(credentialsSchema.safeParse({ email: "teacher@example.com", password: "a-long-password" }).success, true);
  assert.equal(credentialsSchema.safeParse({ email: "not-an-email", password: "a-long-password" }).success, false);
  assert.equal(credentialsSchema.safeParse({ email: "teacher@example.com", password: "short" }).success, false);
  assert.equal(studentSchema.safeParse({
    id: "S-1",
    name: "Student",
    email: "student@example.com",
    mathematics: 101,
    science: 50,
    english: 50,
  }).success, false);
});
