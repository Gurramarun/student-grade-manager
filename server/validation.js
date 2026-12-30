import { z } from "zod";

const emailSchema = z.string().trim().email().max(254);
const markSchema = z.number().finite().min(0).max(100);

export const credentialsSchema = z.object({
  email: emailSchema,
  password: z.string().min(12).max(72),
});

export const studentSchema = z.object({
  id: z.string().trim().min(1).max(40),
  name: z.string().trim().min(1).max(100),
  email: emailSchema,
  mathematics: markSchema,
  science: markSchema,
  english: markSchema,
});

export function calculateResults(student) {
  const total = student.mathematics + student.science + student.english;
  const average = total / 3;
  let grade = "F";

  if (average >= 90) grade = "A+";
  else if (average >= 80) grade = "A";
  else if (average >= 70) grade = "B";
  else if (average >= 60) grade = "C";
  else if (average >= 50) grade = "D";

  const status = [student.mathematics, student.science, student.english]
    .every((mark) => mark >= 40) ? "Pass" : "Fail";
  return { total, average, grade, status };
}

export function mapStudent(row) {
  return {
    id: row.student_id,
    name: row.name,
    email: row.email,
    mathematics: Number(row.mathematics),
    science: Number(row.science),
    english: Number(row.english),
    updatedAt: row.updated_at,
  };
}
