import { requireAdmin } from "../../../../../lib/auth";
import { parseCourse, setTeaching } from "../../../../../lib/catalog";
import { db } from "../../../../../lib/db";
import { api, body, fail, HttpError, json } from "../../../../../lib/http";

export const dynamic = "force-dynamic";

/** One course per line:  CODE | Title | Professor A; Professor B   (professors optional, must already exist). */
export const POST = api(async (req) => {
  await requireAdmin(req);
  const lines = String((await body(req)).text ?? "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length || lines.length > 200) fail(400, "Paste between 1 and 200 lines.");
  const d = await db();
  const result = await d.tx(async (q) => {
    const profIds = new Map((await q.query("select id, name from professors")).map((p) => [String(p.name).toLowerCase(), p.id as number]));
    let added = 0;
    const problems: string[] = [];
    for (const [i, line] of lines.entries()) {
      const parts = line.split(/\||\t/).map((x) => x.trim());
      if (parts.length < 2) { problems.push(`Line ${i + 1}: use  CODE | Title | Professors`); continue; }
      const names = parts.length > 2 ? parts[2].split(";").map((x) => x.trim()).filter(Boolean) : [];
      const unknown = names.filter((n) => !profIds.has(n.toLowerCase()));
      try {
        if (unknown.length) fail(400, "unknown professor " + unknown.join(", "));
        const { fields, ids } = await parseCourse(q, { code: parts[0], title: parts[1], professor_ids: names.map((n) => profIds.get(n.toLowerCase())) });
        const [row] = await q.query("insert into courses (code, title, department) values ($1, $2, $3) returning id", [fields.code, fields.title, fields.department]);
        await setTeaching(q, row.id, ids);
        added++;
      } catch (e) {
        if (!(e instanceof HttpError)) throw e;
        problems.push(`Line ${i + 1}: ${e.message}`);
      }
    }
    return { added, problems };
  });
  return json(result);
});
