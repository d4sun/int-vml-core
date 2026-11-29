import type { PrismaClient } from "@prisma/client"
import { toNormalizedError } from "@/lib/actions/result"
import { requireAdmin, type SessionSource } from "@/lib/auth/guards"
import { ConflictError, NotFoundError } from "@/lib/errors"
import { audit } from "@/lib/services/audit"
import { moderateReviewSchema } from "@/lib/validation/review-moderation"

export type PendingReview = {
  id: string
  rating: number
  body: string | null
  createdAt: Date
  listingTitle: string
  vendorName: string
  visitorName: string
  visitorEmail: string
}

export type ModerationDeps = {
  session?: SessionSource
  db?: Pick<PrismaClient, "review" | "auditLog" | "$transaction">
}

/** Reviews waiting for a decision, oldest first (E9-S3-01). Admin only. */
export async function listPendingReviews(
  deps: ModerationDeps = {}
): Promise<PendingReview[]> {
  await requireAdmin(deps.session)
  const db = deps.db ?? ((await import("@/lib/prisma")).prisma as PrismaClient)

  const rows = await db.review.findMany({
    where: { status: "PENDING" },
    orderBy: { createdAt: "asc" },
    take: 200,
    select: {
      id: true,
      rating: true,
      body: true,
      createdAt: true,
      listing: { select: { title: true } },
      vendor: { select: { name: true } },
      tourist: { select: { name: true, email: true } },
    },
  })

  return rows.map((r) => ({
    id: r.id,
    rating: r.rating,
    body: r.body,
    createdAt: r.createdAt,
    listingTitle: r.listing.title,
    vendorName: r.vendor.name,
    visitorName: r.tourist.name,
    visitorEmail: r.tourist.email,
  }))
}

/**
 * An admin approves or rejects a pending review (E9-S3-01). A review is decided
 * once: a second decision is refused, so an approval cannot be flipped silently.
 */
export async function moderateReview(
  input: unknown,
  deps: ModerationDeps = {}
): Promise<{ id: string; status: "APPROVED" | "REJECTED" }> {
  const actor = await requireAdmin(deps.session)
  const parsed = moderateReviewSchema.safeParse(input)

  if (!parsed.success) throw toNormalizedError(parsed.error)

  const db = deps.db ?? ((await import("@/lib/prisma")).prisma as PrismaClient)
  const status = parsed.data.decision === "APPROVE" ? "APPROVED" : "REJECTED"

  return db.$transaction(async (tx) => {
    const review = await tx.review.findUnique({
      where: { id: parsed.data.reviewId },
      select: { id: true, status: true },
    })

    if (!review) throw new NotFoundError("Review not found")

    if (review.status !== "PENDING") {
      throw new ConflictError("This review has already been decided.", {
        details: { reason: "ALREADY_DECIDED", status: review.status },
      })
    }

    await tx.review.update({ where: { id: review.id }, data: { status } })

    await audit.record(tx as PrismaClient, {
      actorId: actor.id,
      action: status === "APPROVED" ? "review.approved" : "review.rejected",
      entityType: "Review",
      entityId: review.id,
      meta: {},
    })

    return { id: review.id, status }
  })
}
