import { requireUser } from "../../../lib/auth";
import { db } from "../../../lib/db";
import { api, json } from "../../../lib/http";
import { NEWEST_FIRST, REVIEW_SELECT, reviewJson } from "../../../lib/reviews";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const user = await requireUser(req);
  const d = await db();
  const rows = await d.query(`${REVIEW_SELECT} where r.user_id = $1 and r.status <> 'removed' ${NEWEST_FIRST}`, [user.id]);
  return json(rows.map((r) => reviewJson(r, user.id)));
});
