import { requireAdmin } from "../../../../lib/auth";
import { parseCourse, setTeaching } from "../../../../lib/catalog";
import { db } from "../../../../lib/db";
import { api, body, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  await requireAdmin(req);
  const data = await body(req);
  const d = await db();
  const id = await d.tx(async (q) => {
    const { fields, ids } = await parseCourse(q, data);
    const [row] = await q.query("insert into courses (code, title, department) values ($1, $2, $3) returning id", [fields.code, fields.title, fields.department]);
    await setTeaching(q, row.id, ids);
    return row.id as number;
  });
  return json({ id }, 201);
});
