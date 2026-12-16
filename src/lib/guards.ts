import crypto from "crypto";
import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";

// Server-side access checks for route handlers. Middleware only guards the
// /admin pages, so every API handler that reads or changes store data must
// call one of these itself.

export type SessionUser = NonNullable<Awaited<ReturnType<typeof getSessionUser>>>;

const ADMIN_ROLES = new Set(["ADMIN", "SUPER_ADMIN"]);

export function isAdmin(user: { role: string } | null | undefined): boolean {
  return !!user && ADMIN_ROLES.has(user.role);
}

/** Returns the signed-in admin, or a 401/403 response to send back. */
export async function requireAdmin(): Promise<{ user: SessionUser; denied?: never } | { user?: never; denied: NextResponse }> {
  const user = await getSessionUser();
  if (!user) return { denied: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  if (!isAdmin(user)) return { denied: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  return { user };
}

/** Returns the signed-in user, or a 401 response to send back. */
export async function requireUser(): Promise<{ user: SessionUser; denied?: never } | { user?: never; denied: NextResponse }> {
  const user = await getSessionUser();
  if (!user) return { denied: NextResponse.json({ error: "Authentication required" }, { status: 401 }) };
  return { user };
}

// Guests have no session, so the order confirmation page gets a key bound to the
// order id. It is an HMAC with the session secret: it can't be guessed from the id.
function orderKeySecret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 32) throw new Error("JWT_SECRET must be set (32+ characters)");
  return s;
}

export function orderAccessKey(orderId: string): string {
  return crypto.createHmac("sha256", orderKeySecret()).update(`order:${orderId}`).digest("base64url");
}

export function isValidOrderKey(orderId: string, key: string | null): boolean {
  if (!key) return false;
  const a = Buffer.from(key);
  const b = Buffer.from(orderAccessKey(orderId));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
