import type { PrismaClient } from "@prisma/client"

export type PublicReview = {
  id: string
  rating: number
  body: string | null
  createdAt: Date
  /** The reviewer's first name only, as Booking.com shows it. */
  author: string
}

export type ListingReviews = {
  count: number
  /** Average to one decimal place, or null when there are no approved reviews. */
  average: number | null
  items: PublicReview[]
}

/** The first word of a name, or "A visitor" when there is none. */
export function firstName(name: string | null | undefined): string {
  const first = name?.trim().split(/\s+/)[0]

  return first ? first : "A visitor"
}

/** Average rating to one decimal place (E3-S3-02). */
export function averageOf(ratings: number[]): number | null {
  if (ratings.length === 0) return null

  const total = ratings.reduce((sum, r) => sum + r, 0)

  return Math.round((total / ratings.length) * 10) / 10
}

/**
 * The approved reviews of a listing, newest first, with their average. Only
 * approved reviews are read, so a pending or rejected review is never shown
 * (E3-S3-02). Public: no sign-in needed to read them.
 */
export async function getApprovedReviews(
  listingId: string,
  deps: { db?: Pick<PrismaClient, "review"> } = {}
): Promise<ListingReviews> {
  const db = deps.db ?? (await import("@/lib/prisma")).prisma

  const approved = await db.review.findMany({
    where: { listingId, status: "APPROVED" },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      rating: true,
      body: true,
      createdAt: true,
      tourist: { select: { name: true } },
    },
  })

  return {
    count: approved.length,
    average: averageOf(approved.map((r) => r.rating)),
    items: approved.slice(0, 20).map((r) => ({
      id: r.id,
      rating: r.rating,
      body: r.body,
      createdAt: r.createdAt,
      author: firstName(r.tourist.name),
    })),
  }
}
