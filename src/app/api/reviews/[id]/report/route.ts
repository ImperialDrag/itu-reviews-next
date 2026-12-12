import { requireUser } from "../../../../../lib/auth";
import { db } from "../../../../../lib/db";
import { api, body, fail, idParam, json } from "../../../../../lib/http";
import { REPORT_REASONS } from "../../../../../lib/util";

export const dynamic = "force-dynamic";

export const POST = api(async (req, ctx) => {
  const user = await requireUser(req);
  const id = await idParam(ctx);
  const d = await db();
  const [review] = await d.query("select * from reviews where id = $1", [id]);
  if (!review || review.status !== "visible") fail(404, "Review not found.");
  if (review.user_id === user.id) fail(400, "You cannot report your own review.");
  const data = await body(req);
  if (!Object.hasOwn(REPORT_REASONS, String(data.reason))) fail(400, "Choose a reason.");
  if ((await d.query("select 1 from reports where review_id = $1 and reporter_id = $2", [id, user.id])).length) fail(409, "You already reported this review.");
  await d.query("insert into reports (review_id, reporter_id, reason, details) values ($1, $2, $3, $4)",
    [id, user.id, data.reason, String(data.details ?? "").trim().slice(0, 500) || null]);
  return json({ ok: true }, 201);
});
