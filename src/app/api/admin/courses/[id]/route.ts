import { requireAdmin } from "../../../../../lib/auth";
import { parseCourse, setTeaching } from "../../../../../lib/catalog";
import { db } from "../../../../../lib/db";
import { api, body, fail, idParam, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

export const PUT = api(async (req, ctx) => {
  await requireAdmin(req);
  const id = await idParam(ctx);
  const data = await body(req);
  const d = await db();
  await d.tx(async (q) => {
    if (!(await q.query("select 1 from courses where id = $1", [id])).length) fail(404, "Course not found.");
    const { fields, ids } = await parseCourse(q, data, id);
    await setTeaching(q, id, ids);
    // an admin has edited it, so it is no longer placeholder data
    await q.query("update courses set code = $1, title = $2, department = $3, is_sample = false where id = $4", [fields.code, fields.title, fields.department, id]);
  });
  return json({ ok: true });
});

export const DELETE = api(async (req, ctx) => {
  await requireAdmin(req);
  const id = await idParam(ctx);
  const d = await db();
  // reviews, reports and teaching links are removed with it (ON DELETE CASCADE)
  const gone = await d.query("delete from courses where id = $1 returning id", [id]);
  if (!gone.length) fail(404, "Course not found.");
  return json({ ok: true });
});
