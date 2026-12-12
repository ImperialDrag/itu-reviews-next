import { NextResponse } from "next/server";
import { endSession } from "../../../../lib/auth";
import { api } from "../../../../lib/http";

export const dynamic = "force-dynamic";

export const POST = api(async () => {
  const res = NextResponse.json({ ok: true });
  endSession(res, "admin");
  return res;
});
