import type { PrismaClient } from "@prisma/client"
import { toNormalizedError } from "@/lib/actions/result"
import { requireUser, type SessionSource } from "@/lib/auth/guards"
import { ConflictError, NotFoundError } from "@/lib/errors"
import { audit } from "@/lib/services/audit"
import { reviewSchema } from "@/lib/validation/review"

export type SubmittedReview = {
  id: string
  bookingItemId: string
  rating: number
  status: "PENDING"
}

export type ReviewDeps = {
  session?: SessionSource
  db?: Pick<
    PrismaClient,
    "bookingItem" | "review" | "auditLog" | "$transaction"
  >
}

/**
 * A visitor reviews a fulfilled booking item they paid for (E3-S3-01, D2,
 * modelled on Booking.com). The rules, in order:
 *
 * - The item must be on one of the visitor's own bookings; anyone else's, or a
 *   missing one, is "not found" (CR-1).
 * - The item must be FULFILLED: a place that was not taken cannot be reviewed.
 * - One review per booking item.
 * - The review starts PENDING and shows only once approved (moderation, E9-S3).
 */
export async function submitReview(
  input: unknown,
  deps: ReviewDeps = {}
): Promise<SubmittedReview> {
  const user = await requireUser(deps.session)
  const parsed = reviewSchema.safeParse(input)

  if (!parsed.success) throw toNormalizedError(parsed.error)

  const db = deps.db ?? ((await import("@/lib/prisma")).prisma as PrismaClient)
  const { bookingItemId, rating, body } = parsed.data

  return db.$transaction(async (tx) => {
    const item = await tx.bookingItem.findFirst({
      where: { id: bookingItemId, booking: { touristUserId: user.id } },
      select: {
        id: true,
        status: true,
        vendorId: true,
        product: { select: { listingId: true } },
      },
    })

    if (!item) throw new NotFoundError("Booking not found")

    if (item.status !== "FULFILLED") {
      throw new ConflictError(
        "Only a place you have been to can be reviewed.",
        {
          details: { reason: "NOT_FULFILLED", status: item.status },
        }
      )
    }

    const existing = await tx.review.findUnique({
      where: { bookingItemId: item.id },
      select: { id: true },
    })

    if (existing) {
      throw new ConflictError("This booking has already been reviewed.", {
        details: { reason: "ALREADY_REVIEWED" },
      })
    }

    const review = await tx.review.create({
      data: {
        bookingItemId: item.id,
        touristUserId: user.id,
        vendorId: item.vendorId,
        listingId: item.product.listingId,
        rating,
        body: body ?? null,
        status: "PENDING",
      },
      select: { id: true },
    })

    await audit.record(tx as PrismaClient, {
      actorId: user.id,
      action: "review.submitted",
      entityType: "Review",
      entityId: review.id,
      meta: { bookingItemId: item.id, rating },
    })

    return {
      id: review.id,
      bookingItemId: item.id,
      rating,
      status: "PENDING" as const,
    }
  })
}
