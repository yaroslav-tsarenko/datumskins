import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionUser } from "@/lib/auth";
import { isAdmin, isValidOrderKey } from "@/lib/guards";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const order = await prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        user: { select: { name: true, email: true, avatarUrl: true } },
      },
    });

    // Visible to admins, to the signed-in owner, or with the key from the
    // confirmation link (guest checkout). Everyone else gets the same 404.
    const user = await getSessionUser();
    const allowed =
      !!order &&
      (isAdmin(user) ||
        (!!user && order.userId === user.id) ||
        isValidOrderKey(order.id, request.nextUrl.searchParams.get("key")));
    if (!order || !allowed) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    return NextResponse.json(order);
  } catch (error) {
    console.error("Error fetching order:", error);
    return NextResponse.json({ error: "Failed to fetch order" }, { status: 500 });
  }
}
