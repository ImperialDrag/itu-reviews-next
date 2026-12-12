import { db } from "../../../lib/db";
import { api, json } from "../../../lib/http";

export const dynamic = "force-dynamic";

export const GET = api(async () => {
  const d = await db();
  const [row] = await d.query(`select (select count(*)::int from courses) as courses, (select count(*)::int from professors) as professors,
    (select count(*)::int from reviews where status = 'visible') as reviews`);
  return json(row);
});
