/** Rules for adding and editing courses and professors from the admin console. */
import { Q } from "./db";
import { fail } from "./http";

export async function parseCourse(q: Q, data: Record<string, any>, existingId = 0) {
  const code = String(data.code ?? "").trim().toUpperCase();
  const title = String(data.title ?? "").trim();
  if (!/^[A-Z0-9][A-Z0-9 -]{1,19}$/.test(code)) fail(400, "Course code must be 2 to 20 letters, numbers, spaces or dashes.");
  if (title.length < 3 || title.length > 160) fail(400, "Course title must be 3 to 160 characters.");
  if ((await q.query("select 1 from courses where code = $1 and id <> $2", [code, existingId])).length) fail(400, `A course with code ${code} already exists.`);
  const ids = new Set<number>();
  for (const x of Array.isArray(data.professor_ids) ? data.professor_ids : []) {
    const n = Number(x);
    if (!Number.isInteger(n)) fail(400, "Invalid professor selection.");
    ids.add(n);
  }
  if (ids.size) {
    const [{ n }] = await q.query("select count(*)::int as n from professors where id = any($1::int[])", [[...ids]]);
    if (n !== ids.size) fail(400, "Unknown professor selected.");
  }
  return { fields: { code, title, department: String(data.department ?? "Electrical Engineering").trim().slice(0, 80) }, ids };
}

/** Make the course's professor list equal `ids`. Refuses to drop a professor who already has reviews on it. */
export async function setTeaching(q: Q, courseId: number, ids: Set<number>) {
  const current = new Set<number>((await q.query("select professor_id from teaching where course_id = $1", [courseId])).map((r) => r.professor_id));
  for (const pid of current) {
    if (ids.has(pid)) continue;
    if ((await q.query("select 1 from reviews where course_id = $1 and professor_id = $2 limit 1", [courseId, pid])).length) {
      const [p] = await q.query("select name from professors where id = $1", [pid]);
      fail(409, `${p.name} already has reviews for this course, so they cannot be removed from it.`);
    }
  }
  for (const pid of current) if (!ids.has(pid)) await q.query("delete from teaching where course_id = $1 and professor_id = $2", [courseId, pid]);
  for (const pid of ids) if (!current.has(pid)) await q.query("insert into teaching (course_id, professor_id) values ($1, $2)", [courseId, pid]);
}

export async function parseProfessor(q: Q, data: Record<string, any>, existingId = 0) {
  const name = String(data.name ?? "").trim();
  if (name.length < 2 || name.length > 120) fail(400, "Professor name must be 2 to 120 characters.");
  if ((await q.query("select 1 from professors where lower(name) = lower($1) and id <> $2", [name, existingId])).length) fail(400, `${name} already exists.`);
  return { name, department: String(data.department ?? "Electrical Engineering").trim().slice(0, 80) };
}
