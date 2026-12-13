import { requireAdmin } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, json } from "../../../../lib/http";
import { reviewJson } from "../../../../lib/reviews";
import { fmtDate } from "../../../../lib/util";

export const dynamic = "force-dynamic";

/** Reviews waiting for approval, oldest first. Only admins can see who wrote them. */
export const GET = api(async (req) => {
  await requireAdmin(req);
  const d = await db();
  const rows = await d.query(
    `select r.*, c.code as course_code, c.title as course_title, p.name as professor_name,
            u.id as author_id, u.email as author_email, u.is_suspended as author_suspended
     from reviews r join courses c on c.id = r.course_id join professors p on p.id = r.professor_id
     join users u on u.id = r.user_id
     where r.status = 'pending' order by r.updated_at asc, r.id asc`);
  return json(rows.map((x) => ({
    review: reviewJson(x),
    submitted: fmtDate(x.updated_at),
    author: { id: x.author_id, email: x.author_email, suspended: x.author_suspended },
  })));
});
