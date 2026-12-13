import { requireUser } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, body, fail, idParam, json } from "../../../../lib/http";
import { cleanReview, REVIEW_SELECT, reviewJson } from "../../../../lib/reviews";

export const dynamic = "force-dynamic";

export const PUT = api(async (req, ctx) => {
  const user = await requireUser(req);
  const id = await idParam(ctx);
  const d = await db();
  const [review] = await d.query("select * from reviews where id = $1", [id]);
  if (!review || review.user_id !== user.id || review.status === "removed") fail(404, "Review not found.");
  const v = await cleanReview(d, await body(req), true);
  // Any edit goes back to the moderator, so approved text cannot be swapped afterwards.
  await d.query("update reviews set workload = $1, grading = $2, clarity = $3, lab_support = $4, comment = $5, status = 'pending', moderator_note = null, updated_at = now() where id = $6",
    [v.workload, v.grading, v.clarity, v.lab_support, v.comment, id]);
  const [full] = await d.query(`${REVIEW_SELECT} where r.id = $1`, [id]);
  return json(reviewJson(full, user.id));
});

export const DELETE = api(async (req, ctx) => {
  const user = await requireUser(req);
  const id = await idParam(ctx);
  const d = await db();
  const gone = await d.query("delete from reviews where id = $1 and user_id = $2 returning id", [id, user.id]);
  if (!gone.length) fail(404, "Review not found.");
  return json({ ok: true });
});
