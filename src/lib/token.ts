import jwt from "jsonwebtoken";

// Read lazily so `next build` works without secrets; production never falls back.
function jwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") throw new Error("JWT_SECRET must be set (32+ characters)");
  return "dev-secret-change-in-production";
}

export function verifyToken(token: string): { sub: string } | null {
  try {
    return jwt.verify(token, jwtSecret(), { algorithms: ["HS256"] }) as { sub: string };
  } catch {
    return null;
  }
}

export function createToken(userId: string, maxAge: number) {
  return jwt.sign({ sub: userId }, jwtSecret(), { expiresIn: maxAge });
}
