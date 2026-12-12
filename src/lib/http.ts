import { NextRequest, NextResponse } from "next/server";

/** An error that becomes a JSON response like {"error": "message"} with a status code. */
export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const fail = (status: number, message: string): never => {
  throw new HttpError(status, message);
};

export type Ctx = { params: Promise<Record<string, string>> };

/** Wraps a route handler so thrown HttpErrors turn into clean JSON error responses. */
export function api(fn: (req: NextRequest, ctx: Ctx) => Promise<Response>) {
  return async (req: NextRequest, ctx: Ctx): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message }, { status: e.status });
      console.error(e);
      const message = process.env.NODE_ENV === "production" ? "Server error. Check the deployment logs." : String((e as Error).message);
      return NextResponse.json({ error: message }, { status: 500 });
    }
  };
}

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

/** Read the JSON body, or {} if it is missing or not an object. */
export async function body(req: NextRequest): Promise<Record<string, any>> {
  try {
    const data = await req.json();
    return data && typeof data === "object" && !Array.isArray(data) ? data : {};
  } catch {
    return {};
  }
}

/** Read a numeric id from the URL, e.g. /api/courses/12. Responds 404 for anything else. */
export async function idParam(ctx: Ctx, name = "id"): Promise<number> {
  const n = Number((await ctx.params)[name]);
  if (!Number.isInteger(n) || n < 1) fail(404, "Not found.");
  return n;
}
