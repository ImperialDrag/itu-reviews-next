import { sessionUserId } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, fail, idParam, json } from "../../../../lib/http";
import { NEWEST_FIRST, REVIEW_SELECT, reviewJson } from "../../../../lib/reviews";
import { statsOf } from "../../../../lib/util";

export const dynamic = "force-dynamic";

export const GET = api(async (req, ctx) => {
  const id = await idParam(ctx);
  const d = await db();
  const [p] = await d.query("select * from professors where id = $1", [id]);
  if (!p) fail(404, "Professor not found.");
  const uid = await sessionUserId(req, "student");
  const reviews = await d.query(`${REVIEW_SELECT} where r.professor_id = $1 and r.status = 'visible' ${NEWEST_FIRST}`, [id]);
  const taught = await d.query("select c.id, c.code, c.title from courses c join teaching t on t.course_id = c.id where t.professor_id = $1 order by c.code", [id]);
  return json({
    professor: { id: p.id, name: p.name, department: p.department, sample: p.is_sample },
    courses: taught, stats: statsOf(reviews), reviews: reviews.map((r) => reviewJson(r, uid)),
  });
});
