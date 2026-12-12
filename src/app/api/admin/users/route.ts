import { requireAdmin } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, json } from "../../../../lib/http";
import { fmtDate } from "../../../../lib/util";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await requireAdmin(req);
  const d = await db();
  const rows = await d.query(`select u.id, u.email, u.is_verified, u.is_suspended, u.created_at,
      (select count(*)::int from reviews r where r.user_id = u.id) as reviews
    from users u where u.role = 'student' and u.email not like '%@sample.invalid' order by u.created_at desc`);
  return json(rows.map((u) => ({ id: u.id, email: u.email, verified: u.is_verified, suspended: u.is_suspended, reviews: u.reviews, joined: fmtDate(u.created_at) })));
});
