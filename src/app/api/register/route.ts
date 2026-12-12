import { randomBytes } from "node:crypto";
import { hashPassword } from "../../../lib/auth";
import { db } from "../../../lib/db";
import { api, body, fail, json } from "../../../lib/http";
import { allow, allowedDomain, clientIp, EMAIL_RE, emailAllowed, sendEmail } from "../../../lib/util";

export const dynamic = "force-dynamic";

export const POST = api(async (req) => {
  if (!(await allow(`reg:${clientIp(req)}`, 5, 600))) fail(429, "Too many attempts. Try again in a few minutes.");
  const data = await body(req);
  const email = String(data.email ?? "").trim().toLowerCase();
  const password = String(data.password ?? "");
  if (!EMAIL_RE.test(email)) fail(400, "Enter a valid email address.");
  if (!emailAllowed(email)) fail(400, `Only @${allowedDomain()} email addresses can register.`);
  if (password.length < 8) fail(400, "Use a password of at least 8 characters.");
  const d = await db();
  if ((await d.query("select 1 from users where email = $1", [email])).length) fail(409, "An account with this email already exists.");
  const token = randomBytes(32).toString("base64url");
  await d.query("insert into users (email, password_hash, verify_token) values ($1, $2, $3)", [email, await hashPassword(password), token]);

  const link = `${process.env.APP_URL ?? new URL(req.url).origin}/api/verify?token=${token}`;
  const sent = await sendEmail(email, "Verify your ITU Reviews account", `Open this link to verify your email:\n\n${link}\n`);
  const resp: Record<string, string> = { message: "Account created. Check your inbox for the verification link." };
  if (!sent) {
    console.log(`Verification link for ${email}: ${link}`);
    if (process.env.DEMO_MODE !== "0") {
      resp.message = "Account created. Email is not configured, so use the demo link below.";
      resp.verify_link = link;
    }
  }
  return json(resp, 201);
});
