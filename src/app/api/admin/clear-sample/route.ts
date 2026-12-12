import { requireAdmin } from "../../../../lib/auth";
import { db } from "../../../../lib/db";
import { api, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

/** Delete placeholder courses, professors, sample reviews and the sample reviewer accounts. */
export const POST = api(async (req) => {
  await requireAdmin(req);
  const d = await db();
  const removed = await d.tx(async (q) => {
    const reviews = (await q.query("delete from reviews where is_sample returning id")).length;
    const courses = (await q.query("delete from courses where is_sample returning id")).length;
    const professors = (await q.query("delete from professors where is_sample returning id")).length;
    await q.query("delete from users where email like '%@sample.invalid' and not exists (select 1 from reviews r where r.user_id = users.id)");
    return { reviews, courses, professors };
  });
  return json(removed);
});
