import type { Prisma, PrismaClient } from "@prisma/client"
import { requireUser, type SessionSource } from "@/lib/auth/guards"
import { ConflictError, NotFoundError } from "@/lib/errors"
import { proportionalAmount } from "@/lib/money/commission"
import { evaluateCancellation, policyFrom } from "@/lib/policy/cancellation"
import { audit } from "@/lib/services/audit"
import { restockItem } from "@/lib/services/restock"
import {
  settleRefund,
  type SettlementOutcome,
} from "@/lib/services/refund-settlement"
import type { StripeAdapter } from "@/lib/stripe/adapter"

export type CancelDeps = {
  session?: SessionSource
  db?: Pick<
    PrismaClient,
    "$transaction" | "bookingItem" | "refund" | "booking" | "auditLog"
  >
  stripe?: StripeAdapter
  now?: () => Date
}

export type CancelledItem = {
  itemId: string
  refundPercent: number
  /** Pence refunded (0 when the policy gives nothing back). */
  refundAmount: number
  refundId: string | null
  settlement: SettlementOutcome | null
}

/**
 * The visitor cancels one of their booking items (E3-S2-02).
 *
 * - The policy decides (`evaluateCancellation`): not after the window, and not
 *   once fulfilled or started.
 * - In one transaction: the refund is recorded as pending (the share the
 *   policy gives, capped at what is still refundable), the item becomes
 *   CANCELLED, its places go back to the slot (CR-3), and the booking becomes
 *   CANCELLED once every item is.
 * - Afterwards the refund is sent to Stripe. The refund webhook later confirms
 *   it, and does not restock again (the item is already cancelled).
 */
export async function cancelBookingItem(
  itemId: string,
  deps: CancelDeps = {}
): Promise<CancelledItem> {
  const user = await requireUser(deps.session)
  const db = deps.db ?? ((await import("@/lib/prisma")).prisma as PrismaClient)
  const stripe = deps.stripe ?? (await import("@/lib/stripe")).getStripe()
  const now = deps.now?.() ?? new Date()

  const outcome = await db.$transaction(async (tx) => {
    const item = await tx.bookingItem.findFirst({
      where: { id: itemId, booking: { touristUserId: user.id } },
      select: {
        id: true,
        bookingId: true,
        status: true,
        subtotal: true,
        commissionAmount: true,
        availabilityId: true,
        availability: { select: { startAt: true } },
        product: { select: { policy: true } },
        refunds: { select: { amount: true, status: true } },
      },
    })

    if (!item) throw new NotFoundError("Booking item not found")

    // Serialise with holds, releases and other restocks on this slot (CR-3).
    await tx.$queryRaw`SELECT 1 FROM "Availability" WHERE "id" = ${item.availabilityId} FOR UPDATE`

    if (item.status !== "CONFIRMED" && item.status !== "FULFILLED") {
      throw new ConflictError("This item cannot be cancelled.", {
        details: { reason: "NOT_CANCELLABLE", status: item.status },
      })
    }

    const decision = evaluateCancellation({
      now,
      startAt: item.availability.startAt,
      fulfilled: item.status === "FULFILLED",
      policy: policyFrom(item.product.policy),
    })

    if (!decision.allowed) {
      throw new ConflictError("This booking can no longer be cancelled.", {
        details: { reason: decision.reason },
      })
    }

    const committed = item.refunds
      .filter((r) => r.status !== "failed")
      .reduce((sum, r) => sum + r.amount, 0)
    const remaining = item.subtotal - committed
    const share = proportionalAmount(item.subtotal, decision.refundPercent, 100)
    const amount = Math.min(share, remaining)

    let refundId: string | null = null

    if (amount > 0) {
      const refund = await tx.refund.create({
        data: {
          bookingItemId: item.id,
          amount,
          reason: "Cancelled by the visitor",
          status: "pending",
        },
        select: { id: true },
      })
      refundId = refund.id

      await audit.record(tx as PrismaClient, {
        actorId: user.id,
        action: "refund.requested",
        entityType: "BookingItem",
        entityId: item.id,
        meta: { refundId, amount, reason: "cancellation" },
      })
    }

    await tx.bookingItem.update({
      where: { id: item.id },
      data: { status: "CANCELLED" },
    })
    await restockItem(tx as Prisma.TransactionClient, item.id)

    const items = await tx.bookingItem.findMany({
      where: { bookingId: item.bookingId },
      select: { status: true },
    })
    if (items.every((i) => i.status === "CANCELLED")) {
      await tx.booking.update({
        where: { id: item.bookingId },
        data: { status: "CANCELLED" },
      })
    }

    await audit.record(tx as PrismaClient, {
      actorId: user.id,
      action: "booking.item_cancelled",
      entityType: "BookingItem",
      entityId: item.id,
      meta: { refundPercent: decision.refundPercent, refundAmount: amount },
    })

    return {
      itemId: item.id,
      refundPercent: decision.refundPercent,
      refundAmount: amount,
      refundId,
    }
  })

  const settlement = outcome.refundId
    ? await settleRefund(outcome.refundId, { db, stripe })
    : null

  return { ...outcome, settlement }
}
