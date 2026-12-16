import * as jose from "jose";

function jwtSecret(): Uint8Array | null {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 32) return new TextEncoder().encode(s);
  if (process.env.NODE_ENV === "production") return null; // no secret: nobody is signed in
  return new TextEncoder().encode("dev-secret-change-in-production");
}

export async function verifyTokenEdge(token: string): Promise<{ sub: string } | null> {
  try {
    const secret = jwtSecret();
    if (!secret) return null;
    const { payload } = await jose.jwtVerify(token, secret, { algorithms: ["HS256"] });
    return payload.sub ? { sub: payload.sub as string } : null;
  } catch {
    return null;
  }
}
