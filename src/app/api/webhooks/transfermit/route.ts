import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import crypto from "crypto";

export async function POST(request: NextRequest) {
  try {
    const webhookSecret = process.env.TRANSFERMIT_WEBHOOK_SECRET;
    const rawBody = await request.text();

    // No secret configured means we cannot tell real events from forged ones: refuse.
    if (!webhookSecret || !webhookSecret.trim() || webhookSecret === "your_webhook_secret_here") {
      console.error("[Transfermit Webhook] TRANSFERMIT_WEBHOOK_SECRET is not configured");
      return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
    }
    {
      const signature = request.headers.get("signature");
      const expected = crypto.createHmac("sha256", webhookSecret).update(rawBody).digest("hex");
      const a = Buffer.from(signature || "");
      const b = Buffer.from(expected);
      if (!signature || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        console.error("[Transfermit Webhook] Signature verification failed");
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
      }
    }

    const payload = JSON.parse(rawBody);
    const { id: paymentId, state: paymentState, referenceId, paymentType, amount, currency } = payload;
    console.log("[Transfermit Webhook] Received event", { paymentId, paymentState, referenceId, paymentType });

    if (!referenceId) {
      console.error("[Transfermit Webhook] Missing referenceId in payload");
      return NextResponse.json({ error: "Missing referenceId" }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { id: referenceId },
    });

    if (!order) {
      console.error(`[Transfermit Webhook] Order not found for id: ${referenceId}`);
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    if (paymentType === "REFUND") {
      if (paymentState === "COMPLETED") {
        await prisma.order.update({
          where: { id: order.id },
          data: {
            status: "REFUNDED",
            paymentStatus: "REFUNDED",
          },
        });
        console.log(`[Transfermit Webhook] Order ${order.id} refunded successfully`);
      }
      return NextResponse.json({ ok: true });
    }

    // Process deposit/payment updates
    switch (paymentState) {
      case "COMPLETED": {
        // The signed event must be for this order's exact amount in EUR.
        if (Math.abs(Number(amount) - Number(order.total)) > 0.005 || String(currency).toUpperCase() !== "EUR") {
          console.error(`[Transfermit Webhook] Amount mismatch for order ${order.id}`);
          return NextResponse.json({ error: "Amount mismatch" }, { status: 400 });
        }
        // Mark paid once: a replayed event finds nothing left to update.
        const claim = await prisma.order.updateMany({
          where: { id: order.id, paymentStatus: { not: "PAID" }, status: { notIn: ["CANCELLED", "REFUNDED"] } },
          data: { status: "CONFIRMED", paymentStatus: "PAID", paymentId: paymentId },
        });
        console.log(`[Transfermit Webhook] Order ${order.id} paid (${claim.count ? "updated" : "already settled"})`);
        break;
      }

      case "DECLINED":
      case "ERROR":
      case "CANCELLED":
        await prisma.order.updateMany({
          where: { id: order.id, paymentStatus: { not: "PAID" } },
          data: {
            status: "CANCELLED",
            paymentStatus: "FAILED",
            paymentId: paymentId,
          },
        });
        console.log(`[Transfermit Webhook] Order ${order.id} marked failed (state: ${paymentState})`);
        break;

      case "PENDING":
      default:
        await prisma.order.updateMany({
          where: { id: order.id, paymentStatus: { not: "PAID" } },
          data: {
            paymentStatus: "PENDING",
            paymentId: paymentId,
          },
        });
        console.log(`[Transfermit Webhook] Order ${order.id} payment pending`);
        break;
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[Transfermit Webhook] Internal handler error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
