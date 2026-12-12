import { currentUser } from "../../../lib/auth";
import { api, json } from "../../../lib/http";

export const dynamic = "force-dynamic";

export const GET = api(async (req) => {
  const u = await currentUser(req);
  return json({ user: u ? { email: u.email, role: u.role } : null });
});
