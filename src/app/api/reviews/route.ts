import { requireUser } from "../../../lib/auth";
import { db } from "../../../lib/db";
import { api, body, fail, json } from "../../../lib/http";
import { cleanReview, REVIEW_SELECT, reviewJson } from "../../../lib/reviews";
import { allow } from "../../../lib/util";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  const user = await requireUser(req);
  if (!(await allow(`review:${user.id}`, 5, 600))) fail(429, "You are posting too fast. Wait a few minutes.");
  const d = await db();
  const v = await cleanReview(d, await body(req), false);
  const dup = await d.query("select 1 from reviews where user_id = $1 and course_id = $2 and professor_id = $3 and semester = $4", [user.id, v.course_id, v.professor_id, v.semester]);
  if (dup.length) fail(409, "You already reviewed this course, professor and semester. Edit that review instead.");
  const [row] = await d.query(
    `insert into reviews (user_id, course_id, professor_id, semester, workload, grading, clarity, lab_support, comment, status)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'pending') returning id`,
    [user.id, v.course_id, v.professor_id, v.semester, v.workload, v.grading, v.clarity, v.lab_support, v.comment],
  );
  const [full] = await d.query(`${REVIEW_SELECT} where r.id = $1`, [row.id]);
  return json(reviewJson(full, user.id), 201);
});
