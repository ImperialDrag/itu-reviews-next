import { requireAdmin } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, json } from "../../../../lib/http";
import { REVIEW_SELECT, reviewJson } from "../../../../lib/reviews";
import { fmtDate, REPORT_REASONS } from "../../../../lib/util";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await requireAdmin(req);
  const status = new URL(req.url).searchParams.get("status") === "resolved" ? "resolved" : "open";
  const d = await db();
  const rows = await d.query(
    `select rp.id as report_id, rp.reason, rp.details, rp.status as report_status, rp.decision, rp.created_at as report_date,
            u.id as author_id, u.email as author_email, u.is_suspended as author_suspended, u.role as author_role, r.*, c.code as course_code,
            c.title as course_title, p.name as professor_name
     from reports rp join reviews r on r.id = rp.review_id join users u on u.id = r.user_id
     join courses c on c.id = r.course_id join professors p on p.id = r.professor_id
     where rp.status = $1 order by rp.created_at desc`, [status]);
  return json(rows.map((x) => ({
    id: x.report_id, reason: REPORT_REASONS[x.reason] ?? x.reason, details: x.details, status: x.report_status, decision: x.decision,
    date: fmtDate(x.report_date), review: reviewJson(x),
    // Only admins ever see who wrote a review, and only here, for moderation.
    author: { id: x.author_id, email: x.author_email, suspended: x.author_suspended, role: x.author_role },
  })));
});
