/**
 * First-start setup: placeholder courses and professors, the admin account, and clearly
 * flagged sample reviews so the demo has data. Replace all of it from the admin console.
 */
import { Q } from "./db";
import { hashPassword } from "./auth";
import { HttpError } from "./http";
import { COURSES, PROFESSORS } from "../data/seed-data";
import { SEMESTERS } from "./util";

const POSITIVE = [
  "Lectures were well organised and the slides matched the exams.",
  "Office hours were genuinely helpful when I got stuck.",
  "Assignments were fair and fed straight into the quizzes.",
  "The labs reinforced the theory instead of feeling separate.",
];
const MIXED = [
  "Good content, but the pace in the second half was fast.",
  "Grading was fair, though feedback on assignments came late.",
  "Lectures were clear; the lab sessions needed better equipment.",
  "Manageable overall, with a heavy week around midterms.",
];
const NEGATIVE = [
  "The workload was heavy and deadlines overlapped with other courses.",
  "Marking criteria were not always clear before submissions.",
  "Concepts moved quickly and few worked examples were given.",
  "Lab support was limited, so most of us learned from classmates.",
];

// A small seeded random number generator, so the sample data is the same every time.
function makeRng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const uniform = (lo: number, hi: number) => lo + (hi - lo) * next();
  const randint = (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1));
  const gauss = (sd: number) => sd * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  const sample = <T,>(arr: T[], k: number): T[] => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, k);
  };
  return { uniform, randint, gauss, sample };
}

/** Insert many rows with one statement (fast, even on a remote database). */
async function insertRows(q: Q, table: string, cols: string[], rows: unknown[][], returning = "id") {
  const out: Record<string, any>[] = [];
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200);
    const params: unknown[] = [];
    const tuples = chunk.map((row) => `(${row.map((v) => (params.push(v), `$${params.length}`)).join(", ")})`);
    out.push(...(await q.query(`insert into ${table} (${cols.join(", ")}) values ${tuples.join(", ")} returning ${returning}`, params)));
  }
  return out;
}

export async function seedInto(q: Q) {
  const adminEmail = (process.env.ADMIN_EMAIL ?? "admin@itu.edu.pk").toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword && process.env.NODE_ENV === "production") {
    throw new HttpError(500, "ADMIN_PASSWORD is not set. Add it (and ADMIN_EMAIL) in Vercel > Settings > Environment Variables, then redeploy.");
  }
  await q.query("insert into users (email, password_hash, role, is_verified) values ($1, $2, 'admin', true) on conflict (email) do nothing", [
    adminEmail,
    await hashPassword(adminPassword ?? "ChangeMe123!"),
  ]);

  const profRows = await insertRows(q, "professors", ["name", "department", "is_sample"], PROFESSORS.map((n) => [n, "Electrical Engineering", true]), "id, name");
  const profId = new Map(profRows.map((r) => [r.name as string, r.id as number]));
  const courseRows = await insertRows(q, "courses", ["code", "title", "department", "is_sample"], COURSES.map((c) => [c.code, c.title, "Electrical Engineering", true]), "id, code");
  const courseId = new Map(courseRows.map((r) => [r.code as string, r.id as number]));
  await insertRows(q, "teaching", ["course_id", "professor_id"], COURSES.flatMap((c) => c.professors.map((p) => [courseId.get(c.code), profId.get(p)])), "course_id");

  // Sample reviewer accounts that nobody can log in to, and the flagged sample reviews.
  const reviewerRows = await insertRows(q, "users", ["email", "password_hash", "is_verified"], [1, 2, 3, 4, 5, 6].map((i) => [`sample${i}@sample.invalid`, "!cannot-log-in", true]));
  const reviewers = reviewerRows.map((r) => r.id as number);
  const rng = makeRng(42);
  const clamp = (v: number) => Math.max(1, Math.min(5, Math.round(v)));
  const reviews: unknown[][] = [];
  for (const course of COURSES) {
    const base = { workload: rng.uniform(2.2, 4.4), grading: rng.uniform(2.6, 4.4), clarity: rng.uniform(2.6, 4.5), lab_support: rng.uniform(2.4, 4.4) };
    const drift = Object.fromEntries(Object.keys(base).map((k) => [k, rng.uniform(-0.35, 0.35)])) as typeof base; // per-semester change, so trends are visible
    const sems = rng.sample([...SEMESTERS.keys()], rng.randint(3, 4)).sort((a, b) => a - b);
    for (const prof of course.professors) {
      sems.forEach((si, step) => {
        for (const user of rng.sample(reviewers, rng.randint(1, 3))) {
          const v = {
            workload: clamp(base.workload + drift.workload * step + rng.gauss(0.7)),
            grading: clamp(base.grading + drift.grading * step + rng.gauss(0.7)),
            clarity: clamp(base.clarity + drift.clarity * step + rng.gauss(0.7)),
            lab_support: clamp(base.lab_support + drift.lab_support * step + rng.gauss(0.7)),
          };
          const score = (v.grading + v.clarity + v.lab_support) / 3;
          const pool = score >= 3.7 ? POSITIVE : score >= 2.8 ? MIXED : NEGATIVE;
          const comment = rng.sample(pool, 2).join(" ") + " (Sample review for demo purposes.)";
          reviews.push([user, courseId.get(course.code), profId.get(prof), SEMESTERS[si], v.workload, v.grading, v.clarity, v.lab_support, comment, true]);
        }
      });
    }
  }
  await insertRows(q, "reviews", ["user_id", "course_id", "professor_id", "semester", "workload", "grading", "clarity", "lab_support", "comment", "is_sample"], reviews);
}
