import { Q, Row } from "./db";
import { fail } from "./http";
import { CRITERIA, fmtDate, SEMESTERS } from "./util";

/** A review joined with its course and professor names. Add a `where` clause after it. */
export const REVIEW_SELECT = `select r.*, c.code as course_code, c.title as course_title, p.name as professor_name
  from reviews r join courses c on c.id = r.course_id join professors p on p.id = r.professor_id`;

/** What the public sees. There is no user id and no email in here, ever. */
export function reviewJson(r: Row, uid: number | null = null) {
  return {
    id: r.id, course_id: r.course_id, course_code: r.course_code, course_title: r.course_title,
    professor_id: r.professor_id, professor: r.professor_name, semester: r.semester,
    workload: r.workload, grading: r.grading, clarity: r.clarity, lab_support: r.lab_support,
    comment: r.comment, sample: r.is_sample, mine: uid !== null && r.user_id === uid,
    status: r.status, date: fmtDate(r.created_at),
    // The moderator's reason for rejecting is shown to the review's author only.
    note: uid !== null && r.user_id === uid ? (r.moderator_note ?? null) : null,
  };
}

export const NEWEST_FIRST = "order by r.created_at desc, r.id desc";

/** Validate review input. Throws a 400 error with a readable message if something is wrong. */
export async function cleanReview(q: Q, data: Record<string, any>, existing: boolean) {
  const vals: Record<string, any> = {};
  for (const c of CRITERIA) {
    const raw = data[c];
    if (raw === undefined || raw === null || raw === "") fail(400, "Rate all four criteria from 1 to 5.");
    const v = Number(raw);
    if (!Number.isInteger(v)) fail(400, "Rate all four criteria from 1 to 5.");
    if (v < 1 || v > 5) fail(400, "Ratings must be between 1 and 5.");
    vals[c] = v;
  }
  const comment = String(data.comment ?? "").trim();
  if (comment.length < 10 || comment.length > 1500) fail(400, "Write a comment of 10 to 1500 characters.");
  vals.comment = comment;
  if (!existing) {
    if (!SEMESTERS.includes(data.semester)) fail(400, "Choose a valid semester.");
    const courseId = Number(data.course_id), professorId = Number(data.professor_id);
    if (!Number.isInteger(courseId) || !Number.isInteger(professorId)) fail(400, "Choose a course and a professor.");
    const link = await q.query("select 1 from teaching where course_id = $1 and professor_id = $2", [courseId, professorId]);
    if (!link.length) fail(400, "That professor is not listed for this course.");
    Object.assign(vals, { semester: data.semester, course_id: courseId, professor_id: professorId });
  }
  return vals;
}
