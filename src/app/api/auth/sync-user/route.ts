import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/guards";

// Profile update for the signed-in user. Only the display name can change here:
// the user comes from the session, never from the body, and the email stays
// as verified at sign-up.
const schema = z.object({ name: z.string().trim().max(100).optional() });

export async function POST(request: NextRequest) {
  const guard = await requireUser();
  if (guard.denied) return guard.denied;
  try {
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid input" }, { status: 400 });
    }
    await prisma.user.update({
      where: { id: guard.user.id },
      data: { name: parsed.data.name || null },
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error syncing user:", error);
    return NextResponse.json({ error: "Failed to sync user" }, { status: 500 });
  }
}
