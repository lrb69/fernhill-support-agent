import { timingSafeEqual } from "node:crypto";

// A shared passcode keeps the inbox private in a demo.
// For a real product, replace this with proper login (for example Supabase Auth).
export function isAuthorized(request: Request): boolean {
  const expected = process.env.DASHBOARD_PASSCODE;
  if (!expected) return false;

  const provided = request.headers.get("x-dashboard-key") ?? "";
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);

  return a.length === b.length && timingSafeEqual(a, b);
}
