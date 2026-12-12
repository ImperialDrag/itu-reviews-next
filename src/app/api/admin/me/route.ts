import { currentAdmin } from "../../../../lib/auth";
import { api, json } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const a = await currentAdmin(req);
  return json({ admin: a ? { email: a.email } : null });
});
