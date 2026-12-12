import { sessionUserId } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, fail, idParam, json } from "../../../../lib/http";
import { NEWEST_FIRST, REVIEW_SELECT, reviewJson } from "../../../../lib/reviews";
import { categorise, semesterKey, statsOf } from "../../../../lib/util";

export const dynamic = "force-dynamic";

export const GET = api(async (req, ctx) => {
  const id = await idParam(ctx);
  const d = await db();
  const [c] = await d.query("select * from courses where id = $1", [id]);
  if (!c) fail(404, "Course not found.");
  const uid = await sessionUserId(req, "student");
  const reviews = await d.query(`${REVIEW_SELECT} where r.course_id = $1 and r.status = 'visible' ${NEWEST_FIRST}`, [id]);
  const bySemester = new Map<string, typeof reviews>();
  for (const r of reviews) bySemester.set(r.semester, [...(bySemester.get(r.semester) ?? []), r]);
  const trend = [...bySemester.entries()].sort((a, b) => semesterKey(a[0]) - semesterKey(b[0])).map(([semester, rs]) => ({ semester, ...statsOf(rs) }));
  const profs = await d.query("select p.id, p.name from professors p join teaching t on t.professor_id = p.id where t.course_id = $1 order by p.name", [id]);
  return json({
    course: { id: c.id, code: c.code, title: c.title, department: c.department, sample: c.is_sample, ...categorise(c.code, c.title) },
    professors: profs, stats: statsOf(reviews), trend, reviews: reviews.map((r) => reviewJson(r, uid)),
  });
});
