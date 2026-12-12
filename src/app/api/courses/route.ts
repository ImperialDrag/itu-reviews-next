import { db } from "../../../lib/db";
import { api, json } from "../../../lib/http";
import { categorise, emptyStats, statsBy } from "../../../lib/util";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim();
  const d = await db();
  const rows = q
    ? await d.query("select * from courses where code ilike $1 or title ilike $1 order by code", [`%${q}%`])
    : await d.query("select * from courses order by code");
  const stats = await statsBy("course_id");
  return json(rows.map((c) => ({
    id: c.id, code: c.code, title: c.title, department: c.department, sample: c.is_sample,
    ...categorise(c.code, c.title), stats: stats.get(c.id) ?? emptyStats(),
  })));
});
