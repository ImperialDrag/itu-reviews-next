import { requireAdmin } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  await requireAdmin(req);
  const d = await db();
  const courses = await d.query(`select c.id, c.code, c.title, c.department, c.is_sample as sample,
      coalesce((select array_agg(t.professor_id order by t.professor_id) from teaching t where t.course_id = c.id), '{}') as professor_ids,
      (select count(*)::int from reviews r where r.course_id = c.id) as reviews
    from courses c order by c.code`);
  const professors = await d.query(`select p.id, p.name, p.department, p.is_sample as sample,
      (select count(*)::int from teaching t where t.professor_id = p.id) as courses,
      (select count(*)::int from reviews r where r.professor_id = p.id) as reviews
    from professors p order by p.name`);
  return json({ courses, professors });
});
